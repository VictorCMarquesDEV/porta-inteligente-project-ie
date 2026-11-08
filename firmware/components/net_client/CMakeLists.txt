idf_component_register(
    SRCS "net_client.c" "wifi.c" "http_api.c"
    INCLUDE_DIRS "include"
    PRIV_INCLUDE_DIRS "."
    REQUIRES mode_manager event_queue
    PRIV_REQUIRES esp_wifi esp_netif esp_event esp_http_client esp-tls mbedtls json esp_timer lwip
)
