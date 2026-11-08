#pragma once
/*
 * HAL — Atuador de alarme (buzzer, sirene, LED...).
 *
 * CONTRATO DO DRIVER
 *  - set(true) liga e MANTÉM ligado até set(false). Padrão sonoro/bip
 *    intermitente é responsabilidade do driver.
 *  - Chamadas idempotentes (set(true) duas vezes não quebra nada).
 */
#include <stdbool.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const char *name;
    esp_err_t (*init)(void);
    esp_err_t (*set)(bool on);
} hal_alarm_driver_t;

esp_err_t hal_alarm_register(const hal_alarm_driver_t *drv);
esp_err_t hal_alarm_init(void);
esp_err_t hal_alarm_set(bool on);
const char *hal_alarm_name(void);

#ifdef __cplusplus
}
#endif
