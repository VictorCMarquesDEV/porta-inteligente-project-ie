#pragma once

#include "esp_err.h"

/** Registra na HAL os drivers escolhidos no menuconfig. */
esp_err_t drivers_register_all(void);
