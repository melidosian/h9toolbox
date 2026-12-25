/* Offline .41 bench target only. Borrow the module slot during the menu
 * or a requested home announcement while no resident tracker owns it. */
#include "radio_speech.h"
#include "radio_channels.h"
#include "radio_battery.h"
#include "channel_labels_native.h"
#include "../modules/aprs/aprs_resident_config.h"

struct voice_session {
    struct speech speech;
    const struct h9_runtime_api *runtime;
    unsigned held, mode, preferred;
    /* Keep these buffers off the nested channel editor stack. */
    struct radio_setting field;
    struct radio_edit edit;
    char buffer[RADIO_MAX_VALUE+1];
    uint32_t old_pa, old_dir;
};
_Static_assert(sizeof(struct voice_session) <= VOICE_LIMIT-VOICE_BASE, "voice overlaps shared state");

#ifndef VOICE_SESSION
#define VOICE_SESSION ((struct voice_session *)VOICE_BASE)
#define VBYTE(n) (*(volatile uint8_t *)(uintptr_t)(n))
#define VWORD(n) (*(volatile uint32_t *)(uintptr_t)(n))
#define TRACKER (*(const volatile uint32_t *)0x2B8B4u)
#define HOME_TICK (*(const volatile uint32_t *)0x1D8B0u)
#define VOLTAGE (*(const volatile uint16_t *)0x11B80u)
#define PORT_A ((volatile uint32_t *)0x1E5000u)
#define ADC(n) ((unsigned (*)(unsigned))0x01E4EC74u)(n)
#define GATE(on) ((void (*)(unsigned,unsigned))0x01E5234Cu)(1,on)
#define DAC_HANDLE ((void *)(0x11AD0 + 6636))
#define DAC_RATE() ((void (*)(void *,unsigned))0x01E434C8u)(DAC_HANDLE,11025)
#define DAC_START() ((void (*)(void *))0x01E43534u)(DAC_HANDLE)
#define DAC_WRITE(p) ((void (*)(const void *))0x01E43698u)(p)
#endif

/* The loader clears this block. It follows the bounded label service and
 * ends before the two channel display rows. No polling of flash for changes. */
struct access_state { uint32_t frequency; uint8_t valid, flags, side, channel; };
_Static_assert(sizeof(struct access_state) <= 16, "speech state overlaps display");
#ifndef ACCESS_STATE
#define ACCESS_STATE ((struct access_state *)0x29970u)
#endif
unsigned voice_options(void)
{
    struct access_state *a = ACCESS_STATE;
    if (!a->valid) {
        uint8_t bits = 0;
        if (!radio_stock_storage.read(RADIO_ACCESS, &bits, 1)) a->flags = bits;
        a->valid = 1;
    }
    return a->flags;
}
void voice_apply(void)
{
    struct voice_session *v = VOICE_SESSION;
    ACCESS_STATE->valid = 0;
    unsigned bits = voice_options();
    if (!v->runtime) return;
    v->mode = v->speech.detail = (bits & (VOICE_ENABLE|VOICE_NO_MENU)) == VOICE_ENABLE ?
        (bits & VOICE_TERSE ? 1 : 2) : 0;
    v->speech.attenuation = bits >> VOICE_GAIN_SHIFT;
}

static int quiet(void)
{
    return !VBYTE(0x11D28u) && !VBYTE(0x11AFEu) && !VBYTE(0x11AFBu) &&
           !VBYTE(0x11CC8u) && ADC(3)-63u > 120u;
}

static void stop(void)
{
    struct voice_session *v = VOICE_SESSION;
    if (!v->held) return;
    GATE(0);
    /* Restore only our amplifier bit. Leave it to stock during RF activity. */
    if (quiet()) {
        PORT_A[2] = (PORT_A[2] & ~8u) | v->old_dir;
        PORT_A[0] = (PORT_A[0] & ~8u) | v->old_pa;
    }
    v->runtime->receive(0);
    v->held = 0;
}

static int play(const int16_t *samples)
{
    struct voice_session *v = VOICE_SESSION;
    if (!v->held) {
        uint8_t vox;
        if (radio_stock_storage.read(3239, &vox, 1) || (vox & 7) ||
            !quiet() || !v->runtime->receive(1)) return 0;
        v->held = 1;
        if (!quiet()) { stop(); return 0; }
        /* Same amplifier as snd_init. Preserve unrelated GPIO pins. */
        v->old_pa = PORT_A[0] & 8u;
        v->old_dir = PORT_A[2] & 8u;
        PORT_A[0] |= 8u;
        PORT_A[2] &= ~8u;
        DAC_RATE();
        DAC_START();
        GATE(1);
    }
    if (!quiet()) { stop(); return 0; }
    DAC_WRITE(samples);
    return 1;
}

void voice_enter(const struct h9_api *api)
{
    static const struct speech_sink sink = {quiet,play,stop};
    struct voice_session *v = VOICE_SESSION;
    v->mode = v->held = 0;
    v->runtime = aprs_runtime(api);
    if (!v->runtime || !(api->resident->features & H9_RUNTIME_RECEIVE) ||
        !v->runtime->receive || !speech_open(&v->speech,api,&sink)) {
        v->runtime = 0;
        return;
    }
    /* Star remains a temporary override of the saved settings. */
    v->preferred = v->speech.detail;
    voice_apply();
}

void voice_leave(void)
{
    struct voice_session *v = VOICE_SESSION;
    if (v->runtime) speech_close(&v->speech);
    v->runtime = 0;
    v->mode = 0;
}

void voice_tick(unsigned key, uint32_t tick)
{
    struct voice_session *v = VOICE_SESSION;
    if (!v->runtime) return;
    if (key) speech_cancel(&v->speech);
    else speech_poll(&v->speech,tick);
}

void voice_row(const char *label, const char *value, const char *notice)
{
    struct voice_session *v = VOICE_SESSION;
    if (v->mode) speech_say(&v->speech,label,value,notice);
}

void voice_memory(unsigned channel, const char *name)
{
    struct voice_session *v = VOICE_SESSION;
    if (!v->mode || (voice_options() & VOICE_NO_CHANNEL)) return;
    const char *freq = 0;
    if (v->mode == 2 && !radio_channel_field(channel,0,&v->field) &&
        !radio_begin(&radio_stock_storage,&v->field,&v->edit) && radio_value(&v->edit))
        freq = radio_value_label(&v->edit,v->buffer);
    speech_channel(&v->speech,2,channel,name,freq);
}

unsigned voice_delay(void)
{
    struct voice_session *v = VOICE_SESSION;
    return v->runtime && v->speech.active ? 2 : 20;
}

static void status_report(struct voice_session *v, unsigned target)
{
    unsigned voltage = VOLTAGE;
    speech_add(&v->speech,"Battery");
    speech_add(&v->speech,voltage ?
        radio_number_label(radio_battery_percent(voltage),v->buffer) : "Read error");
    if (voltage) speech_add(&v->speech,"%");
    if (target && !radio_channel_field(target,5,&v->field) &&
        !radio_begin(&radio_stock_storage,&v->field,&v->edit)) {
        speech_add(&v->speech,"Power");
        speech_add(&v->speech,radio_value_label(&v->edit,v->buffer));
    }
    const struct radio_setting *dual = radio_setting_by_id("dualWatchEnabled");
    if (dual && !radio_begin(&radio_stock_storage,dual,&v->edit)) {
        speech_add(&v->speech,"Dual watch");
        speech_add(&v->speech,radio_value(&v->edit) ? "On" : "Off");
    }
}

int voice_shortcut(unsigned key)
{
    struct voice_session *v = VOICE_SESSION;
    if (!v->runtime) return 0;
    if (key == 19) {
        v->mode = !v->mode ? v->preferred : v->mode == v->preferred ? 3-v->preferred : 0;
        v->speech.detail = 2;
        speech_say(&v->speech,"Voice",v->mode == 2 ? "Full" : v->mode ? "Terse" : "Off",0);
        v->speech.detail = v->mode;
        return 1;
    }
    return 0;
}

/* PF1 and PF2 alternate press and release. Top has two presses, then
 * two releases. Filter gesture IDs even though stock selected action 10. */
#define PENDING VBYTE(0x29901u)
#define OWNER VBYTE(0x29902u)

void voice_home_stop(void)
{
    PENDING = 0;
    if (OWNER) {
        OWNER = 0;
        if (!TRACKER) voice_leave();
    }
}

static void announce_status(struct voice_session *v, int automatic)
{
    unsigned side = VBYTE(0x11B50u) >> 7;
    unsigned in_memory = VBYTE(0x11AE9u+side);
    unsigned channel = in_memory && VBYTE(0x12BB2u+side)==1 ? VBYTE(0x11AEFu+side) : 0;
    char freq[10];
    v->buffer[0] = 0;
    if (channel && channel <= 199 && (radio_label_get(channel,v->buffer) || !*v->buffer)) {
        v->buffer[0] = 0;
        if (!radio_channel_field(channel,12,&v->field) &&
            !radio_begin(&radio_stock_storage,&v->field,&v->edit))
            radio_value_label(&v->edit,v->buffer);
    }
    speech_channel(&v->speech,side,channel,v->buffer,radio_frequency_label(VWORD(0x11CA0u+8*side),freq));
    if (automatic) return;
    status_report(v,in_memory ? (channel <= 199 ? channel : 0) : 200+side);
    speech_add(&v->speech,"APRS");
    speech_add(&v->speech,VBYTE(0xC4A0u)==1 ? "On" : "Off");
}

void voice_home_tick(const struct h9_api *api)
{
    struct voice_session *v = VOICE_SESSION;
    unsigned event = PENDING;
    PENDING = 0;
    struct access_state *a = ACCESS_STATE;
    unsigned flags = voice_options();
    if ((flags & (VOICE_ENABLE|VOICE_NO_CHANNEL)) == VOICE_ENABLE) {
        unsigned side = VBYTE(0x11B50u) >> 7;
        unsigned ch = VBYTE(0x11AE9u+side) && VBYTE(0x12BB2u+side)==1 ? VBYTE(0x11AEFu+side) : 0;
        unsigned freq = VWORD(0x11CA0u+8*side);
        if (!event && a->frequency && freq &&
            (a->frequency!=freq || a->side!=side || a->channel!=ch)) event=256;
        a->frequency=freq; a->side=side; a->channel=ch;
    } else a->frequency=0;
    if (!OWNER && !event) return;
    unsigned head = VBYTE(0xC3B4u) ? VBYTE(0xC3B5u) : 0;
    if (TRACKER || VBYTE(0x11AB0u)>1 || VBYTE(0x11AC6u)!=3 || VBYTE(0x11AC2u) ||
        VBYTE(0x11AFDu) || VBYTE(0x11B23u) || VBYTE(0xC13Au) || VBYTE(0xC140u) ||
        VBYTE(0xC141u) || !quiet() ||
        (head && head!=45 && head!=47 && head!=49 && head!=51 && head!=54 && head!=55)) {
        voice_home_stop();
        return;
    }
    if (event) {
        voice_home_stop();
        if (event!=256 && event!=44 && event!=46 && event!=48 && event!=50 && event!=52 && event!=53) return;
        voice_enter(api);
        if (!v->runtime) return;
        OWNER = 1;
        v->mode = v->speech.detail = (flags & VOICE_TERSE) ? 1 : 2;
        announce_status(v,event==256);
    }
    /* A slower home loop may need several blocks. Keep the same lead cap
     * as menu playback and always yield to stock after four blocks. */
    uint32_t now = HOME_TICK;
    for (unsigned i=0; i<4 && v->speech.active; ++i) {
        unsigned sent = v->speech.sent;
        speech_poll(&v->speech,now);
        if (v->speech.sent == sent) break;
    }
    if (!v->speech.active) voice_home_stop();
}

/* The loader validates this whole far image before the first call.
 * ml_aprs_boot clears the bytes between the CRC flag and LABEL_STATE. */
void radio_label_display_tick(void);
void voice_display_tick(const struct h9_api *api)
{
    voice_home_tick(api);
    radio_label_display_tick();
}
