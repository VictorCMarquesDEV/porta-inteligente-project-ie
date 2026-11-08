#pragma once
/*
 * HAL — Sensor de presença (contagem de pessoas com direção).
 *
 * CONTRATO DO DRIVER
 *  - Deve detectar a DIREÇÃO: entrada ou saída (ex.: dois sensores em
 *    sequência, sensor ToF, câmera...). Como faz isso é problema do driver.
 *  - O callback deve ser chamado em contexto de TAREFA (nunca de ISR).
 *    Se a peça usa interrupção, o driver repassa para uma tarefa própria.
 *  - Um callback = uma pessoa.
 */
#include <stdbool.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    HAL_PRESENCE_ENTRY = 0,
    HAL_PRESENCE_EXIT = 1,
} hal_presence_dir_t;

typedef void (*hal_presence_cb_t)(hal_presence_dir_t dir, void *ctx);

typedef struct {
    const char *name;
    esp_err_t (*init)(void);
    esp_err_t (*start)(hal_presence_cb_t cb, void *ctx);
    esp_err_t (*stop)(void);
} hal_presence_driver_t;

esp_err_t hal_presence_register(const hal_presence_driver_t *drv);
esp_err_t hal_presence_init(void);
esp_err_t hal_presence_start(hal_presence_cb_t cb, void *ctx);
esp_err_t hal_presence_stop(void);
const char *hal_presence_name(void);

#ifdef __cplusplus
}
#endif
