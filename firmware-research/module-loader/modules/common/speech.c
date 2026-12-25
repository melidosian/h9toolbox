#include "speech.h"

_Static_assert(sizeof(struct speech) <= 2048, "speech workspace grew");
enum { RATE = 11025, NO_MATCH = 0, FOUND = 1, FAULT = -1 };

void speech_cancel(struct speech *s)
{
    if (s->live) s->sink->stop();
    s->end = s->active = s->live = s->half = s->spell = s->cursor = s->filled = 0;
    s->sent = 0;
    s->span = 16;
    s->text[0] = 0;
}

void speech_close(struct speech *s)
{
    speech_cancel(s);
    fp_close(&s->pages);
    s->detail = 0;
}

int speech_open(struct speech *s, const struct h9_api *api, const struct speech_sink *sink)
{
    s->live = 0;
    speech_close(s);
    if (!sink || !sink->allowed || !sink->write || !sink->stop ||
        !fp_mount(&s->pages, api, 0xA1F000u, 0xA20000u, 0xCC0000u)) return 0;
    const uint8_t *h = fp_get(&s->pages, 0);
    if (!h) return 0;
    for (unsigned i = 0; i < 7; ++i) if (h[i] != "H9SAY00"[i]) goto fail;
    if (h[7]!='1' && h[7]!='2') goto fail;
    s->compressed = h[7]=='2';
    if ((h[8] | h[9]<<8) != RATE || h[15] || h[14] < 1 || h[14] > 2) goto fail;
    s->words = h[10] | h[11]<<8;
    s->first = h[12] | h[13]<<8;
    if (!s->words || s->words > 4096 || s->first != 1+(s->words+3)/4 + 797*s->compressed ||
        s->first >= s->pages.count) goto fail;
    s->sink = sink;
    s->attenuation = 0;
    s->detail = h[14];
    return 1;
fail:
    fp_close(&s->pages);
    return 0;
}

/* Word/phoneme sequences live in flash. The only retained pronunciation
 * is the current token. Never retain a pointer across cache replacement. */
static int find(struct speech *s, const char *key, unsigned len)
{
    unsigned lo = 0, hi = s->words;
    while (lo < hi) {
        unsigned mid = (lo+hi)/2;
        const uint8_t *p = fp_get(&s->pages, 1+mid/4);
        if (!p) return FAULT;
        p += (mid%4)*64;
        unsigned j = 0;
        while (j < len && key[j] == p[j]) ++j;
        int diff = (j == len ? 0 : key[j]) - p[j];
        if (diff < 0) hi = mid;
        else if (diff > 0) lo = mid+1;
        else {
            for (unsigned k = 0; k < 16; k += 2) {
                unsigned at = 32+k*2;
                unsigned page = p[at] | p[at+1]<<8;
                unsigned n = p[at+2] | p[at+3]<<8;
                if (!n && k) { s->spans[k+1] = 0; break; }
                if (!n || page < s->first || page+n > s->pages.count) return FAULT;
                s->spans[k] = page;
                s->spans[k+1] = n;
            }
            s->span = 0;
            return FOUND;
        }
    }
    return NO_MATCH;
}

static int letter(char c) { return c >= 'A' && c <= 'Z'; }

static unsigned le16(const uint8_t *p) { return p[0] | p[1]<<8; }

/* CMU letter-to-sound model. A decision tests one of the three letters
 * to either side. Stop at a word boundary, even in a multi-word message.
 * Each leaf points directly at recorded speech, including two-phone units. */
static int sound(struct speech *s)
{
    unsigned pos = s->cursor++;
    const uint8_t *p = fp_get(&s->pages,0);
    if (!p) return FAULT;
    unsigned id = le16(p+16+2*(s->text[pos]-'A'));
    for (unsigned depth=0; depth<128 && id<25504; ++depth) {
        p = fp_get(&s->pages,s->first-797+id/32);
        if (!p) return FAULT;
        p += (id%32)*8;
        if (!p[0]) {
            unsigned at = le16(p+2), n = le16(p+4);
            if (!n) return NO_MATCH; /* silent letter */
            if (at<s->first || at+n>s->pages.count) return FAULT;
            s->spans[0]=at; s->spans[1]=n; s->spans[3]=0; s->span=0;
            return FOUND;
        }
        int i = (int)pos+p[0]-4+(p[0]>3);
        char c = i<s->begin-1 || i>s->end ? '0' :
                 i==s->begin-1 || i==s->end ? '#' : s->text[i];
        id = le16(p+(c==p[1]?2:4));
    }
    return FAULT;
}

static int next(struct speech *s)
{
    if (s->span < 16 && s->spans[s->span+1]) return FOUND;
    for (;;) {
        if (s->cursor < s->end) {
            int status = sound(s);
            if (status!=NO_MATCH) return status;
            continue;
        }
        if (s->end) {
            /* The first two compressed pages are the word boundary. */
            s->end=0;
            s->spans[0]=s->first; s->spans[1]=2;
            s->spans[3]=0; s->span=0;
            return FOUND;
        }
        while (s->text[s->cursor]==' ') ++s->cursor;
        char *word = s->text + s->cursor;
        if (!*word) return NO_MATCH;
        unsigned n = 0, vowel = 0;
        if (!s->spell) while (letter(word[n])) {
            vowel |= (0x2104111u >> (word[n]-'A')) & 1;
            ++n;
        }
        if (n>1) {
            /* Radio identifiers adjoining digits retain their individual letters. */
            if (s->compressed && ((s->cursor && (unsigned)(word[-1]-'0')<10) ||
                                  (unsigned)(word[n]-'0')<10)) vowel = 0;
            else if (n<32) {
                int status = find(s,word,n);
                if (status!=NO_MATCH) { s->cursor += n; return status; }
            }
            if (s->compressed && vowel) {
                s->begin = s->cursor;
                s->end = s->cursor+n;
                continue;
            }
            s->spell = n;
        }
        if (s->spell) --s->spell;
        ++s->cursor;
        return find(s,word,1)==FOUND ? FOUND : FAULT;
    }
}

/* Own a bounded copy before the UI reuses its formatting buffers. Reject
 * overflow rather than announcing a truncated frequency or setting. */
void speech_add(struct speech *s, const char *part)
{
    if (!part || !*part || !s->active) return;
    unsigned i = s->filled;
    if (i) s->text[i++] = ' ';
    while (*part) {
        if (i >= sizeof s->text - 1) { speech_cancel(s); return; }
        unsigned char c = *part++;
        if (c >= 'a' && c <= 'z') c -= 'a'-'A';
        if (s->compressed && c=='.' && (unsigned)(*part-'0')>=10) c=' ';
        if (!(letter(c) || (c >= '0' && c <= '9') || c == '.' || c == '-' ||
              c == '+' || c == '/' || c == '@' || c == '&' || c == '%')) c = ' ';
        s->text[i++] = c;
    }
    s->text[i] = 0;
    s->filled = i;
}

void speech_say(struct speech *s, const char *label, const char *value, const char *result)
{
    speech_cancel(s);
    if (!s->detail || !s->pages.count) return;
    s->active = 1;
    speech_add(s, label);
    speech_add(s, value);
    speech_add(s, result);
}

void speech_channel(struct speech *s, unsigned side, unsigned channel, const char *name, const char *mhz)
{
    if (side > 2 || channel > 199) { speech_cancel(s); return; }
    if (s->detail == 1 && channel && name && *name) {
        speech_say(s, name, 0, 0);
        return;
    }
    if (side == 2) speech_say(s, "Channel", 0, 0);
    else speech_say(s, "Side", side ? "B" : "A", channel ? "Channel" : "Frequency");
    if (channel) {
        char num[4] = {0};
        unsigned i = 3;
        do { num[--i] = '0'+channel%10; channel /= 10; } while (channel);
        speech_add(s, num+i);
        speech_add(s, name);
    }
    speech_add(s, mhz);
}

/* One independently seekable 64-sample IMA block. Header and state are
 * local to this block. No heap, look-ahead buffer or work during TX. */
static void decode(int16_t *out, const uint8_t *p, unsigned shift)
{
    static const uint16_t step[] = {7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767};
    static const signed char adjust[] = {-1,-1,-1,-1,2,4,6,8};
    int pred = (int16_t)le16(p), index = p[2];
    out[0] = pred >> shift;
    for (unsigned i=0;i<63;++i) {
        unsigned code = (p[4+i/2] >> (4*(i&1))) & 15;
        if (index<0) index=0;
        if (index>88) index=88;
        int delta = step[index]*(2*(code&7)+1)>>3;
        index += adjust[code&7];
        pred += code&8 ? -delta : delta;
        if (pred>32767) pred=32767;
        if (pred< -32768) pred= -32768;
        out[i+1] = pred >> shift;
    }
}

void speech_poll(struct speech *s, uint32_t tick)
{
    if (!s->active) return;
    if (!s->sink->allowed()) { speech_cancel(s); return; }
    /* At most one chunk per pass. Limit lead to about 16 ms, and never
     * replay a backlog after a blocking screen update. Ticks wrap at 32 bits. */
    if (!s->live) s->start = tick;
    uint32_t due = (tick-s->start)*RATE/100;
    if (s->sent > due + 110) return;
    if (due > s->sent + 220) { s->start = tick; s->sent = due = 0; }
    int status = next(s);
    if (status != FOUND) {
        if (status == FAULT || due >= s->sent) speech_cancel(s);
        return;
    }
    uint16_t *unit = s->spans + s->span;
    const uint8_t *page = fp_get(&s->pages, unit[0]);
    if (!page || !s->sink->allowed()) { speech_cancel(s); return; }
    int16_t *out = s->pcm[(s->sent/64)&1];
    if (s->compressed) decode(out,page+36*s->half,s->attenuation&3);
    else {
        page += 128*s->half;
        for (unsigned i=0; i<64; ++i)
            out[i] = (int16_t)le16(page+2*i) >> (s->attenuation & 3);
    }
    if (!s->sink->write(out)) { speech_cancel(s); return; }
    s->live = 1;
    s->sent += 64;
    if (++s->half == (s->compressed?7:2)) {
        s->half = 0;
        ++unit[0];
        if (!--unit[1]) s->span += 2;
    }
}
