#ifndef H9_APRS_RESOURCE_IMAGE_H
#define H9_APRS_RESOURCE_IMAGE_H

#include <stdint.h>

#define APRS_PART_BYTES 7168u
#define APRS_PART_COUNT 3u

struct aprs_resource_image {
    uint32_t address[APRS_PART_COUNT];
};

int aprs_resource_open(struct aprs_resource_image *image);
void aprs_resource_read(const struct aprs_resource_image *image, unsigned offset,
                        uint8_t *output, unsigned length);
int h9_resource_init(void);
void h9_resource_read(void *output, uint32_t address, unsigned length);

#endif
