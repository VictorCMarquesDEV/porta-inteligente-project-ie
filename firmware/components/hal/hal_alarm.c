#include "hal_alarm.h"

static const hal_alarm_driver_t *s_drv;

esp_err_t hal_alarm_register(const hal_alarm_driver_t *drv)
{
    if (!drv || !drv->init || !drv->set) return ESP_ERR_INVALID_ARG;
    s_drv = drv;
    return ESP_OK;
}

esp_err_t hal_alarm_init(void)
{
    return s_drv ? s_drv->init() : ESP_ERR_INVALID_STATE;
}

esp_err_t hal_alarm_set(bool on)
{
    return s_drv ? s_drv->set(on) : ESP_ERR_INVALID_STATE;
}

const char *hal_alarm_name(void)
{
    return s_drv ? s_drv->name : "(nenhum)";
}
