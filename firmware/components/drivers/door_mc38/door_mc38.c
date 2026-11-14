/*
 * Driver de porta para o MC-38 (reed switch magnético, sem polaridade).
 *
 * Datasheet: contato FECHADO com o ímã junto (porta fechada) e ABERTO quando o
 * ímã se afasta (porta aberta); distância de acionamento 15–25 mm.
 *
 * Ligação: um fio no GPIO (pull-up interno ~45 kΩ, datasheet ESP32) e o outro
 * no GND. Porta fechada → contato fechado → GPIO em 0. Porta aberta → pull-up → 1.
 * O nível de "aberta" é configurável (CONFIG_PORTA_MC38_OPEN_LEVEL) para peças NA.
 */
#include "sdkconfig.h"
#if CONFIG_PORTA_DOOR_DRIVER_MC38 // só compila se escolhido no menuconfig

#include "door_mc38.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_log.h"

static const char *TAG = "mc38";

#define DOOR_GPIO   ((gpio_num_t)CONFIG_PORTA_MC38_GPIO)
#define POLL_MS     10
#define STABLE_READS (CONFIG_PORTA_MC38_DEBOUNCE_MS / POLL_MS > 0 ? CONFIG_PORTA_MC38_DEBOUNCE_MS / POLL_MS : 1)

static hal_door_cb_t s_cb;
static void *s_ctx;
static TaskHandle_t s_task;
static volatile hal_door_state_t s_state = HAL_DOOR_CLOSED;

static hal_door_state_t read_raw(void)
{
    return gpio_get_level(DOOR_GPIO) == CONFIG_PORTA_MC38_OPEN_LEVEL ? HAL_DOOR_OPEN : HAL_DOOR_CLOSED;
}

static void poll_task(void *arg)
{
    hal_door_state_t candidate = s_state;
    int stable = 0;
    for (;;) {
        hal_door_state_t raw = read_raw();
        if (raw == candidate) {
            if (stable < STABLE_READS) stable++;
        } else {
            candidate = raw;
            stable = 0;
        }
        // Só avisa em mudança ESTÁVEL (contrato da HAL: debounce no driver)
        if (stable == STABLE_READS && candidate != s_state) {
            s_state = candidate;
            ESP_LOGI(TAG, "porta %s", s_state == HAL_DOOR_OPEN ? "ABERTA" : "fechada");
            if (s_cb) s_cb(s_state, s_ctx);
        }
        vTaskDelay(pdMS_TO_TICKS(POLL_MS));
    }
}

static esp_err_t mc38_init(void)
{
    gpio_config_t io = {
        .pin_bit_mask = 1ULL << DOOR_GPIO,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    esp_err_t err = gpio_config(&io);
    if (err == ESP_OK) {
        s_state = read_raw();
        ESP_LOGI(TAG, "GPIO%d · porta %s no boot", DOOR_GPIO, s_state == HAL_DOOR_OPEN ? "ABERTA" : "fechada");
    }
    return err;
}

static esp_err_t mc38_start(hal_door_cb_t cb, void *ctx)
{
    s_cb = cb;
    s_ctx = ctx;
    if (!s_task && xTaskCreate(poll_task, "mc38", 2048, NULL, 5, &s_task) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}

static hal_door_state_t mc38_get_state(void)
{
    return s_state;
}

const hal_door_driver_t door_mc38_driver = {
    .name = "door_mc38",
    .init = mc38_init,
    .start = mc38_start,
    .get_state = mc38_get_state,
};

#endif // CONFIG_PORTA_DOOR_DRIVER_MC38
