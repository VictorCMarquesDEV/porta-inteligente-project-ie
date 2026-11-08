/*
 * Único lugar que conhece as peças concretas.
 * Escolhe, pelo menuconfig, qual driver implementa cada interface da HAL.
 * O resto do firmware (mode_manager, net_client) só conhece a HAL.
 */
#include "drivers_registry.h"

#include "sdkconfig.h"
#include "hal_presence.h"
#include "hal_door.h"
#include "hal_alarm.h"

#if CONFIG_PORTA_PRESENCE_DRIVER_MOCK
#include "presence_mock.h"
#endif
#if CONFIG_PORTA_DOOR_DRIVER_MOCK
#include "door_mock.h"
#endif
#if CONFIG_PORTA_ALARM_DRIVER_MOCK
#include "alarm_mock.h"
#endif

esp_err_t drivers_register_all(void)
{
    esp_err_t err;

#if CONFIG_PORTA_PRESENCE_DRIVER_MOCK
    err = hal_presence_register(&presence_mock_driver);
#else
#error "Nenhum driver de presença selecionado no menuconfig"
#endif
    if (err != ESP_OK) return err;

#if CONFIG_PORTA_DOOR_DRIVER_MOCK
    err = hal_door_register(&door_mock_driver);
#else
#error "Nenhum driver de porta selecionado no menuconfig"
#endif
    if (err != ESP_OK) return err;

#if CONFIG_PORTA_ALARM_DRIVER_MOCK
    err = hal_alarm_register(&alarm_mock_driver);
#else
#error "Nenhum driver de alarme selecionado no menuconfig"
#endif
    return err;
}
