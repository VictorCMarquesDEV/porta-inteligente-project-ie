idf_component_register(
    SRCS "app_main.c" "drivers_registry.c"
    INCLUDE_DIRS "."
    REQUIRES hal mode_manager event_queue net_client nvs_flash
             presence_mock door_mock alarm_mock
)
