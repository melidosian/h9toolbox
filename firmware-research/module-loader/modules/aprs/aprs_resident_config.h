#ifndef H9_APRS_RESIDENT_CONFIG_H
#define H9_APRS_RESIDENT_CONFIG_H

#include "h9mod.h"
#include "../../resident-service/runtime.h"


static inline int aprs_live_tx(struct ts_settings *s)
{
    unsigned selector = *(const volatile uint8_t *)0xC533u;
    if (selector > 4) return 0;
    unsigned side = selector == 4 ? (*(const volatile uint8_t *)0x11B50u >> 7) : selector & 1u;
    uint32_t frequency = *(const volatile uint32_t *)(uintptr_t)(0x11CA4u + side * 8u);
    if (!frequency) return 0;
    s->tx_setting = (uint8_t)selector;
    s->tx_side = (uint8_t)side;
    s->tx_frequency = frequency;
    return 1;
}

int aprs_select_tx(struct ts_settings *);
enum aprs_setting { APRS_SCHEDULE, APRS_MODE, APRS_INTERVAL, APRS_SYMBOL, APRS_MUTE, APRS_SETTING_COUNT };

static inline const struct h9_runtime_api *aprs_runtime(const struct h9_api *loader)
{
    const struct h9_runtime_api *api = loader->version >= 4 && loader->resident ? loader->resident->api : 0;
    return api && api->abi == H9_RUNTIME_ABI ? api : 0;
}

const char *aprs_setting_value(enum aprs_setting setting, const struct ts_settings *config, char minutes[8]);
const char *aprs_setting_adjust(const struct h9_runtime_api *api, enum aprs_setting setting,
                               struct ts_settings *config, int direction);
int aprs_settings_save(const struct h9_api *loader, const struct h9_runtime_api *api,
                       const struct ts_settings *config, struct ts_settings *saved);

#endif
