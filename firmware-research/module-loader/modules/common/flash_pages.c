#include "flash_pages.h"
_Static_assert(sizeof(struct fp_record) == FP_RECORD, "page ABI");

static unsigned crc16(const uint8_t *data, unsigned length)
{
    uint16_t crc = 0;
    while (length--) {
        crc ^= (uint16_t)*data++ << 8;
        for (unsigned i = 0; i < 8; ++i)
            crc = (crc << 1) ^ (crc & 32768 ? 0x1021 : 0);
    }
    return crc;
}

void fp_close(struct flash_pages *p)
{
    p->count = 0;
    p->api = 0;
}

int fp_mount(struct flash_pages *p, const struct h9_api *api,
             uint32_t directory, uint32_t start, uint32_t end)
{
    /* Single contiguous, committed H9DATA01 allocation. The reader never
     * follows an address outside the caller's assigned chip window. */
    fp_close(p);
    if (!api || !api->read || directory > 0xfff000u || (directory & 4095) ||
        start < directory + 4096 || (start & 4095) || start >= end || end > 0x1000000u)
        return 0;
    uint32_t d[24] = {0};
    uint32_t complete[4] = {0};
    api->read(d, directory, sizeof d);
    api->read(complete, directory + 4064, 16);
    const uint8_t *b = (const uint8_t *)d;
    for (unsigned i = 0; i < 15; ++i)
        if (((const uint8_t *)complete)[i] != "H9DATA-COMPLETE"[i]) return 0;
    if (d[0] != 0x41443948u || d[1] != 0x31304154u || d[2] != 1 ||
        !d[3] || d[3] > end-start || d[3] % FP_RECORD ||
        d[20] != 1 || d[21] != start || d[22] != d[3] ||
        crc16(b,92) != (unsigned)(b[92] | b[93] << 8)) return 0;
    p->api = api;
    p->base = start;
    p->count = d[3] / FP_RECORD;
    p->reads = p->hits = p->next = 0;
    for (unsigned i = 0; i < FP_WAYS; ++i) p->tag[i] = 0xffff;
    return 1;
}

const uint8_t *fp_get(struct flash_pages *p, unsigned index)
{
    if (index >= p->count) return 0;
    for (unsigned i = 0; i < FP_WAYS; ++i)
        if (p->tag[i] == index) {
            ++p->hits;
            return (const uint8_t *)p->cache[i].words;
        }
    unsigned way = p->next++ % FP_WAYS;
    struct fp_record *r = &p->cache[way];
    p->tag[way] = r->index = 0xffff;
    ++p->reads;
    p->api->read(r, p->base + index * FP_RECORD, FP_RECORD);
    const uint8_t *data = (const uint8_t *)r->words;
    if (r->index != index || r->crc != crc16(data, FP_BYTES)) {
        fp_close(p);
        return 0;
    }
    p->tag[way] = index;
    return data;
}
