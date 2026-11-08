#pragma once
/*
 * Máquina de estados da porta.
 *
 *   COUNTER  (aberto ao público): conta entradas/saídas. Porta aberta é normal.
 *   SECURITY (fechado):           ignora contagem. Porta aberta → ALARME
 *                                 (após o tempo para sair, ao armar).
 *
 *   Alarme ligado só desliga por:
 *     - silenciar (comando do painel)  → buzzer desliga, continua em SECURITY
 *     - desarmar  (modo → COUNTER)     → buzzer desliga
 *   Fechar a porta NÃO desliga o alarme.
 *
 * Toda entrada (sensores, rede) vira uma mensagem numa fila e é processada
 * por uma única tarefa → sem condições de corrida.
 */
#include <stdbool.h>
#include "esp_err.h"
#include "hal_door.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    MODE_COUNTER = 0,
    MODE_SECURITY = 1,
} device_mode_t;

typedef struct {
    device_mode_t mode;
    hal_door_state_t door;
    bool alarm_on;
    bool arming;          // dentro do tempo para sair
} mode_status_t;

/** Inicializa a HAL, restaura o modo salvo na NVS e inicia a tarefa. */
esp_err_t mode_manager_start(void);

/** Pede troca de modo (vinda do servidor). Assíncrono. */
void mode_manager_set_mode(device_mode_t mode);

/** Silencia o alarme sem desarmar. Assíncrono. */
void mode_manager_silence(void);

/** Fotografia do estado atual (thread-safe). */
mode_status_t mode_manager_status(void);

const char *device_mode_name(device_mode_t mode);
bool device_mode_parse(const char *s, device_mode_t *out);

#ifdef __cplusplus
}
#endif
