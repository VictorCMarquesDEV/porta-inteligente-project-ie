#include "http_api.h"

#include <stdio.h>
#include <string.h>
#include "esp_crt_bundle.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "sdkconfig.h"

static const char *TAG = "http";

typedef struct {
    char *buf;
    size_t len;
    size_t cap;
} resp_buf_t;

static esp_http_client_handle_t s_client;
static char s_auth[160];

static esp_err_t on_http_event(esp_http_client_event_t *evt)
{
    resp_buf_t *r = (resp_buf_t *)evt->user_data;
    if (evt->event_id == HTTP_EVENT_ON_DATA && r && r->cap > 0) {
        size_t room = r->cap - 1 - r->len;
        size_t n = (size_t)evt->data_len < room ? (size_t)evt->data_len : room;
        if (n > 0) {
            memcpy(r->buf + r->len, evt->data, n);
            r->len += n;
            r->buf[r->len] = '\0';
        }
    }
    return ESP_OK;
}

static esp_err_t ensure_client(const char *url)
{
    if (s_client) {
        return esp_http_client_set_url(s_client, url);
    }
    esp_http_client_config_t cfg = {
        .url = url,
        .method = HTTP_METHOD_POST,
        .timeout_ms = CONFIG_PORTA_HTTP_TIMEOUT_MS,
        .crt_bundle_attach = esp_crt_bundle_attach, // valida o certificado do servidor
        .keep_alive_enable = true,
        .event_handler = on_http_event,
        .buffer_size = 2048,
        .buffer_size_tx = 1024,
    };
    s_client = esp_http_client_init(&cfg);
    if (!s_client) return ESP_FAIL;

    snprintf(s_auth, sizeof(s_auth), "Bearer %s", CONFIG_PORTA_DEVICE_TOKEN);
    esp_http_client_set_header(s_client, "Authorization", s_auth);
    esp_http_client_set_header(s_client, "Content-Type", "application/json");
    esp_http_client_set_header(s_client, "User-Agent", "porta-inteligente-esp32/" CONFIG_PORTA_FW_VERSION);
    return ESP_OK;
}

static void reset_client(void)
{
    if (s_client) {
        esp_http_client_cleanup(s_client);
        s_client = NULL;
    }
}

esp_err_t http_post_json(const char *path, const char *body, char *resp, size_t resp_cap, int *status)
{
    char url[256];
    snprintf(url, sizeof(url), "%s%s", CONFIG_PORTA_SERVER_URL, path);

    if (ensure_client(url) != ESP_OK) {
        reset_client();
        return ESP_FAIL;
    }

    resp_buf_t r = { .buf = resp, .len = 0, .cap = resp_cap };
    if (resp && resp_cap) resp[0] = '\0';

    esp_http_client_set_method(s_client, HTTP_METHOD_POST);
    esp_http_client_set_user_data(s_client, &r);
    esp_http_client_set_post_field(s_client, body, (int)strlen(body));

    esp_err_t err = esp_http_client_perform(s_client);
    esp_http_client_set_user_data(s_client, NULL);

    if (err != ESP_OK) {
        ESP_LOGW(TAG, "POST %s falhou: %s", path, esp_err_to_name(err));
        reset_client(); // recria a conexão na próxima tentativa
        return err;
    }
    *status = esp_http_client_get_status_code(s_client);
    return ESP_OK;
}
