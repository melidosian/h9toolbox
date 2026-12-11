#include "resource_image.h"
#include "update.h"

enum { DIRECTORY = 0xCC0000, BUNDLE = 0xCC1000, ROOM = 0x1F000, ENTRY_BYTES = 32 };
_Static_assert(APRS_IMAGE_SIZE > APRS_PART_BYTES * 2 &&
               APRS_IMAGE_SIZE <= APRS_PART_BYTES * APRS_PART_COUNT, "Unexpected modem image size");
_Static_assert(APRS_PART_BYTES % APRS_BLOCK_SIZE == 0, "Modem blocks must stay within one part");

static unsigned part_size(unsigned part)
{
    return part < APRS_PART_COUNT - 1 ? APRS_PART_BYTES : APRS_IMAGE_SIZE - APRS_PART_BYTES * 2;
}

static uint32_t u32(const uint8_t *bytes)
{
    return (uint32_t)bytes[0] | (uint32_t)bytes[1] << 8 |
           (uint32_t)bytes[2] << 16 | (uint32_t)bytes[3] << 24;
}

static int same(const uint8_t *bytes, const char *expected, unsigned size)
{
    for (unsigned i = 0; i < size; ++i)
        if (bytes[i] != (uint8_t)expected[i]) return 0;
    return 1;
}

static unsigned directory_crc(const uint8_t *bytes)
{
    unsigned crc = 0;
    for (unsigned i = 0; i < 92; ++i) {
        crc ^= (unsigned)bytes[i] << 8;
        for (unsigned bit = 0; bit < 8; ++bit)
            crc = ((crc << 1) ^ ((crc & 0x8000u) ? 0x1021u : 0)) & 0xffffu;
    }
    return crc;
}

int aprs_resource_open(struct aprs_resource_image *image)
{
    _Alignas(4) uint8_t head[96];
    h9_resource_read(head, DIRECTORY, sizeof(head));
    if (!same(head, "H9DATA01", 8) || u32(head + 8) != 1 || u32(head + 80) != 1 ||
        u32(head + 84) != BUNDLE || directory_crc(head) != (u32(head + 92) & 0xffffu)) return 0;
    uint32_t bytes = u32(head + 12);
    if (bytes > ROOM || bytes < 16 || u32(head + 88) != bytes) return 0;
    h9_resource_read(head, DIRECTORY + 0xfe0, 16);
    if (!same(head, "H9DATA-COMPLETE", 15)) return 0;
    h9_resource_read(head, BUNDLE, 16);
    if (!same(head, "H9MODS01", 8) || (u32(head + 8) & 0xffffu) != 1 || u32(head + 12) != bytes) return 0;
    unsigned entries = u32(head + 8) >> 16;
    unsigned table_end = 16 + entries * ENTRY_BYTES;
    if (entries < APRS_PART_COUNT || entries > 255 || table_end > bytes) return 0;

    for (unsigned part = 0; part < APRS_PART_COUNT; ++part) image->address[part] = 0;
    for (unsigned i = 1; i < entries; ++i) {
        h9_resource_read(head, BUNDLE + 16 + i * ENTRY_BYTES, ENTRY_BYTES);
        if (!same(head, ".MODEM ", 7) || head[8] || head[7] < 'A' || head[7] > 'C') continue;
        unsigned part = head[7] - 'A';
        unsigned offset = u32(head + 16), size = u32(head + 20);
        if (image->address[part] || offset < table_end || offset > bytes || (offset & 3u) ||
            size > bytes - offset || size != part_size(part) + 4) return 0;
        image->address[part] = BUNDLE + offset + 4;
    }
    for (unsigned part = 0; part < APRS_PART_COUNT; ++part)
        if (!image->address[part]) return 0;
    return 1;
}

void aprs_resource_read(const struct aprs_resource_image *image, unsigned offset,
                        uint8_t *output, unsigned length)
{
    unsigned part = 0;
    while (offset >= APRS_PART_BYTES) {
        offset -= APRS_PART_BYTES;
        ++part;
    }
    /* Modem transfers are 128-byte aligned and part boundaries are aligned
     * to 128 bytes. The caller bounds each request to the pinned image. */
    h9_resource_read(output, image->address[part] + offset, length);
}
