#include "resource_image.h"

int h9_resource_init(void)
{
    typedef volatile uint32_t *(*pin_bank)(unsigned);
    typedef void (*spi_init)(unsigned);
    volatile uint32_t *gpio = ((pin_bank)(uintptr_t)0x01e001bau)(23);
    if ((uintptr_t)gpio != 0x001e5040u) return 0;

    /* Replay the stock NOR pin and SPI2 initialization before modem launch.
     * Raw reads do not need the later stock partition-ready flag. */
    volatile uint32_t *sync = (volatile uint32_t *)(uintptr_t)0x001e0200u;
    (void)*sync;
    gpio[3] |= 0x80u;
    (void)*sync;
    gpio[2] &= ~0x80u;
    (void)*sync;
    gpio[0] |= 0x80u;
    (void)*sync;
    ((spi_init)(uintptr_t)0x01e4c2dau)(2);
    return 1;
}

void h9_resource_read(void *output, uint32_t address, unsigned length)
{
    typedef void (*raw_read)(void *, uint32_t, unsigned);
    ((raw_read)(uintptr_t)0x01e4ff22u)(output, address, length);
}
