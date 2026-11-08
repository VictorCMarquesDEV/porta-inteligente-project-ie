idf_component_register(
    SRCS "mode_manager.c"
    INCLUDE_DIRS "include"
    REQUIRES hal event_queue nvs_flash esp_timer
)
