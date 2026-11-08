#pragma once
/*
 * HAL — Sensor de porta (aberta / fechada).
 *
 * CONTRATO DO DRIVER
 *  - Faz o debounce internamente: só chama o callback em MUDANÇA estável.
 *  - Callback em contexto de TAREFA (nunca de ISR).
 *  - get_state() retorna o estado atual a qualquer momento.
 */
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    HAL_DOOR_CLOSED = 0,
    HAL_DOOR_OPEN = 1,
} hal_door_state_t;

typedef void (*hal_door_cb_t)(hal_door_state_t state, void *ctx);

typedef struct {
    const char *name;
    esp_err_t (*init)(void);
    esp_err_t (*start)(hal_door_cb_t cb, void *ctx);
    hal_door_state_t (*get_state)(void);
} hal_door_driver_t;

esp_err_t hal_door_register(const hal_door_driver_t *drv);
esp_err_t hal_door_init(void);
esp_err_t hal_door_start(hal_door_cb_t cb, void *ctx);
hal_door_state_t hal_door_get_state(void);
const char *hal_door_name(void);

#ifdef __cplusplus
}
#endif
