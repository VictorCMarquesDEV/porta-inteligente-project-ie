#pragma once
/*
 * Fila de eventos (buffer offline em RAM).
 *
 *  - Cada evento ganha um seq crescente dentro do boot atual; junto com o
 *    boot_id (aleatório por boot) torna o envio idempotente no servidor.
 *  - Guarda o instante em tempo de uptime; o horário real (UTC) é calculado
 *    na hora do envio, quando o SNTP já sincronizou.
 *  - Só é removido depois que o servidor confirma (event_queue_ack).
 *  - Cheia → descarta o mais antigo.
 */
#include <stdint.h>
#include <stddef.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    EV_ENTRY = 0,
    EV_EXIT,
    EV_DOOR_OPEN,
    EV_DOOR_CLOSE,
    EV_ALARM_ON,
    EV_ALARM_OFF,
    EV_ALARM_SILENCED,
    EV_MODE_CHANGED,
    EV_BOOT,
} event_type_t;

#define EVENT_PAYLOAD_MAX 48

typedef struct {
    uint32_t seq;
    event_type_t type;
    int64_t uptime_us;                 // esp_timer_get_time() no momento do evento
    char payload[EVENT_PAYLOAD_MAX];   // JSON de objeto ("{...}") ou vazio
} app_event_t;

esp_err_t event_queue_init(void);

/** Enfileira um evento. payload_json pode ser NULL. Thread-safe. */
void event_queue_push(event_type_t type, const char *payload_json);

/** Copia até max eventos mais antigos para out (sem remover). Retorna quantos. */
size_t event_queue_peek(app_event_t *out, size_t max);

/** Remove todos os eventos com seq <= last_seq (confirmados pelo servidor). */
void event_queue_ack(uint32_t last_seq);

size_t event_queue_count(void);
uint32_t event_queue_boot_id(void);
const char *event_type_name(event_type_t type);

#ifdef __cplusplus
}
#endif
