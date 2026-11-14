idf_component_register(
    SRCS "door_mc38.c"
    INCLUDE_DIRS "include"
    REQUIRES hal
    PRIV_REQUIRES esp_driver_gpio
)
