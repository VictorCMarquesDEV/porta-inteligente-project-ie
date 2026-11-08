#include "mode_manager.h"

#include <string.h>
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "nvs.h"
#include "sdkconfig.h"

#include "event_queue.h"
#include "hal_alarm.h"
#include "hal_door.h"
#include "hal_presence.h"

static const char *TAG = "mode_manager";

#define NVS_NS  "porta"
#define NVS_KEY "mode"

typedef enum {
    MSG_PRESENCE,
    MSG_DOOR,
    MSG_SET_MODE,
    MSG_SILENCE,
} msg_kind_t;

typedef struct {
    msg_kind_t kind;
    int value;
} msg_t;

static QueueHandle_t s_queue;
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static mode_status_t s_status;
static int64_t s_arm_deadline_us; // 0 = não está armando

// ---------------------------------------------------------------------------
// utilidades
// ---------------------------------------------------------------------------
const char *device_mode_name(device_mode_t mode)
{
    return mode == MODE_SECURITY ? "security" : "counter";
}

bool device_mode_parse(const char *s, device_mode_t *out)
{
    if (!s) return false;
    if (strcmp(s, "counter") == 0) { *out = MODE_COUNTER; return true; }
    if (strcmp(s, "security") == 0) { *out = MODE_SECURITY; return true; }
    return false;
}

mode_status_t mode_manager_status(void)
{
    taskENTER_CRITICAL(&s_lock);
    mode_status_t copy = s_status;
    taskEXIT_CRITICAL(&s_lock);
    return copy;
}

// Só a tarefa do mode_manager ESCREVE em s_status (leitura direta é segura nela);
// outras tarefas leem via mode_manager_status().
#define STATUS_SET(field, val)            \
    do {                                  \
        taskENTER_CRITICAL(&s_lock);      \
        s_status.field = (val);           \
        taskEXIT_CRITICAL(&s_lock);       \
    } while (0)

static void st_mode(device_mode_t m) { STATUS_SET(mode, m); }
static void st_door(hal_door_state_t d) { STATUS_SET(door, d); }
static void st_alarm(bool on) { STATUS_SET(alarm_on, on); }
static void st_arming(bool on) { STATUS_SET(arming, on); }

static void persist_mode(device_mode_t mode)
{
    nvs_handle_t h;
    if (nvs_open(NVS_NS, NVS_READWRITE, &h) == ESP_OK) {
        nvs_set_u8(h, NVS_KEY, (uint8_t)mode);
        nvs_commit(h);
        nvs_close(h);
    }
}

static device_mode_t load_mode(void)
{
    nvs_handle_t h;
    uint8_t v = MODE_COUNTER;
    if (nvs_open(NVS_NS, NVS_READONLY, &h) == ESP_OK) {
        nvs_get_u8(h, NVS_KEY, &v);
        nvs_close(h);
    }
    return v == MODE_SECURITY ? MODE_SECURITY : MODE_COUNTER;
}

// ---------------------------------------------------------------------------
// alarme
// ---------------------------------------------------------------------------
static void alarm_trigger(void)
{
    if (s_status.alarm_on) return;
    hal_alarm_set(true);
    st_alarm(true);
    event_queue_push(EV_ALARM_ON, NULL);
    ESP_LOGW(TAG, "ALARME: porta aberta em modo segurança");
}

static void alarm_stop(event_type_t reason_event)
{
    if (!s_status.alarm_on) return;
    hal_alarm_set(false);
    st_alarm(false);
    event_queue_push(reason_event, reason_event == EV_ALARM_OFF ? "{\"reason\":\"disarmed\"}" : NULL);
}

// ---------------------------------------------------------------------------
// tratamento das mensagens
// ---------------------------------------------------------------------------
static void handle_presence(hal_presence_dir_t dir)
{
    if (s_status.mode != MODE_COUNTER) {
        ESP_LOGD(TAG, "presença ignorada (modo segurança)");
        return;
    }
    event_queue_push(dir == HAL_PRESENCE_ENTRY ? EV_ENTRY : EV_EXIT, NULL);
}

static void handle_door(hal_door_state_t door)
{
    if (door == s_status.door) return;
    st_door(door);
    event_queue_push(door == HAL_DOOR_OPEN ? EV_DOOR_OPEN : EV_DOOR_CLOSE, NULL);

    if (door == HAL_DOOR_OPEN && s_status.mode == MODE_SECURITY && !s_status.arming) {
        alarm_trigger();
    }
}

static void handle_set_mode(device_mode_t mode)
{
    if (mode == s_status.mode) return;

    st_mode(mode);
    persist_mode(mode);

    char payload[32];
    snprintf(payload, sizeof(payload), "{\"mode\":\"%s\"}", device_mode_name(mode));
    event_queue_push(EV_MODE_CHANGED, payload);
    ESP_LOGI(TAG, "modo → %s", device_mode_name(mode));

    if (mode == MODE_COUNTER) {
        s_arm_deadline_us = 0;
        st_arming(false);
        alarm_stop(EV_ALARM_OFF); // desarmado
    } else if (CONFIG_PORTA_ARM_DELAY_S > 0) {
        s_arm_deadline_us = esp_timer_get_time() + (int64_t)CONFIG_PORTA_ARM_DELAY_S * 1000000;
        st_arming(true);
        ESP_LOGI(TAG, "armando: %d s para sair", CONFIG_PORTA_ARM_DELAY_S);
    } else if (s_status.door == HAL_DOOR_OPEN) {
        alarm_trigger();
    }
}

static void handle_silence(void)
{
    if (!s_status.alarm_on) {
        ESP_LOGI(TAG, "silenciar: nenhum alarme ativo");
        return;
    }
    alarm_stop(EV_ALARM_SILENCED);
    ESP_LOGI(TAG, "alarme silenciado (continua em modo segurança)");
}

static void check_arming(void)
{
    if (s_arm_deadline_us == 0 || esp_timer_get_time() < s_arm_deadline_us) return;
    s_arm_deadline_us = 0;
    st_arming(false);
    ESP_LOGI(TAG, "modo segurança ARMADO");
    if (s_status.mode == MODE_SECURITY && s_status.door == HAL_DOOR_OPEN) {
        alarm_trigger();
    }
}

static void manager_task(void *arg)
{
    // Reiniciou em modo segurança com a porta aberta → alarme imediato
    if (s_status.mode == MODE_SECURITY && s_status.door == HAL_DOOR_OPEN) {
        alarm_trigger();
    }

    msg_t m;
    for (;;) {
        // Acorda a cada 200 ms para checar o fim do tempo para sair
        if (xQueueReceive(s_queue, &m, pdMS_TO_TICKS(200)) == pdTRUE) {
            switch (m.kind) {
            case MSG_PRESENCE: handle_presence((hal_presence_dir_t)m.value); break;
            case MSG_DOOR: handle_door((hal_door_state_t)m.value); break;
            case MSG_SET_MODE: handle_set_mode((device_mode_t)m.value); break;
            case MSG_SILENCE: handle_silence(); break;
            }
        }
        check_arming();
    }
}

// ---------------------------------------------------------------------------
// callbacks da HAL (rodam nas tarefas dos drivers) → só enfileiram
// ---------------------------------------------------------------------------
static void post(msg_kind_t kind, int value)
{
    msg_t m = { .kind = kind, .value = value };
    if (xQueueSend(s_queue, &m, pdMS_TO_TICKS(50)) != pdTRUE) {
        ESP_LOGW(TAG, "fila cheia, mensagem %d perdida", kind);
    }
}

static void on_presence(hal_presence_dir_t dir, void *ctx) { post(MSG_PRESENCE, dir); }
static void on_door(hal_door_state_t state, void *ctx) { post(MSG_DOOR, state); }

void mode_manager_set_mode(device_mode_t mode) { post(MSG_SET_MODE, mode); }
void mode_manager_silence(void) { post(MSG_SILENCE, 0); }

// ---------------------------------------------------------------------------
esp_err_t mode_manager_start(void)
{
    s_queue = xQueueCreate(32, sizeof(msg_t));
    if (!s_queue) return ESP_ERR_NO_MEM;

    ESP_ERROR_CHECK(hal_alarm_init());
    ESP_ERROR_CHECK(hal_door_init());
    ESP_ERROR_CHECK(hal_presence_init());
    ESP_LOGI(TAG, "drivers: presença=%s porta=%s alarme=%s",
             hal_presence_name(), hal_door_name(), hal_alarm_name());

    hal_alarm_set(false);
    s_status.mode = load_mode();
    s_status.door = hal_door_get_state();
    s_status.alarm_on = false;
    s_status.arming = false;

    char payload[32];
    snprintf(payload, sizeof(payload), "{\"mode\":\"%s\"}", device_mode_name(s_status.mode));
    event_queue_push(EV_BOOT, payload);
    ESP_LOGI(TAG, "modo restaurado da NVS: %s", device_mode_name(s_status.mode));

    if (xTaskCreate(manager_task, "mode_manager", 4096, NULL, 6, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }

    ESP_ERROR_CHECK(hal_door_start(on_door, NULL));
    ESP_ERROR_CHECK(hal_presence_start(on_presence, NULL));
    return ESP_OK;
}
