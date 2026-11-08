#pragma once
/*
 * Comunicação com o servidor (sempre a placa inicia — HTTPS):
 *
 *   POST /api/device/events     → lote de eventos (idempotente por boot_id+seq)
 *   POST /api/device/heartbeat  → estado da placa; a RESPOSTA traz o modo
 *                                 desejado e os comandos (canal servidor→placa)
 */
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t net_client_start(void);

#ifdef __cplusplus
}
#endif
