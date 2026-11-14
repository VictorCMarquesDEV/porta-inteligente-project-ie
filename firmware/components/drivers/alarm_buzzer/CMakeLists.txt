idf_component_register(
    SRCS "alarm_buzzer.c"
    INCLUDE_DIRS "include"
    REQUIRES hal
    PRIV_REQUIRES esp_driver_gpio
)
