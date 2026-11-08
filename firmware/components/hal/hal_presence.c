#include "hal_presence.h"

static const hal_presence_driver_t *s_drv;

esp_err_t hal_presence_register(const hal_presence_driver_t *drv)
{
    if (!drv || !drv->init || !drv->start) return ESP_ERR_INVALID_ARG;
    s_drv = drv;
    return ESP_OK;
}

esp_err_t hal_presence_init(void)
{
    return s_drv ? s_drv->init() : ESP_ERR_INVALID_STATE;
}

esp_err_t hal_presence_start(hal_presence_cb_t cb, void *ctx)
{
    return s_drv ? s_drv->start(cb, ctx) : ESP_ERR_INVALID_STATE;
}

esp_err_t hal_presence_stop(void)
{
    if (!s_drv) return ESP_ERR_INVALID_STATE;
    return s_drv->stop ? s_drv->stop() : ESP_OK;
}

const char *hal_presence_name(void)
{
    return s_drv ? s_drv->name : "(nenhum)";
}
