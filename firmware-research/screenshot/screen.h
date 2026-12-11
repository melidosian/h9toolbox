#ifndef H9_SCREEN_H
#define H9_SCREEN_H

#include <stdint.h>

enum {
    SCREEN_WIDTH = 160, SCREEN_HEIGHT = 128,
    SCREEN_PIXELS = SCREEN_WIDTH * SCREEN_HEIGHT,
    SCREEN_BYTES = SCREEN_PIXELS / 2,
    SCREEN_START = 0x3F60, SCREEN_NEXT = 0x3F80, SCREEN_STATUS = 0x3FA0,
    SCREEN_RAM = 0x27000, SCREEN_RAM_END = 0x29880,
};

struct h9_screen {
    uint32_t magic, generation;
    uint16_t covered, cursor, x0, y0, x1, y1, x, y, start;
    uint8_t command, parameter, high;
    /* Nibble zero means the pixel has not been drawn. */
    uint8_t pixels[SCREEN_BYTES];
};

void h9_screen_transfer(struct h9_screen *, unsigned data, const uint8_t *, unsigned length);
void h9_screen_read(struct h9_screen *, unsigned address, uint8_t *, unsigned length);

#endif
