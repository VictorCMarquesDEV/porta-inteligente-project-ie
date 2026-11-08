#include "hal_door.h"

static const hal_door_driver_t *s_drv;

esp_err_t hal_door_register(const hal_door_driver_t *drv)
{
    if (!drv || !drv->init || !drv->start || !drv->get_state) return ESP_ERR_INVALID_ARG;
    s_drv = drv;
    return ESP_OK;
}

esp_err_t hal_door_init(void)
{
    return s_drv ? s_drv->init() : ESP_ERR_INVALID_STATE;
}

esp_err_t hal_door_start(hal_door_cb_t cb, void *ctx)
{
    return s_drv ? s_drv->start(cb, ctx) : ESP_ERR_INVALID_STATE;
}

hal_door_state_t hal_door_get_state(void)
{
    return s_drv ? s_drv->get_state() : HAL_DOOR_CLOSED;
}

const char *hal_door_name(void)
{
    return s_drv ? s_drv->name : "(nenhum)";
}
