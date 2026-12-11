#include "screen.h"

enum { SWRESET = 0x01, CASET = 0x2A, RASET = 0x2B, RAMWR = 0x2C };
#define MAGIC 0x31534348u

static void reset(struct h9_screen *screen)
{
    screen->magic = MAGIC;
    screen->generation = 0;
    screen->covered = screen->cursor = 0;
    screen->x0 = screen->y0 = screen->x = screen->y = 0;
    screen->x1 = SCREEN_WIDTH - 1;
    screen->y1 = SCREEN_HEIGHT - 1;
    screen->command = screen->parameter = 0;
    for (unsigned i = 0; i < sizeof screen->pixels; ++i) screen->pixels[i] = 0;
}

static unsigned palette_index(unsigned high, unsigned low)
{
    unsigned red = high >> 3;
    unsigned green = ((high & 7u) << 2) | (low >> 6);
    unsigned blue = low & 31u;
    unsigned peak = red > green ? red : green;
    if (blue > peak) peak = blue;
    if (peak < 4) return 1;
    unsigned threshold = (peak + 1) / 2;
    unsigned hue = (red >= threshold ? 4 : 0) |
                   (green >= threshold ? 2 : 0) | (blue >= threshold ? 1 : 0);
    return hue + (peak >= 23 ? 8 : 1);
}

void h9_screen_transfer(struct h9_screen *screen, unsigned data, const uint8_t *bytes, unsigned length)
{
    if (screen->magic != MAGIC) reset(screen);
    if (!data) {
        for (unsigned i = 0; i < length; ++i) {
            if (bytes[i] == SWRESET) {
                uint32_t next = screen->generation + 1;
                reset(screen);
                screen->generation = next;
            }
            screen->command = bytes[i];
            screen->parameter = 0;
            if (bytes[i] == RAMWR) {
                screen->x = screen->x0;
                screen->y = screen->y0;
            }
        }
        return;
    }

    if (screen->command == CASET || screen->command == RASET) {
        while (length-- && screen->parameter < 4) {
            unsigned value = *bytes++;
            switch (screen->parameter++) {
            case 0: screen->start = value << 8; break;
            case 1: screen->start |= value; break;
            case 2: screen->high = value; break;
            case 3: {
                unsigned end = (screen->high << 8) | value;
                if (screen->command == CASET) {
                    screen->x0 = screen->start;
                    screen->x1 = end;
                } else {
                    screen->y0 = screen->start;
                    screen->y1 = end;
                }
                break;
            }
            }
        }
        return;
    }
    if (screen->command != RAMWR || screen->x0 > screen->x1 || screen->y0 > screen->y1) return;

    unsigned changed = 0;
    while (length--) {
        unsigned value = *bytes++;
        if (!screen->parameter) {
            screen->high = value;
            screen->parameter = 1;
            continue;
        }
        screen->parameter = 0;
        if (screen->x < SCREEN_WIDTH && screen->y < SCREEN_HEIGHT) {
            unsigned index = screen->y * SCREEN_WIDTH + screen->x;
            unsigned shift = (index & 1u) ? 0 : 4;
            uint8_t *pair = &screen->pixels[index >> 1];
            unsigned previous = (*pair >> shift) & 15u;
            unsigned color = palette_index(screen->high, value);
            if (previous != color) {
                if (!previous) ++screen->covered;
                *pair = (*pair & ~(15u << shift)) | (color << shift);
                changed = 1;
            }
        }
        if (screen->x == screen->x1) {
            screen->x = screen->x0;
            screen->y = screen->y == screen->y1 ? screen->y0 : screen->y + 1;
        } else {
            ++screen->x;
        }
    }
    screen->generation += changed;
}

static uint8_t status_byte(const struct h9_screen *screen, unsigned offset)
{
    switch (offset) {
    case 0: return 'H';
    case 1: return '9';
    case 2: case 3: return 'S';
    case 4: case 7: return 1;
    case 5: return SCREEN_WIDTH;
    case 6: return SCREEN_HEIGHT;
    case 8: case 9: case 10: case 11: return screen->generation >> ((offset - 8) * 8);
    case 12: return screen->covered;
    case 13: return screen->covered >> 8;
    case 14: return screen->cursor;
    case 15: return screen->cursor >> 8;
    default: return 0;
    }
}

void h9_screen_read(struct h9_screen *screen, unsigned address, uint8_t *dest, unsigned length)
{
    if (screen->magic != MAGIC) reset(screen);
    for (unsigned i = 0; i < length; ++i, ++address) {
        if (address >= SCREEN_START && address < SCREEN_NEXT) {
            if (address == SCREEN_START) screen->cursor = 0;
            dest[i] = status_byte(screen, address - SCREEN_START);
        } else if (address >= SCREEN_NEXT && address < SCREEN_STATUS) {
            dest[i] = 0;
            if (screen->covered == SCREEN_PIXELS && screen->cursor < SCREEN_BYTES)
                dest[i] = screen->pixels[screen->cursor];
            if (screen->cursor < UINT16_MAX) ++screen->cursor;
        } else if (address >= SCREEN_STATUS && address < SCREEN_STATUS + 32) {
            dest[i] = status_byte(screen, address - SCREEN_STATUS);
        } else {
            dest[i] = 0;
        }
    }
}
