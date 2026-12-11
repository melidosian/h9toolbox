#include "screen.h"

#define LCD_STATE ((struct h9_screen *)SCREEN_RAM)
#define GPIO_BANK ((const volatile uint32_t *(*)(unsigned))0x01E001BAu)

_Static_assert(SCREEN_RAM + sizeof(struct h9_screen) <= SCREEN_RAM_END, "Screen overlaps resident RAM");

void screen_spi(unsigned bus, const uint8_t *bytes, unsigned length)
{
    if (bus != 1 || !length) return;
    const volatile uint32_t *gpio = GPIO_BANK(18);
    if (gpio) h9_screen_transfer(LCD_STATE, *gpio & 4u, bytes, length);
}

unsigned screen_read(unsigned address, uint8_t *dest, unsigned length)
{
    h9_screen_read(LCD_STATE, address, dest, length);
    return 0;
}
