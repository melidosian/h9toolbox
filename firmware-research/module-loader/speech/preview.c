/* Browser-only WASM bridge. Feed the same directory and speaker engine used
 * by the radio. There is no device, network, or native TTS API here. */
#include "speech.h"
static struct speech session;
static uint8_t storage[0xcc0000-0xa1f000];
static char request[160];
static int16_t buffer[64];
static uint32_t clock_ms, did_write;

static void read_flash(void *dst, uint32_t addr, uint32_t n)
{
    uint32_t off = addr - 0xa1f000;
    if (off > sizeof storage || n > sizeof storage - off) return;
    for (unsigned i=0; i<n; ++i) ((uint8_t *)dst)[i] = storage[off+i];
}
static int allowed(void) { return 1; }
static int samples(const int16_t *p)
{
    for (unsigned i=0; i<64; ++i) buffer[i] = p[i];
    did_write = 1;
    return 1;
}
static void stop(void) {}
uint8_t *image(void) { return storage; }
char *input(void) { return request; }
int mount(void)
{
    static const struct h9_api api = {.read=read_flash};
    static const struct speech_sink sink = {allowed,samples,stop};
    return speech_open(&session,&api,&sink);
}
void begin(void)
{
    clock_ms = 0;
    request[sizeof request-1] = 0;
    speech_say(&session,request,0,0);
}
int16_t *chunk(void)
{
    did_write = 0;
    while (session.active && !did_write) {
        speech_poll(&session,clock_ms/10);
        clock_ms += 2;
    }
    return did_write ? buffer : 0;
}
