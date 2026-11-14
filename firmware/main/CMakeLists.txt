idf_component_register(
    SRCS "app_main.c" "drivers_registry.c"
    INCLUDE_DIRS "."
    REQUIRES hal mode_manager event_queue net_client nvs_flash
             # peças reais
             presence_hcsr04 door_mc38 alarm_buzzer
             # simulados (testes sem hardware)
             presence_mock door_mock alarm_mock
)
