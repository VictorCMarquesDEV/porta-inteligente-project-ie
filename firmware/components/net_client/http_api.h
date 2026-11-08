#pragma once
#include <stddef.h>
#include "esp_err.h"

/**
 * POST JSON autenticado (Authorization: Bearer <token>) em CONFIG_PORTA_SERVER_URL + path.
 * Reaproveita a conexão TLS (keep-alive). Resposta copiada para resp (terminada em \0).
 * Retorna ESP_OK se houve resposta HTTP (veja *status); erro = falha de rede/TLS.
 */
esp_err_t http_post_json(const char *path, const char *body, char *resp, size_t resp_cap, int *status);
