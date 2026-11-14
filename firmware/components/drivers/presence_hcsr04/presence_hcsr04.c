/*
 * Driver de presença com direção usando 2× HC-SR04 (datasheet Elecfreaks).
 *
 * Datasheet:
 *  - TRIG: pulso alto de ≥ 10 µs inicia a medição.
 *  - ECHO: pulso alto com largura proporcional à distância → cm = µs / 58.
 *  - Ciclo de medição recomendado ≥ 60 ms (evita o eco do disparo anterior).
 *  - Alimentação e ECHO em 5 V → o ECHO passa por divisor 1k/2k (≈3,3 V),
 *    pois o ESP32 aceita no máximo VDD + 0,3 V (datasheet ESP32, tabela 5-3).
 *
 * Funcionamento:
 *  1. Os sensores disparam ALTERNADOS (nunca juntos), a cada SLOT_MS: um sensor
 *     não ouve o eco do outro e cada um mede a cada 2 × SLOT_MS (≥ 60 ms).
 *  2. No boot, cada sensor mede a distância de referência da passagem vazia.
 *     "Presente" = medida < referência − margem (com confirmação de leituras).
 *  3. Direção pela ordem: FORA depois DENTRO = entrada; DENTRO depois FORA = saída.
 */
#include "sdkconfig.h"
#if CONFIG_PORTA_PRESENCE_DRIVER_HCSR04 // só compila se escolhido no menuconfig

#include "presence_hcsr04.h"

#include <stdlib.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"

static const char *TAG = "hcsr04";

#define US_PER_CM        58                                   // datasheet: µs / 58 = cm
#define MIN_CM           2                                    // datasheet: alcance mínimo
#define ECHO_TIMEOUT_MS  ((CONFIG_PORTA_HCSR04_MAX_CM * US_PER_CM) / 1000 + 5)
#define CALIB_SAMPLES    15
#define MIN_THRESHOLD_CM 10
#define NEAR_CONFIRM     2   // leituras "perto" seguidas para considerar presente
#define FAR_CONFIRM      3   // leituras "longe" seguidas para considerar livre

typedef struct {
    const char *name;
    gpio_num_t trig;
    gpio_num_t echo;
    volatile int64_t rise_us;
    volatile int64_t width_us;
    volatile TaskHandle_t waiter;
    int threshold_cm;
    bool present;
    int near_n;
    int far_n;
} sonar_t;

static sonar_t s_out = {
    .name = "externo",
    .trig = (gpio_num_t)CONFIG_PORTA_HCSR04_OUT_TRIG_GPIO,
    .echo = (gpio_num_t)CONFIG_PORTA_HCSR04_OUT_ECHO_GPIO,
};
static sonar_t s_in = {
    .name = "interno",
    .trig = (gpio_num_t)CONFIG_PORTA_HCSR04_IN_TRIG_GPIO,
    .echo = (gpio_num_t)CONFIG_PORTA_HCSR04_IN_ECHO_GPIO,
};

static hal_presence_cb_t s_cb;
static void *s_ctx;
static TaskHandle_t s_task;

// ---------------------------------------------------------------------------
// Medição
// ---------------------------------------------------------------------------
static void echo_isr(void *arg)
{
    sonar_t *s = (sonar_t *)arg;
    int64_t now = esp_timer_get_time();
    if (gpio_get_level(s->echo)) {
        s->rise_us = now; // início do pulso de eco
        return;
    }
    if (s->rise_us == 0) return;
    s->width_us = now - s->rise_us;
    s->rise_us = 0;
    BaseType_t woken = pdFALSE;
    if (s->waiter) vTaskNotifyGiveFromISR(s->waiter, &woken);
    portYIELD_FROM_ISR(woken);
}

/** Distância em cm, ou -1 se não houve eco dentro do alcance configurado. */
static int measure_cm(sonar_t *s)
{
    s->width_us = -1;
    s->rise_us = 0;
    s->waiter = xTaskGetCurrentTaskHandle();
    ulTaskNotifyTake(pdTRUE, 0); // descarta notificação antiga

    gpio_set_level(s->trig, 1);
    esp_rom_delay_us(12); // datasheet: ≥ 10 µs
    gpio_set_level(s->trig, 0);

    bool got = ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(ECHO_TIMEOUT_MS) + 1) > 0;
    s->waiter = NULL;
    if (!got || s->width_us <= 0) return -1;

    int cm = (int)(s->width_us / US_PER_CM);
    return (cm >= MIN_CM && cm <= CONFIG_PORTA_HCSR04_MAX_CM) ? cm : -1;
}

static int cmp_int(const void *a, const void *b)
{
    return *(const int *)a - *(const int *)b;
}

/** Mede a passagem vazia e define o limiar de detecção de cada sensor. */
static void calibrate(void)
{
    int out[CALIB_SAMPLES], in[CALIB_SAMPLES];
    int n_out = 0, n_in = 0;
    for (int i = 0; i < CALIB_SAMPLES; i++) {
        int d = measure_cm(&s_out);
        if (d > 0) out[n_out++] = d;
        vTaskDelay(pdMS_TO_TICKS(CONFIG_PORTA_HCSR04_SLOT_MS));
        d = measure_cm(&s_in);
        if (d > 0) in[n_in++] = d;
        vTaskDelay(pdMS_TO_TICKS(CONFIG_PORTA_HCSR04_SLOT_MS));
    }

    sonar_t *sensors[2] = { &s_out, &s_in };
    int *samples[2] = { out, in };
    int counts[2] = { n_out, n_in };
    for (int k = 0; k < 2; k++) {
        // Mediana das leituras válidas; sem eco = nada até o alcance máximo
        int base = CONFIG_PORTA_HCSR04_MAX_CM;
        if (counts[k] > 0) {
            qsort(samples[k], counts[k], sizeof(int), cmp_int);
            base = samples[k][counts[k] / 2];
        }
        int th = base - CONFIG_PORTA_HCSR04_MARGIN_CM;
        if (th < MIN_THRESHOLD_CM) {
            ESP_LOGW(TAG, "%s: referência de %d cm é curta demais para a margem; usando %d cm",
                     sensors[k]->name, base, MIN_THRESHOLD_CM);
            th = MIN_THRESHOLD_CM;
        }
        sensors[k]->threshold_cm = th;
        ESP_LOGI(TAG, "%s: referência %d cm (%d/%d leituras) → detecta abaixo de %d cm",
                 sensors[k]->name, base, counts[k], CALIB_SAMPLES, th);
    }
}

/** Atualiza "presente/livre" com confirmação (filtra leituras isoladas). */
static void update_presence(sonar_t *s, int cm)
{
    bool near = cm > 0 && cm < s->threshold_cm;
    if (near) {
        s->far_n = 0;
        if (!s->present && ++s->near_n >= NEAR_CONFIRM) s->present = true;
    } else {
        s->near_n = 0;
        if (s->present && ++s->far_n >= FAR_CONFIRM) s->present = false;
    }
}

static void emit(hal_presence_dir_t dir)
{
    ESP_LOGI(TAG, "%s", dir == HAL_PRESENCE_ENTRY ? "ENTRADA" : "SAÍDA");
    if (s_cb) s_cb(dir, s_ctx);
}

// ---------------------------------------------------------------------------
// Máquina de estados da direção
// ---------------------------------------------------------------------------
typedef enum {
    ST_IDLE,       // passagem livre
    ST_OUT_FIRST,  // externo detectou primeiro → pode ser entrada
    ST_IN_FIRST,   // interno detectou primeiro → pode ser saída
    ST_WAIT_CLEAR, // já contou; espera os dois liberarem
} dir_state_t;

static void sonar_task(void *arg)
{
    ESP_LOGI(TAG, "calibrando: mantenha a passagem livre por ~1 s");
    calibrate();

    dir_state_t st = ST_IDLE;
    int64_t last_seen_ms = 0;

    for (;;) {
        // Disparos alternados: externo, espera, interno, espera
        update_presence(&s_out, measure_cm(&s_out));
        vTaskDelay(pdMS_TO_TICKS(CONFIG_PORTA_HCSR04_SLOT_MS));
        update_presence(&s_in, measure_cm(&s_in));
        vTaskDelay(pdMS_TO_TICKS(CONFIG_PORTA_HCSR04_SLOT_MS));

        int64_t now_ms = esp_timer_get_time() / 1000;
        switch (st) {
        case ST_IDLE:
            if (s_out.present && !s_in.present) {
                st = ST_OUT_FIRST;
                last_seen_ms = now_ms;
            } else if (s_in.present && !s_out.present) {
                st = ST_IN_FIRST;
                last_seen_ms = now_ms;
            }
            // os dois ao mesmo tempo sem ordem definida: aguarda
            break;

        case ST_OUT_FIRST:
            if (s_in.present) {
                emit(HAL_PRESENCE_ENTRY);
                st = ST_WAIT_CLEAR;
            } else if (s_out.present) {
                last_seen_ms = now_ms; // ainda parada no externo
            } else if (now_ms - last_seen_ms > CONFIG_PORTA_HCSR04_PASSAGE_TIMEOUT_MS) {
                st = ST_IDLE; // desistiu: não conta
            }
            break;

        case ST_IN_FIRST:
            if (s_out.present) {
                emit(HAL_PRESENCE_EXIT);
                st = ST_WAIT_CLEAR;
            } else if (s_in.present) {
                last_seen_ms = now_ms;
            } else if (now_ms - last_seen_ms > CONFIG_PORTA_HCSR04_PASSAGE_TIMEOUT_MS) {
                st = ST_IDLE;
            }
            break;

        case ST_WAIT_CLEAR:
            if (!s_out.present && !s_in.present) st = ST_IDLE; // evita contar a mesma pessoa 2×
            break;
        }
    }
}

// ---------------------------------------------------------------------------
// HAL
// ---------------------------------------------------------------------------
static esp_err_t setup_sensor(sonar_t *s)
{
    gpio_config_t trig = {
        .pin_bit_mask = 1ULL << s->trig,
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    esp_err_t err = gpio_config(&trig);
    if (err != ESP_OK) return err;
    gpio_set_level(s->trig, 0);

    // ECHO: GPIO34/35 são só entrada e sem pull (datasheet ESP32); o módulo
    // empurra o sinal ativamente pelo divisor, então não precisa de pull.
    gpio_config_t echo = {
        .pin_bit_mask = 1ULL << s->echo,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_ANYEDGE,
    };
    err = gpio_config(&echo);
    if (err != ESP_OK) return err;
    return gpio_isr_handler_add(s->echo, echo_isr, s);
}

static esp_err_t hcsr04_init(void)
{
    esp_err_t err = gpio_install_isr_service(0);
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) return err; // já instalado = ok

    err = setup_sensor(&s_out);
    if (err == ESP_OK) err = setup_sensor(&s_in);
    if (err == ESP_OK) {
        ESP_LOGI(TAG, "externo TRIG=%d ECHO=%d · interno TRIG=%d ECHO=%d",
                 s_out.trig, s_out.echo, s_in.trig, s_in.echo);
    }
    return err;
}

static esp_err_t hcsr04_start(hal_presence_cb_t cb, void *ctx)
{
    s_cb = cb;
    s_ctx = ctx;
    if (!s_task && xTaskCreate(sonar_task, "hcsr04", 3072, NULL, 5, &s_task) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}

static esp_err_t hcsr04_stop(void)
{
    s_cb = NULL;
    return ESP_OK;
}

const hal_presence_driver_t presence_hcsr04_driver = {
    .name = "presence_hcsr04",
    .init = hcsr04_init,
    .start = hcsr04_start,
    .stop = hcsr04_stop,
};

#endif // CONFIG_PORTA_PRESENCE_DRIVER_HCSR04
