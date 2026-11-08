#include "event_queue.h"

#include <inttypes.h>
#include <string.h>
#include <stdlib.h>
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "sdkconfig.h"

static const char *TAG = "event_queue";

#define CAPACITY CONFIG_PORTA_EVENT_QUEUE_SIZE

static app_event_t *s_buf;
static size_t s_head;   // índice do mais antigo
static size_t s_count;
static uint32_t s_next_seq = 1;
static uint32_t s_boot_id;
static SemaphoreHandle_t s_mutex;

esp_err_t event_queue_init(void)
{
    s_buf = calloc(CAPACITY, sizeof(app_event_t));
    if (!s_buf) return ESP_ERR_NO_MEM;
    s_mutex = xSemaphoreCreateMutex();
    if (!s_mutex) return ESP_ERR_NO_MEM;

    // boot_id em 31 bits (cabe em bigint e em number do JS sem sinal)
    s_boot_id = esp_random() & 0x7FFFFFFF;
    ESP_LOGI(TAG, "boot_id=%" PRIu32 ", capacidade=%d", s_boot_id, CAPACITY);
    return ESP_OK;
}

void event_queue_push(event_type_t type, const char *payload_json)
{
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    if (s_count == CAPACITY) {
        ESP_LOGW(TAG, "buffer cheio: descartando seq %" PRIu32, s_buf[s_head].seq);
        s_head = (s_head + 1) % CAPACITY;
        s_count--;
    }
    app_event_t *e = &s_buf[(s_head + s_count) % CAPACITY];
    e->seq = s_next_seq++;
    e->type = type;
    e->uptime_us = esp_timer_get_time();
    if (payload_json) {
        strlcpy(e->payload, payload_json, sizeof(e->payload));
    } else {
        e->payload[0] = '\0';
    }
    uint32_t seq = e->seq;
    s_count++;
    xSemaphoreGive(s_mutex);

    ESP_LOGI(TAG, "+ %s (seq %" PRIu32 ")", event_type_name(type), seq);
}

size_t event_queue_peek(app_event_t *out, size_t max)
{
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    size_t n = s_count < max ? s_count : max;
    for (size_t i = 0; i < n; i++) {
        out[i] = s_buf[(s_head + i) % CAPACITY];
    }
    xSemaphoreGive(s_mutex);
    return n;
}

void event_queue_ack(uint32_t last_seq)
{
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    while (s_count > 0 && s_buf[s_head].seq <= last_seq) {
        s_head = (s_head + 1) % CAPACITY;
        s_count--;
    }
    xSemaphoreGive(s_mutex);
}

size_t event_queue_count(void)
{
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    size_t n = s_count;
    xSemaphoreGive(s_mutex);
    return n;
}

uint32_t event_queue_boot_id(void)
{
    return s_boot_id;
}

const char *event_type_name(event_type_t type)
{
    // Os nomes DEVEM bater com o enum event_type do banco
    switch (type) {
    case EV_ENTRY: return "entry";
    case EV_EXIT: return "exit";
    case EV_DOOR_OPEN: return "door_open";
    case EV_DOOR_CLOSE: return "door_close";
    case EV_ALARM_ON: return "alarm_on";
    case EV_ALARM_OFF: return "alarm_off";
    case EV_ALARM_SILENCED: return "alarm_silenced";
    case EV_MODE_CHANGED: return "mode_changed";
    case EV_BOOT: return "boot";
    }
    return "boot";
}
