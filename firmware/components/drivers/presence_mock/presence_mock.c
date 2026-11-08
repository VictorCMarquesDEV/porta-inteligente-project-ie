#include "sdkconfig.h"
#if CONFIG_PORTA_PRESENCE_DRIVER_MOCK // só compila se escolhido no menuconfig

#include "presence_mock.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_random.h"
#include "sdkconfig.h"

static const char *TAG = "presence_mock";

static hal_presence_cb_t s_cb;
static void *s_ctx;
static TaskHandle_t s_task;

static void mock_task(void *arg)
{
    int inside = 0;
    const uint32_t min_s = CONFIG_PORTA_MOCK_PRESENCE_MIN_S;
    const uint32_t max_s = CONFIG_PORTA_MOCK_PRESENCE_MAX_S > min_s ? CONFIG_PORTA_MOCK_PRESENCE_MAX_S : min_s + 1;

    for (;;) {
        uint32_t wait_s = min_s + esp_random() % (max_s - min_s + 1);
        vTaskDelay(pdMS_TO_TICKS(wait_s * 1000));

        // Mais entradas que saídas quando vazio; nunca sai alguém que não entrou
        hal_presence_dir_t dir = (inside == 0 || (esp_random() % 100) < 55) ? HAL_PRESENCE_ENTRY : HAL_PRESENCE_EXIT;
        inside += dir == HAL_PRESENCE_ENTRY ? 1 : -1;
        ESP_LOGD(TAG, "%s (simulado, %d dentro)", dir == HAL_PRESENCE_ENTRY ? "entrada" : "saída", inside);
        if (s_cb) s_cb(dir, s_ctx);
    }
}

static esp_err_t mock_init(void)
{
    ESP_LOGW(TAG, "Sensor de presença SIMULADO ativo");
    return ESP_OK;
}

static esp_err_t mock_start(hal_presence_cb_t cb, void *ctx)
{
    s_cb = cb;
    s_ctx = ctx;
    if (!s_task) {
        xTaskCreate(mock_task, "presence_mock", 2048, NULL, 4, &s_task);
    }
    return ESP_OK;
}

static esp_err_t mock_stop(void)
{
    s_cb = NULL;
    return ESP_OK;
}

const hal_presence_driver_t presence_mock_driver = {
    .name = "presence_mock",
    .init = mock_init,
    .start = mock_start,
    .stop = mock_stop,
};

#endif // CONFIG_PORTA_PRESENCE_DRIVER_MOCK
