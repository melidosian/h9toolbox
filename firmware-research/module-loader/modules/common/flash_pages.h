#ifndef H9_FLASH_PAGES_H
#define H9_FLASH_PAGES_H
#include "h9mod.h"

/* One owner at a time. Place in a caller's scratch window, never in the
 * radio heap. Pointers expire at the next get or close. No writeback. */
enum { FP_BYTES = 256, FP_WAYS = 4, FP_RECORD = FP_BYTES + 4 };
struct fp_record { uint16_t index, crc; uint32_t words[FP_BYTES/4]; };
struct flash_pages {
    const struct h9_api *api;
    uint32_t base, reads, hits;
    uint16_t count, next, tag[FP_WAYS];
    struct fp_record cache[FP_WAYS];
};
int fp_mount(struct flash_pages *, const struct h9_api *, uint32_t directory,
             uint32_t start, uint32_t end);
const uint8_t *fp_get(struct flash_pages *, unsigned index);
void fp_close(struct flash_pages *);
#endif
