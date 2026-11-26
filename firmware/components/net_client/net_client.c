#include "net_client.h"

#include <inttypes.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include "cJSON.h"
#include "esp_log.h"
#include "esp_netif_sntp.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"

#include "event_queue.h"
#include "http_api.h"
#include "mode_manager.h"
#include "wifi.h"

static const char *TAG = "net";

#define BATCH_MAX        20
#define RESP_CAP         1024
#define MAX_ACKS         8
#define BACKOFF_MAX_MS   30000
#define TIME_VALID_EPOCH 1700000000 // relógio antes disso = SNTP ainda não sincronizou

static uint32_t s_acks[MAX_ACKS]; // comandos executados, confirmados no próximo heartbeat
static size_t s_ack_count;
static char s_resp[RESP_CAP];

// ---------------------------------------------------------------------------
static bool time_is_synced(void)
{
    return time(NULL) > TIME_VALID_EPOCH;
}

/** Converte o instante do evento (uptime) em ISO-8601 UTC usando o relógio atual. */
static void event_time_iso(int64_t uptime_us, char *out, size_t cap)
{
    struct timeval tv;
    gettimeofday(&tv, NULL);
    int64_t now_epoch_us = (int64_t)tv.tv_sec * 1000000 + tv.tv_usec;
    int64_t ev_epoch_us = now_epoch_us - (esp_timer_get_time() - uptime_us);

    time_t secs = (time_t)(ev_epoch_us / 1000000);
    int ms = (int)((ev_epoch_us % 1000000) / 1000);
    struct tm tm;
    gmtime_r(&secs, &tm);
    size_t n = strftime(out, cap, "%Y-%m-%dT%H:%M:%S", &tm);
    snprintf(out + n, cap - n, ".%03dZ", ms);
}

// ---------------------------------------------------------------------------
// Heartbeat: envia estado, recebe modo desejado + comandos
// ---------------------------------------------------------------------------
static bool do_heartbeat(void)
{
    mode_status_t st = mode_manager_status();

    cJSON *root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "reported_mode", device_mode_name(st.mode));
    cJSON_AddStringToObject(root, "door_state", st.door == HAL_DOOR_OPEN ? "open" : "closed");
    cJSON_AddBoolToObject(root, "alarm_active", st.alarm_on);
    cJSON_AddStringToObject(root, "fw", CONFIG_PORTA_FW_VERSION);
    int rssi = wifi_rssi();
    if (rssi < 0) cJSON_AddNumberToObject(root, "rssi", rssi);
    cJSON_AddNumberToObject(root, "uptime_s", (double)(esp_timer_get_time() / 1000000));
    cJSON *acks = cJSON_AddArrayToObject(root, "acked_commands");
    size_t acks_sent = s_ack_count;
    for (size_t i = 0; i < acks_sent; i++) {
        cJSON_AddItemToArray(acks, cJSON_CreateNumber(s_acks[i]));
    }
    char *body = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    if (!body) return false;

    int status = 0;
    esp_err_t err = http_post_json("/api/device/heartbeat", body, s_resp, sizeof(s_resp), &status);
    cJSON_free(body);
    if (err != ESP_OK) return false;
    if (status != 200) {
        ESP_LOGW(TAG, "heartbeat HTTP %d: %s", status, s_resp);
        if (status == 401) ESP_LOGE(TAG, "token inválido: confira CONFIG_PORTA_DEVICE_TOKEN");
        return false;
    }

    // Servidor recebeu os acks enviados: remove-os da lista
    if (acks_sent > 0) {
        memmove(s_acks, s_acks + acks_sent, (s_ack_count - acks_sent) * sizeof(s_acks[0]));
        s_ack_count -= acks_sent;
    }

    cJSON *resp = cJSON_Parse(s_resp);
    if (!resp) {
        ESP_LOGW(TAG, "heartbeat: resposta não é JSON");
        return true;
    }

    // 1) Modo desejado
    device_mode_t desired;
    cJSON *dm = cJSON_GetObjectItem(resp, "desired_mode");
    if (cJSON_IsString(dm) && device_mode_parse(dm->valuestring, &desired) && desired != st.mode) {
        ESP_LOGI(TAG, "servidor pediu modo %s", dm->valuestring);
        mode_manager_set_mode(desired);
    }

    // 2) Comandos
    cJSON *cmds = cJSON_GetObjectItem(resp, "commands");
    cJSON *cmd;
    cJSON_ArrayForEach(cmd, cmds) {
        cJSON *id = cJSON_GetObjectItem(cmd, "id");
        cJSON *type = cJSON_GetObjectItem(cmd, "type");
        if (!cJSON_IsNumber(id) || !cJSON_IsString(type)) continue;

        uint32_t cid = (uint32_t)id->valuedouble;
        bool already = false;
        for (size_t i = 0; i < s_ack_count; i++) already |= s_acks[i] == cid;
        if (already) continue;
        if (s_ack_count >= MAX_ACKS) break;

        if (strcmp(type->valuestring, "silence_alarm") == 0) {
            ESP_LOGI(TAG, "comando %" PRIu32 ": silenciar alarme", cid);
            mode_manager_silence();
        } else {
            ESP_LOGW(TAG, "comando desconhecido: %s", type->valuestring);
        }
        s_acks[s_ack_count++] = cid;
    }

    cJSON_Delete(resp);
    return true;
}

// ---------------------------------------------------------------------------
// Eventos: envia em lote; remove da fila só quando o servidor confirma
// ---------------------------------------------------------------------------
static bool flush_events(void)
{
    static app_event_t batch[BATCH_MAX];
    size_t n = event_queue_peek(batch, BATCH_MAX);
    if (n == 0) return true;

    cJSON *root = cJSON_CreateObject();
    cJSON_AddNumberToObject(root, "boot_id", event_queue_boot_id());
    cJSON *arr = cJSON_AddArrayToObject(root, "events");
    char iso[32];
    for (size_t i = 0; i < n; i++) {
        cJSON *e = cJSON_CreateObject();
        cJSON_AddNumberToObject(e, "seq", batch[i].seq);
        cJSON_AddStringToObject(e, "type", event_type_name(batch[i].type));
        event_time_iso(batch[i].uptime_us, iso, sizeof(iso));
        cJSON_AddStringToObject(e, "occurred_at", iso);
        if (batch[i].payload[0]) {
            cJSON *p = cJSON_Parse(batch[i].payload);
            if (p) cJSON_AddItemToObject(e, "payload", p);
        }
        cJSON_AddItemToArray(arr, e);
    }
    char *body = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    if (!body) return false;

    int status = 0;
    esp_err_t err = http_post_json("/api/device/events", body, s_resp, sizeof(s_resp), &status);
    cJSON_free(body);
    if (err != ESP_OK) return false;

    uint32_t last_seq = batch[n - 1].seq;
    if (status == 200) {
        event_queue_ack(last_seq);
        ESP_LOGI(TAG, "%u evento(s) enviados (%s)", (unsigned)n, s_resp);
        return true;
    }
    if (status == 422) {
        // Lote malformado nunca vai passar: descarta para não travar a fila
        ESP_LOGE(TAG, "lote rejeitado (422), descartando: %s", s_resp);
        event_queue_ack(last_seq);
        return true;
    }
    ESP_LOGW(TAG, "eventos HTTP %d: %s", status, s_resp);
    return false;
}

// ---------------------------------------------------------------------------
static void sync_task(void *arg)
{
    int64_t next_hb = 0, next_flush = 0;
    int fails = 0;
    bool warned_time = false;

    for (;;) {
        if (!wifi_wait_connected(1000)) continue;

        int64_t now = esp_timer_get_time() / 1000; // ms
        bool ok = true;
        bool attempted = false; // só uma requisição de verdade mexe no contador de falhas

        if (now >= next_hb) {
            attempted = true;
            ok = do_heartbeat();
            next_hb = now + CONFIG_PORTA_HEARTBEAT_INTERVAL_MS;
        }

        if (ok && now >= next_flush && event_queue_count() > 0) {
            if (time_is_synced()) {
                attempted = true;
                ok = flush_events();
                // Ainda tem fila (estava offline)? envia o próximo lote logo
                next_flush = now + (event_queue_count() > 0 && ok ? 200 : CONFIG_PORTA_EVENT_FLUSH_INTERVAL_MS);
            } else if (!warned_time) {
                ESP_LOGW(TAG, "aguardando SNTP para enviar eventos com horário correto");
                warned_time = true;
            }
        }

        if (!attempted) {
        } else if (ok) {
            fails = 0;
        } else {
            // Backoff exponencial em falha de rede/servidor
            fails++;
            int64_t wait = (int64_t)CONFIG_PORTA_HEARTBEAT_INTERVAL_MS << (fails < 4 ? fails : 4);
            if (wait > BACKOFF_MAX_MS) wait = BACKOFF_MAX_MS;
            next_hb = next_flush = now + wait;
            ESP_LOGW(TAG, "falha #%d, nova tentativa em %" PRId64 " ms (%u evento(s) na fila)", fails, wait,
                     (unsigned)event_queue_count());
        }

        vTaskDelay(pdMS_TO_TICKS(100));
    }
}

esp_err_t net_client_start(void)
{
    if (strlen(CONFIG_PORTA_DEVICE_TOKEN) == 0) {
        ESP_LOGE(TAG, "Token vazio: configure em menuconfig → Porta Inteligente → Rede e servidor");
    }

    esp_err_t err = wifi_start();
    if (err != ESP_OK) {
        // Sem rede a placa continua funcionando localmente (contagem + alarme)
        ESP_LOGE(TAG, "Wi-Fi não iniciado: placa em modo apenas local");
        return ESP_OK;
    }

    // SNTP: horário real para os eventos (o servidor guarda em UTC)
    esp_sntp_config_t sntp = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");
    esp_netif_sntp_init(&sntp);

    if (xTaskCreate(sync_task, "net_sync", 10240, NULL, 5, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}
