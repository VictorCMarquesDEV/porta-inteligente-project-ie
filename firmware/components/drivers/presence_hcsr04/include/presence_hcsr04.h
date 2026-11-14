#pragma once
#include "hal_presence.h"

/**
 * Dois HC-SR04 na passagem: um do lado de FORA e outro do lado de DENTRO.
 *   fora → dentro = entrada · dentro → fora = saída
 */
extern const hal_presence_driver_t presence_hcsr04_driver;
