idf_component_register(
    SRCS "presence_hcsr04.c"
    INCLUDE_DIRS "include"
    REQUIRES hal
    PRIV_REQUIRES esp_driver_gpio esp_timer esp_rom
)
