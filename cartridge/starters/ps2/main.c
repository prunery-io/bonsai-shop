#include <kernel.h>
#include <sifrpc.h>
#include <loadfile.h>
#include <libpad.h>
#include <gsKit.h>
#include <dmaKit.h>
#include <stdio.h>

// tuning (colors are r, g, b, alpha; ps2 alpha 0x80 is fully solid)
#define SPEED   3
#define SIZE    32
#define SKY     GS_SETREG_RGBAQ(0x20, 0x10, 0x3A, 0x80, 0x00)
#define PLAYER  GS_SETREG_RGBAQ(0xFF, 0xFF, 0x00, 0x80, 0x00)

static char pad_buf[256] __attribute__((aligned(64)));

static void pad_setup(void)
{
    SifInitRpc(0);
    SifLoadModule("rom0:SIO2MAN", 0, NULL);
    SifLoadModule("rom0:PADMAN", 0, NULL);
    padInit(0);
    padPortOpen(0, 0, pad_buf);
}

static u32 pad_held(void)
{
    struct padButtonStatus b;
    int st = padGetState(0, 0);
    if (st != PAD_STATE_STABLE && st != PAD_STATE_FINDCTP1)
        return 0;
    if (padRead(0, 0, &b) == 0)
        return 0;
    return 0xffff ^ b.btns;
}

int main(void)
{
    GSGLOBAL *gs = gsKit_init_global();
    gs->PrimAlphaEnable = GS_SETTING_OFF;
    dmaKit_init(D_CTRL_RELE_OFF, D_CTRL_MFD_OFF, D_CTRL_STS_UNSPEC, D_CTRL_STD_OFF, D_CTRL_RCYC_8, 1 << DMA_CHANNEL_GIF);
    dmaKit_chan_init(DMA_CHANNEL_GIF);
    gsKit_init_screen(gs);
    gsKit_mode_switch(gs, GS_ONESHOT);

    GSFONTM *font = gsKit_init_fontm();
    gsKit_fontm_upload(gs, font);
    pad_setup();

    int w = gs->Width, h = gs->Height;
    int x = (w - SIZE) / 2, y = (h - SIZE) / 2;
    char text[32];

    while (1) {
        u32 p = pad_held();
        if (p & PAD_LEFT)  x -= SPEED;
        if (p & PAD_RIGHT) x += SPEED;
        if (p & PAD_UP)    y -= SPEED;
        if (p & PAD_DOWN)  y += SPEED;
        if (p & PAD_START) { x = (w - SIZE) / 2; y = (h - SIZE) / 2; }
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x > w - SIZE) x = w - SIZE;
        if (y > h - SIZE) y = h - SIZE;

        gsKit_clear(gs, SKY);
        gsKit_prim_sprite(gs, x, y, x + SIZE, y + SIZE, 1, PLAYER);
        snprintf(text, sizeof text, "x %3d  y %3d", x, y);
        gs->PrimAlphaEnable = GS_SETTING_ON;  // the font is see-through around its letters
        gsKit_fontm_print_scaled(gs, font, 8, 8, 2, 0.6f, GS_SETREG_RGBAQ(0xFF, 0xFF, 0xFF, 0x80, 0x00), text);
        gs->PrimAlphaEnable = GS_SETTING_OFF;

        gsKit_queue_exec(gs);
        gsKit_sync_flip(gs);
    }
    return 0;
}
