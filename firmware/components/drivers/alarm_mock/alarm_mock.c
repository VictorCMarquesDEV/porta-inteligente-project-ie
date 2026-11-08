#include "sdkconfig.h"
#if CONFIG_PORTA_ALARM_DRIVER_MOCK // só compila se escolhido no menuconfig

#include "alarm_mock.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "sdkconfig.h"

static const char *TAG = "alarm_mock";

#define LED_GPIO CONFIG_PORTA_MOCK_ALARM_LED_GPIO

static volatile bool s_on;
static TaskHandle_t s_task;

static void blink_task(void *arg)
{
    bool level = false;
    for (;;) {
        if (s_on) {
            level = !level;
        } else {
            level = false;
        }
#if LED_GPIO >= 0
        gpio_set_level((gpio_num_t)LED_GPIO, level);
#endif
        vTaskDelay(pdMS_TO_TICKS(s_on ? 150 : 500));
    }
}

static esp_err_t mock_init(void)
{
#if LED_GPIO >= 0
    gpio_reset_pin((gpio_num_t)LED_GPIO);
    gpio_set_direction((gpio_num_t)LED_GPIO, GPIO_MODE_OUTPUT);
    gpio_set_level((gpio_num_t)LED_GPIO, 0);
#endif
    xTaskCreate(blink_task, "alarm_mock", 2048, NULL, 3, &s_task);
    ESP_LOGW(TAG, "Alarme SIMULADO ativo (LED no GPIO%d)", LED_GPIO);
    return ESP_OK;
}

static esp_err_t mock_set(bool on)
{
    if (on != s_on) {
        ESP_LOGW(TAG, "ALARME %s", on ? "LIGADO" : "desligado");
    }
    s_on = on;
    return ESP_OK;
}

const hal_alarm_driver_t alarm_mock_driver = {
    .name = "alarm_mock",
    .init = mock_init,
    .set = mock_set,
};

#endif // CONFIG_PORTA_ALARM_DRIVER_MOCK
