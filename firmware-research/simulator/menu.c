#include "board.c"
static unsigned selection;
static uint32_t scratch[512];
#define MENU_TICK tick
#define MENU_LIST_STORAGE ((struct menu_list *)scratch)
#define MENU_SELECTION selection
#define CHANNEL_TICK tick
/* Keep the native menu entries while disconnecting hardware callbacks. */
#define H9_NATIVE_BLE_KISS
#define H9_NATIVE_BLE_KISS_H
static unsigned unavailable(unsigned toggle){return 2;}
static void no_hardware(void){}
#define H9_USB_KISS_MENU_ENTRY unavailable
#define H9_BLE_PIN_ENTRY no_hardware
#define H9_BLE_MENU_ENTRY no_hardware
/* Send menu context alongside the existing, privacy-filtered voice rows.
 * Never read edit buffers, password fields or addresses from the browser. */
__attribute__((import_module("env"),import_name("position")))
extern void sim_position(const char *page,unsigned item,unsigned count,unsigned editing,unsigned channel);
#define H9_SIM_READER sim_position
#include "toolbox_menu.c"
#include "radio_channel_editor.c"

static uint8_t image[0x6100],names[200][32],bundle[0x1f000];
EXPORT(data) uint8_t *data(void){return image;}
EXPORT(labels) uint8_t *labels(void){return &names[0][0];}
EXPORT(chip) uint8_t *chip(void){return bundle;}
static int read_radio(unsigned off,void *dst,unsigned n){
    if(off+n>sizeof image)return RADIO_INVALID;
    memcpy(dst,image+off,n);return 0;
}
static int write_radio(unsigned off,const void *src,unsigned n){
    if(off+n>sizeof image)return RADIO_INVALID;
    memcpy(image+off,src,n);return 0;
}
static int read_label(unsigned off,void *dst,unsigned n){
    if(off>=200||n>32)return RADIO_INVALID;
    memcpy(dst,names[off],n);return 0;
}
static int write_label(unsigned off,const void *src,unsigned n){
    if(off>=200||n>32)return RADIO_INVALID;
    memcpy(names[off],src,n);return 0;
}
const struct radio_storage radio_stock_storage={read_radio,write_radio};
const struct radio_storage radio_long_name_storage={read_label,write_label};
static void read_bundle(void *dst,uint32_t offset,uint32_t n){
    if(offset+n<=sizeof bundle)memcpy(dst,bundle+offset,n);
}
static unsigned mode;
unsigned voice_options(void){return image[RADIO_ACCESS];}
void voice_apply(void){
    unsigned f=voice_options();
    mode=(f&(VOICE_ENABLE|VOICE_NO_MENU))==VOICE_ENABLE?(f&VOICE_TERSE?1:2):0;
}
int voice_shortcut(unsigned key){
    if(key!=19)return 0;
    mode=mode==0?2:mode==2?1:0;
    message("Voice",mode==2?"Full":mode?"Terse":"Off",0,2);return 1;
}
void voice_tick(unsigned key,uint32_t t){}
unsigned voice_delay(void){return 2;}
void voice_row(const char *label,const char *value,const char *notice){message(label,value,notice,mode);}
void voice_memory(unsigned channel,const char *name){
    message("Channel",name,0,voice_options()&VOICE_NO_CHANNEL?0:mode);
}
int radio_apply_pending(const struct h9_api *api){return 0;}
unsigned radio_live_mode(void){return image[RADIO_WORK_MODE];}
int radio_action(const struct h9_api *api,unsigned action,uint16_t accent){
    if(!action)return radio_channel_editor(&radio_stock_storage,accent);
    gfx_fill(0,0,160,128,0);
    ui_title(radio_actions[action].label);
    sim_position("Radio",0,0,0,0);
    message(radio_actions[action].label,action==1?"TD-H9 1.0.41, Toolbox 0.2.0":"Hardware unavailable", "Back to return",0);
    if(action==1){
        gfx_text(4,32,"TD-H9  V1.0.41",24,1,UI_TEXT,0);
        gfx_text(4,52,"TOOLBOX 0.2.0",24,1,UI_TEXT,0);
    }else gfx_text(4,40,"HARDWARE UNAVAILABLE",24,1,UI_TEXT,0);
    ui_footer("BACK TO RETURN");
    gfx_wait_release();gfx_wait_key();return 0;
}
static struct ts_settings saved;
static unsigned status(struct h9_runtime_status *out){out->settings=saved;return 1;}
int aprs_select_tx(struct ts_settings *s){return 0;}
const char *aprs_setting_value(enum aprs_setting setting,const struct ts_settings *s,char label[8]){
    return s&&s->mute?"ON":"OFF";
}
const char *aprs_setting_adjust(const struct h9_runtime_api *a,enum aprs_setting s,struct ts_settings *cfg,int dir){
    cfg->mute^=1;return 0;
}
int aprs_settings_save(const struct h9_api *api,const struct h9_runtime_api *a,const struct ts_settings *s,struct ts_settings *out){
    saved=*out=*s;return 1;
}
static const struct h9_runtime_api service={.abi=H9_RUNTIME_ABI,.read_status=status};
static const struct h9_runtime_prefix prefix={.api=&service};
static const struct h9_api loader={.version=6,.read=read_bundle,.resident=&prefix};
EXPORT(run) unsigned run(void){
    voice_apply();
    return toolbox_menu(&loader,bundle[10]);
}
