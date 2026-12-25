#ifndef H9_SPEECH_H
#define H9_SPEECH_H
#include "flash_pages.h"

/* A single caller owns the workspace until speech_close. Sink callbacks
 * must consume/copy 64 samples synchronously, and drop audio on stop. */
struct speech_sink {
    int (*allowed)(void);
    int (*write)(const int16_t *);
    void (*stop)(void);
};
struct speech {
    struct flash_pages pages;
    const struct speech_sink *sink;
    uint32_t start, sent;
    uint16_t words, first, spans[16];
    uint8_t attenuation, detail, live, span, half, cursor, filled, spell, active;
    uint8_t compressed, begin, end;
    char text[160];
    int16_t pcm[2][64];
};
int speech_open(struct speech *, const struct h9_api *, const struct speech_sink *);
void speech_cancel(struct speech *);
void speech_close(struct speech *);
void speech_say(struct speech *, const char *label, const char *value, const char *result);
void speech_add(struct speech *, const char *);
void speech_channel(struct speech *, unsigned side, unsigned channel, const char *name, const char *mhz);
void speech_poll(struct speech *, uint32_t tick);
#endif
