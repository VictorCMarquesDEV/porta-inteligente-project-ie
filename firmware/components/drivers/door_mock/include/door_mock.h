#pragma once
#include "hal_door.h"

/** Driver simulado: botão BOOT (GPIO0) pressionado = porta aberta. */
extern const hal_door_driver_t door_mock_driver;
