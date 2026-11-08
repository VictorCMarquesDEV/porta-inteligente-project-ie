#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

/** Conecta em modo estação e reconecta sozinho se cair. */
esp_err_t wifi_start(void);

/** Espera até timeout_ms por conexão. Retorna true se conectado. */
bool wifi_wait_connected(uint32_t timeout_ms);

/** RSSI atual em dBm (0 se desconectado). */
int wifi_rssi(void);
