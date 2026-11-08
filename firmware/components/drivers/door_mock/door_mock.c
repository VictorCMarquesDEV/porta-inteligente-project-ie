#include "sdkconfig.h"
#if CONFIG_PORTA_DOOR_DRIVER_MOCK // só compila se escolhido no menuconfig

#include "door_mock.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "sdkconfig.h"

static const char *TAG = "door_mock";

#define DOOR_GPIO      ((gpio_num_t)CONFIG_PORTA_MOCK_DOOR_GPIO)
#define POLL_MS        20
#define DEBOUNCE_READS 3   // 3 × 20 ms = 60 ms estável

static hal_door_cb_t s_cb;
static void *s_ctx;
static TaskHandle_t s_task;
static volatile hal_door_state_t s_state = HAL_DOOR_CLOSED;

static hal_door_state_t read_raw(void)
{
    // Botão com pull-up: pressionado = nível 0 = porta ABERTA
    return gpio_get_level(DOOR_GPIO) == 0 ? HAL_DOOR_OPEN : HAL_DOOR_CLOSED;
}

static void poll_task(void *arg)
{
    hal_door_state_t candidate = s_state;
    int stable = 0;
    for (;;) {
        hal_door_state_t raw = read_raw();
        if (raw == candidate) {
            if (stable < DEBOUNCE_READS) stable++;
        } else {
            candidate = raw;
            stable = 0;
        }
        if (stable == DEBOUNCE_READS && candidate != s_state) {
            s_state = candidate;
            ESP_LOGI(TAG, "porta %s", s_state == HAL_DOOR_OPEN ? "ABERTA" : "fechada");
            if (s_cb) s_cb(s_state, s_ctx);
        }
        vTaskDelay(pdMS_TO_TICKS(POLL_MS));
    }
}

static esp_err_t mock_init(void)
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
        ESP_LOGW(TAG, "Sensor de porta SIMULADO: segure o botão no GPIO%d para 'abrir' a porta", DOOR_GPIO);
    }
    return err;
}

static esp_err_t mock_start(hal_door_cb_t cb, void *ctx)
{
    s_cb = cb;
    s_ctx = ctx;
    if (!s_task) {
        xTaskCreate(poll_task, "door_mock", 2048, NULL, 5, &s_task);
    }
    return ESP_OK;
}

static hal_door_state_t mock_get_state(void)
{
    return s_state;
}

const hal_door_driver_t door_mock_driver = {
    .name = "door_mock",
    .init = mock_init,
    .start = mock_start,
    .get_state = mock_get_state,
};

#endif // CONFIG_PORTA_DOOR_DRIVER_MOCK
