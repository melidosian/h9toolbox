#include "resource_image.h"
#include "update.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

enum { BASE = 0xcc0000, BUNDLE = 0x1000, CHIP_BYTES = 0x20000 };
static uint8_t nor[CHIP_BYTES];
static uint8_t modem[APRS_IMAGE_SIZE];
static unsigned sent, exits;

void h9_resource_read(void *output, uint32_t address, unsigned length)
{
    assert(address >= BASE && length <= CHIP_BYTES && address - BASE <= CHIP_BYTES - length);
    memcpy(output, nor + (address - BASE), length);
}

static int verify_write(uint8_t command, unsigned length, const uint8_t *payload)
{
    if (command == APRS_EXIT) {
        assert(sent == sizeof(modem) && length == 0 && payload == NULL);
        ++exits;
    } else {
        unsigned bytes = sizeof(modem) - sent;
        if (bytes > APRS_BLOCK_SIZE) bytes = APRS_BLOCK_SIZE;
        assert(command == APRS_WRITE && bytes && length == bytes + 4);
        assert(payload[0] == 0 && payload[1] == 0 && payload[2] == sent >> 8 && payload[3] == (uint8_t)sent);
        assert(!memcmp(payload + 4, modem + sent, bytes));
        sent += bytes;
    }
    return 1;
}

static void load(const char *path, uint8_t *buffer, unsigned size)
{
    FILE *input = fopen(path, "rb");
    assert(input && fread(buffer, 1, size, input) == size && fgetc(input) == EOF);
    assert(fclose(input) == 0);
}

int main(int argc, char **argv)
{
    assert(argc == 3);
    load(argv[1], nor, sizeof(nor));
    load(argv[2], modem, sizeof(modem));
    struct aprs_resource_image view;
    const uint8_t *image = (const uint8_t *)&view;
    const uint32_t crc = aprs_crc32(modem, sizeof(modem));
    assert(aprs_resource_open(&view));
    assert(aprs_image_crc32(image) == crc);
    assert(aprs_program(image, crc, verify_write) == APRS_OK && sent == sizeof(modem) && exits == 1);

    sent = exits = 0;
    nor[view.address[1] - BASE + 7] ^= 1;
    assert(aprs_program(image, crc, verify_write) == APRS_BAD_IMAGE && sent == 0 && exits == 0);

    nor[0xfe0] ^= 1;
    assert(!aprs_resource_open(&view));
    nor[0xfe0] ^= 1;
    nor[92] ^= 1;
    assert(!aprs_resource_open(&view));
    nor[92] ^= 1;
    /* The fixture orders C, A, B after the menu. Reject a duplicate C or
     * a fragment whose offset points outside the app bundle. */
    assert(nor[BUNDLE + 16 + 2 * 32 + 7] == 'A');
    nor[BUNDLE + 16 + 2 * 32 + 7] = 'C';
    assert(!aprs_resource_open(&view));
    nor[BUNDLE + 16 + 2 * 32 + 7] = 'A';
    nor[BUNDLE + 16 + 2 * 32 + 19] = 0xff;
    assert(!aprs_resource_open(&view));
    puts("APRS resource update verified all modem bytes and rejected invalid uploads");
}
