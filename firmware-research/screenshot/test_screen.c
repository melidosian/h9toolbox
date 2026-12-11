#include <assert.h>
#include <string.h>

#include "screen.h"

static void command(struct h9_screen *screen, uint8_t value)
{
    h9_screen_transfer(screen, 0, &value, 1);
}

static void window(struct h9_screen *screen, unsigned x, unsigned y,
                   unsigned last_x, unsigned last_y)
{
    uint8_t columns[] = {0, x, 0, last_x};
    uint8_t rows[] = {0, y, 0, last_y};
    command(screen, 0x2a);
    h9_screen_transfer(screen, 1, columns, 2);
    h9_screen_transfer(screen, 1, columns + 2, 2);
    command(screen, 0x2b);
    h9_screen_transfer(screen, 1, rows, sizeof rows);
    command(screen, 0x2c);
}

int main(void)
{
    struct h9_screen screen;
    uint8_t status[32];
    uint8_t row[2 * SCREEN_WIDTH] = {0};
    const uint8_t colors[] = {0xf8, 0x00, 0x07, 0xe0, 0x00, 0x1f, 0xff, 0xff};
    memset(&screen, 0xa5, sizeof screen);
    h9_screen_read(&screen, SCREEN_STATUS, status, sizeof status);
    assert(memcmp(status, "H9SS\x01\xa0\x80\x01", 8) == 0);
    assert(!screen.covered);

    window(&screen, 0, 0, SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1);
    for (unsigned y = 0; y < SCREEN_HEIGHT; ++y) {
        h9_screen_transfer(&screen, 1, row, sizeof row);
        assert(screen.covered == (y + 1) * SCREEN_WIDTH);
    }
    h9_screen_read(&screen, SCREEN_STATUS + 12, status, 2);
    assert(status[0] == 0 && status[1] == 0x50);
    screen.cursor = SCREEN_BYTES - 1;
    h9_screen_read(&screen, SCREEN_NEXT, status, 1);
    assert(status[0] == 0x11);
    h9_screen_read(&screen, SCREEN_STATUS + 14, status, 2);
    assert(status[0] == 0 && status[1] == 0x28);
    h9_screen_read(&screen, SCREEN_START, status, sizeof status);
    assert(screen.cursor == 0 && status[14] == 0 && status[15] == 0);

    window(&screen, 0, 5, 3, 5);
    h9_screen_transfer(&screen, 1, colors, 1);
    const uint32_t before = screen.generation;
    h9_screen_transfer(&screen, 1, colors + 1, sizeof colors - 1);
    assert(screen.generation == before + 1);
    screen.cursor = 5 * SCREEN_WIDTH / 2;
    h9_screen_read(&screen, SCREEN_NEXT, status, 2);
    assert(status[0] == 0xca && status[1] == 0x9f);
    window(&screen, 0, 5, 3, 5);
    h9_screen_transfer(&screen, 1, colors, sizeof colors);
    assert(screen.generation == before + 1);

    window(&screen, SCREEN_WIDTH, 0, SCREEN_WIDTH, 0);
    h9_screen_transfer(&screen, 1, colors, 2);
    assert(screen.generation == before + 1);
    command(&screen, 1);
    assert(screen.generation == before + 2 && screen.covered == 0);
    h9_screen_read(&screen, SCREEN_NEXT, status, sizeof status);
    for (unsigned i = 0; i < sizeof status; ++i) assert(!status[i]);
}
