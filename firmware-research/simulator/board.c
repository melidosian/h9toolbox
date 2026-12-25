/* WebAssembly board adapter. Only simulated keys, ticks, LCD and in-memory data. */
#include <stdint.h>
#include "h9mod.h"
#include "gfx.h"
#define EXPORT(name) __attribute__((export_name(#name)))
__attribute__((import_module("env"),import_name("wait_ticks"))) extern void wait_ticks(unsigned);
__attribute__((import_module("env"),import_name("read_key"))) extern unsigned read_key(void);
__attribute__((import_module("env"),import_name("message"))) extern void message(const char *,const char *,const char *,unsigned);
static unsigned tick,x,y,left,right;
static uint8_t lcd[160*128*2];
EXPORT(pixels) uint8_t *pixels(void){return lcd;}
void h9_lcd_window(unsigned x0,unsigned y0,unsigned x1,unsigned y1){
    x=left=x0; y=y0; right=x1;
}
void h9_lcd_write(const void *buf,unsigned size){
    const uint8_t *p=buf;
    for(unsigned i=0;i+1<size;i+=2){
        if(x<160 && y<128){
            unsigned a=(y*160+x)*2;
            lcd[a]=p[i];lcd[a+1]=p[i+1];
        }
        if(++x>right){x=left;y++;}
    }
}
void h9_delay(unsigned n){tick+=n;wait_ticks(n);}
unsigned h9_key(void){return read_key();}
void h9_led(unsigned on){}
void h9_usb_loader(void){message("USB unavailable in simulator",0,0,0);}
void h9_reset(void){}
void *memcpy(void *,const void *,unsigned);
static uint32_t suspend_data[8194];
EXPORT(stack) uint32_t *stack(void){return suspend_data;}
