/* Exercise production menu, cache, speech, DAC adapter and TX exclusion.
 * The host supplies NOR bytes, synthetic keys and a synchronous PCM sink. */
#define main stock_menu_checks
#include "../modules/menu/test_toolbox_menu.c"
#undef main
#include <stdlib.h>
static struct voice_session session;
static unsigned acquired, gate, chunks, ptt, denied, invalid_read, stops;
static FILE *capture;
static uint8_t chip[1u<<24], memory[0x30000];
static uint32_t rx[2] = {14547000, 43452500};
static unsigned hold(unsigned on)
{
    if (on && denied) return 0;
    assert(on != acquired);
    acquired = on;
    return on;
}
static void write_pcm(const int16_t *pcm)
{
    assert(gate && acquired && !ptt && !denied && !radio_image[3239]);
    ++chunks;
    if (capture) assert(fwrite(pcm,2,64,capture) == 64);
}
static void speaker(unsigned on)
{
    assert(acquired && gate != on);
    gate = on;
    if (!on) ++stops;
}
static uint32_t port[3] = {1,0,8};
#define PORT_A port
#define VOLTAGE 760
static unsigned tracker;
#define TRACKER tracker
#define HOME_TICK tick
#define VOICE_SESSION (&session)
#define ACCESS_STATE (&access_state)
static struct access_state access_state;
#define ADC(n) (ptt ? 100u : 999u)
#define VBYTE(n) memory[n]
#define VWORD(n) rx[((n)-0x11CA0u)/8]
#define GATE(on) speaker(on)
#define DAC_RATE() assert(acquired)
#define DAC_START() assert(acquired)
#define DAC_WRITE(p) write_pcm(p)
#include "../menu-replacement/radio_speech.c"

int radio_label_get(unsigned channel, char label[33])
{
    if (channel == 12) { strcpy(label,"Cross Mountain"); return 0; }
    *label = 0;
    return 1;
}
static void nor(void *dst,uint32_t addr,uint32_t n)
{
    assert(!(addr&3) && !((uintptr_t)dst&3) && n >= 16 && !(n&3));
    assert(addr >= 0xa1f000 && addr+n <= 0xcc0000);
    if (!invalid_read) memcpy(dst,chip+addr,n);
}
static const struct h9_runtime_api driver = { .abi = H9_RUNTIME_ABI, .receive = hold };
static const struct h9_runtime_prefix resident = { .api = &driver, .features = H9_RUNTIME_RECEIVE };
static const struct h9_api device = { .version=6, .read=nor, .resident=&resident };
static void drain(void)
{
    unsigned before = chunks;
    for (unsigned t=0; t<50000 && session.speech.active; ++t)
        voice_tick(0,UINT32_MAX - 8 + t/5);
    assert(!session.speech.active && !gate && !acquired && chunks>before);
}
static void open_voice(void)
{
    voice_enter(&device);
    assert(session.runtime && !session.mode);
    assert(voice_shortcut(19) && session.mode==2);
    voice_tick(19,0);
}

int main(int argc,char **argv)
{
    assert(argc==3 || argc==4);
    FILE *f=fopen(argv[1],"rb");
    assert(f && fread(chip,1,sizeof chip,f)==sizeof chip);
    fclose(f);
    struct speech *s=&session.speech;
    printf("Host session %zu bytes, including %zu bytes for the pager\n",sizeof session,sizeof s->pages);
    open_voice();
    capture=fopen(argv[2],"wb");
    assert(capture);
    if (argc==4) {
        speech_say(s,argv[3],0,0);
        drain();
        voice_leave();
        fclose(capture);
        return 0;
    }
    memory[0x11AE9]=memory[0x12BB2]=1;
    memory[0x11AEF]=12;
    assert(!voice_shortcut(20));
    voice_leave();
    const char *buttons[]={"topShort","pf1Short","pf2Short","topLong","pf1Long","pf2Long"};
    for (unsigned i=0;i<6;++i) {
        const struct radio_setting *setting=radio_setting_by_id(buttons[i]);
        assert(setting && setting->offset==3216+i);
        struct radio_edit choice;
        assert(!radio_begin(&radio_stock_storage,setting,&choice));
        for (unsigned j=1;j<setting->choice_count;++j) assert(!radio_adjust(&choice,1));
        char label[RADIO_MAX_VALUE+1];
        assert(radio_value(&choice)==10 && !strcmp(radio_value_label(&choice,label),"Speak status"));
        assert(!radio_save(&radio_stock_storage,&choice));
        for (unsigned j=0;j<6;++j) assert(radio_image[3216+j]==(j<=i ? 10 : 0));
    }
    memory[0x11AC6]=3;
    radio_image[3235]=4;
    memory[0xc4a0]=1;
    PENDING=52; voice_home_tick(&device);
    assert(OWNER && gate && acquired);
    assert(!strcmp(s->text,"SIDE A CHANNEL 12 CROSS MOUNTAIN 145.470 BATTERY 50 % POWER LOW DUAL WATCH ON APRS ON"));
    for (tick=1;tick<10000 && OWNER;++tick) voice_home_tick(&device);
    assert(!OWNER && !acquired && !gate);
    open_voice();
    voice_row("Squelch","3","Saved");
    drain();
    fclose(capture);
    capture=0;
    printf("Preview %u samples, %u page reads, %u cache hits\n",chunks*64,s->pages.reads,s->pages.hits);
    assert(s->pages.hits>0 && s->pages.reads>32);
    assert(port[0]==1 && port[2]==8);
    voice_leave();
    for (unsigned id=1;id<=55;++id) {
        PENDING=id;
        voice_home_tick(&device);
        int accepted = id==44 || id==46 || id==48 || id==50 || id==52 || id==53;
        assert(OWNER==accepted && gate==accepted && acquired==accepted);
        memory[0xc3b4]=1; memory[0xc3b5]=id==53 ? 55 : 45;
        voice_home_tick(&device);
        assert(OWNER==accepted);
        memory[0xc3b5]=H9_KEY_DOWN;
        voice_home_tick(&device);
        memory[0xc3b4]=0;
        assert(!OWNER && !acquired && !gate);
    }
    memset(&session,0x65,sizeof session);
    tracker=1; PENDING=53; voice_home_tick(&device); tracker=0;
    for (unsigned i=0;i<sizeof session;++i) assert(((unsigned char *)&session)[i]==0x65);
    memory[0x11AC2]=1; PENDING=52; voice_home_tick(&device); memory[0x11AC2]=0;
    assert(!OWNER && !acquired && !gate);
    memory[0x11B50]=128;
    PENDING=53; voice_home_tick(&device);
    assert(!strncmp(s->text,"SIDE B FREQUENCY 434.525 ",25));
    memory[0x11AFE]=1; voice_home_tick(&device); memory[0x11AFE]=0;
    assert(!OWNER && !acquired && !gate);
    memory[0x11B50]=0;
    /* Home announcements are edge-triggered, with no battery or status tail. */
    radio_image[RADIO_ACCESS]=VOICE_ENABLE|(2<<VOICE_GAIN_SHIFT);
    access_state.valid=0;
    voice_home_tick(&device); assert(!OWNER);
    memory[0x11B50]=128; voice_home_tick(&device);
    assert(OWNER && session.speech.attenuation==2 && !strcmp(s->text,"SIDE B FREQUENCY 434.525"));
    voice_home_stop();
    radio_image[RADIO_ACCESS]=VOICE_ENABLE|VOICE_NO_MENU|VOICE_TERSE;
    access_state.valid=0;
    memory[0x11B50]=0; voice_home_tick(&device);
    assert(OWNER && !strcmp(s->text,"CROSS MOUNTAIN"));
    voice_home_stop(); voice_enter(&device);
    assert(!session.mode); voice_leave();
    radio_image[RADIO_ACCESS]=VOICE_ENABLE|VOICE_NO_CHANNEL;
    access_state.valid=0;
    memory[0x11B50]=128; voice_home_tick(&device); assert(!OWNER);
    voice_enter(&device); assert(session.mode==2);
    voice_memory(12,"Cross Mountain");assert(!s->active);
    voice_leave();
    memory[0x11B50]=radio_image[RADIO_ACCESS]=access_state.valid=0;
    open_voice();
    assert(voice_shortcut(19) && session.mode==1);
    voice_memory(12,"Cross Mountain");
    assert(!strcmp(s->text,"CROSS MOUNTAIN"));
    assert(voice_shortcut(19) && !session.mode);
    drain();
    unsigned before = chunks;
    voice_row("Radio","Off",0);
    voice_tick(0,1);
    assert(!s->active && chunks==before);
    assert(voice_shortcut(19));
    voice_tick(0,1);
    assert(gate && acquired);
    voice_tick(H9_KEY_DOWN,1);
    assert(!gate && !acquired && !s->active);
    for (unsigned i=0;i<500;i++) {
        voice_row("Display","Large",0);
        voice_tick(0,i);
        assert(gate && acquired);
        ptt=1; voice_tick(0,i); ptt=0;
        assert(!s->active && !gate && !acquired);
    }
    before=chunks;
    for (unsigned i=0;i<5;++i) {
        ptt=i==0; denied=i==1; radio_image[3239]=i==2;
        memory[0x11D28]=i==3; memory[0x11AFE]=i==4;
        voice_row("Channel","9",0); voice_tick(0,0);
        assert(!gate && !acquired && chunks==before);
    }
    memory[0x11AFE]=0;
    voice_row("IGNORED","ITEM",0);
    voice_row("MTN","ZX9",0);
    drain();
    char huge[200];
    memset(huge,'a',sizeof huge); huge[199]=0;
    voice_row(huge,0,0);
    assert(!s->active);
    voice_memory(199,"Test");
    drain();
    voice_row("Power","High",0);
    voice_tick(0,4);
    assert(gate);
    voice_leave();
    assert(!gate && !acquired && !s->pages.count);
    /* Production list and key handler with live speech and interrupts. */
    open_voice();
    before=chunks;
    menu_selection=0;
    const struct press steps[]={{16,H9_KEY_DOWN},{72,H9_KEY_UP},{140,H9_KEY_BACK},{0,0}};
    assert(!run_menu(steps));
    assert(chunks>before && !gate && !acquired);
    voice_leave();
    for (unsigned i=0;i<3;i++) {
        unsigned off=i==0 ? 0xa1f000+4064 : i==1 ? 0xa1f000+12 : 0xa20000+4;
        chip[off]^=1; voice_enter(&device); assert(!session.runtime); chip[off]^=1;
    }
    invalid_read=1; voice_enter(&device); assert(!session.runtime); invalid_read=0;
    open_voice();
    assert(!fp_get(&s->pages,s->pages.count));
    assert(!fp_get(&s->pages,UINT32_MAX));
    unsigned last=s->pages.count-1;
    chip[0xa20000+last*260+5]^=1;
    assert(!fp_get(&s->pages,last) && !s->pages.count);
    voice_leave();
    puts("Menu, channel, VFO, cache, spelling, interruption, PTT, VOX, RX and corruption checks passed.");
    return 0;
}
