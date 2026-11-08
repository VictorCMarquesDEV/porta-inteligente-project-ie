idf_component_register(
    SRCS "event_queue.c"
    INCLUDE_DIRS "include"
    REQUIRES esp_timer esp_hw_support
)
