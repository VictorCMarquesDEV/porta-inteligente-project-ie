/*
 * Driver de alarme para o buzzer ativo Mallory Sonalert PFD-21N30WQ.
 *
 * Datasheet: 3–30 Vdc (nominal 12 V), 12 mA máx., 3000 ± 500 Hz, 80 dB a 30 cm.
 * Fios: vermelho (+) · preto (−) contínuo · azul (−) pulsado (~3 Hz).
 * Tem oscilador interno: basta ligar/desligar a alimentação (não precisa de PWM).
 *
 * Ligação: vermelho no 5 V (VIN), azul (ou preto) no coletor de um NPN, emissor
 * no GND, base no GPIO por 1 kΩ (+ 10 kΩ base→GND para ficar mudo no boot).
 * GPIO em 1 → transistor conduz → buzzer toca.
 */
#include "sdkconfig.h"
#if CONFIG_PORTA_ALARM_DRIVER_BUZZER // só compila se escolhido no menuconfig

#include "alarm_buzzer.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_log.h"

static const char *TAG = "buzzer";

#define BUZZER_GPIO ((gpio_num_t)CONFIG_PORTA_BUZZER_GPIO)
#define LEVEL_ON    (CONFIG_PORTA_BUZZER_ACTIVE_LEVEL)
#define LEVEL_OFF   (!CONFIG_PORTA_BUZZER_ACTIVE_LEVEL)

static volatile bool s_on;

#if CONFIG_PORTA_BUZZER_SOFT_BEEP
// Bipe intermitente por software (para quem usar o fio preto, contínuo)
static void beep_task(void *arg)
{
    bool level = false;
    for (;;) {
        level = s_on ? !level : false;
        gpio_set_level(BUZZER_GPIO, level ? LEVEL_ON : LEVEL_OFF);
        vTaskDelay(pdMS_TO_TICKS(s_on ? 250 : 100));
    }
}
#endif

static esp_err_t buzzer_init(void)
{
    gpio_config_t io = {
        .pin_bit_mask = 1ULL << BUZZER_GPIO,
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    esp_err_t err = gpio_config(&io);
    if (err != ESP_OK) return err;
    gpio_set_level(BUZZER_GPIO, LEVEL_OFF);

#if CONFIG_PORTA_BUZZER_SOFT_BEEP
    if (xTaskCreate(beep_task, "buzzer", 2048, NULL, 4, NULL) != pdPASS) return ESP_ERR_NO_MEM;
#endif
    ESP_LOGI(TAG, "GPIO%d (ativo em %d)", BUZZER_GPIO, LEVEL_ON);
    return ESP_OK;
}

static esp_err_t buzzer_set(bool on)
{
    if (on != s_on) ESP_LOGW(TAG, "ALARME %s", on ? "LIGADO" : "desligado");
    s_on = on;
#if !CONFIG_PORTA_BUZZER_SOFT_BEEP
    gpio_set_level(BUZZER_GPIO, on ? LEVEL_ON : LEVEL_OFF);
#endif
    return ESP_OK;
}

const hal_alarm_driver_t alarm_buzzer_driver = {
    .name = "alarm_buzzer",
    .init = buzzer_init,
    .set = buzzer_set,
};

#endif // CONFIG_PORTA_ALARM_DRIVER_BUZZER
