/*
 * Porta Inteligente — ponto de entrada.
 *
 * Fluxo:
 *   peças (drivers) → HAL → mode_manager (máquina de estados) → event_queue
 *   net_client: envia eventos (HTTPS) e faz heartbeat; a resposta do heartbeat
 *   traz o modo desejado e comandos, que voltam para o mode_manager.
 */
#include "esp_log.h"
#include "nvs_flash.h"

#include "drivers_registry.h"
#include "event_queue.h"
#include "mode_manager.h"
#include "net_client.h"

static const char *TAG = "app";

void app_main(void)
{
    // NVS: guarda o último modo (sobrevive a reboot / queda de energia)
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    ESP_ERROR_CHECK(event_queue_init());
    ESP_ERROR_CHECK(drivers_register_all());

    // A lógica local (contagem + alarme) funciona mesmo sem rede.
    ESP_ERROR_CHECK(mode_manager_start());

    // Rede: Wi-Fi, SNTP e sincronização com o servidor.
    ESP_ERROR_CHECK(net_client_start());

    ESP_LOGI(TAG, "Porta Inteligente iniciada (fw %s)", CONFIG_PORTA_FW_VERSION);
}
