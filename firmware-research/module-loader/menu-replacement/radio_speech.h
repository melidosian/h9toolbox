#ifndef RADIO_SPEECH_H
#define RADIO_SPEECH_H
#include "speech.h"
enum { VOICE_BASE = 0x2A400, VOICE_LIMIT = 0x2B000 };
enum { VOICE_ENABLE = 1, VOICE_TERSE = 2, VOICE_NO_CHANNEL = 4,
       VOICE_NO_MENU = 8, VOICE_CONTRAST = 16, VOICE_GAIN_SHIFT = 5 };
unsigned voice_options(void);
void voice_apply(void);
void voice_home_tick(const struct h9_api *);
void voice_home_stop(void);
void voice_enter(const struct h9_api *);
void voice_leave(void);
unsigned voice_delay(void);
void voice_tick(unsigned key, uint32_t tick);
void voice_row(const char *, const char *, const char *);
int voice_shortcut(unsigned key);
void voice_memory(unsigned channel, const char *name);
#endif
