#include <kernel.h>
#include <gsKit.h>
#include <dmaKit.h>

// known textures for grab verification (ps2 alpha 0x80 is solid); check.py rebuilds them
// A: 64x64 CT32, pixel (x*4, y*4, (x^y)*4, 0x80 or 0x40 where (x+y)&8)
// B: 32x32 CT16, pixel r=x g=y b=(x^y)&31 (5 bit), alpha bit (x+y)&1
// C: 64x64 T8 + CT32 clut, index (x + 7*y) & 255, clut[j] = (j, 255-j, j*37, 0x80) as stored
// D: 32x32 T4 + CT32 clut, index (x ^ y) & 15, clut[j] = (j*16, 0x80, 255-j*16, 0x80) as stored
// E: 32x32 T8 + CT16 clut, index (x*3 + y) & 255, clut[j] = r=j&31 g=(j>>3)&31 b=31-(j&31), alpha bit set
static u32 texA[64 * 64] __attribute__((aligned(128)));
static u16 texB[32 * 32] __attribute__((aligned(128)));
static u8 texC[64 * 64] __attribute__((aligned(128)));
static u32 clutC[256] __attribute__((aligned(128)));
static u8 texD[32 * 32 / 2] __attribute__((aligned(128)));
static u32 clutD[16] __attribute__((aligned(128)));
static u8 texE[32 * 32] __attribute__((aligned(128)));
static u16 clutE[256] __attribute__((aligned(128)));

static void make(GSGLOBAL *gs, GSTEXTURE *t, int w, int h, int psm, void *mem, int cpsm, void *clut)
{
    t->Width = w; t->Height = h; t->PSM = psm; t->Mem = mem;
    t->ClutPSM = cpsm; t->Clut = clut; t->Filter = GS_FILTER_NEAREST;
    t->Vram = gsKit_vram_alloc(gs, gsKit_texture_size(w, h, psm), GSKIT_ALLOC_USERBUFFER);
    if (clut)
        t->VramClut = gsKit_vram_alloc(gs, gsKit_texture_size(psm == GS_PSM_T8 ? 16 : 8, psm == GS_PSM_T8 ? 16 : 2, cpsm),
                                       GSKIT_ALLOC_USERBUFFER);
    gsKit_texture_upload(gs, t);
}

int main(void)
{
    for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) {
        texA[y * 64 + x] = (x * 4) | ((y * 4) << 8) | (((x ^ y) * 4) << 16) | (((x + y) & 8 ? 0x40u : 0x80u) << 24);
        texC[y * 64 + x] = (x + 7 * y) & 255;
    }
    for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++) {
        texB[y * 32 + x] = x | (y << 5) | (((x ^ y) & 31) << 10) | (((x + y) & 1) << 15);
        int i = y * 32 + x;
        texD[i / 2] |= ((x ^ y) & 15) << ((i & 1) * 4);
        texE[i] = (x * 3 + y) & 255;
    }
    for (int j = 0; j < 256; j++) {
        clutC[j] = j | ((255 - j) << 8) | (((j * 37) & 255) << 16) | (0x80u << 24);
        clutE[j] = (j & 31) | (((j >> 3) & 31) << 5) | ((31 - (j & 31)) << 10) | 0x8000;
    }
    for (int j = 0; j < 16; j++) clutD[j] = (j * 16) | (0x80 << 8) | ((255 - j * 16) << 16) | (0x80u << 24);
    FlushCache(0);

    GSGLOBAL *gs = gsKit_init_global();
    gs->PrimAlphaEnable = GS_SETTING_OFF;
    dmaKit_init(D_CTRL_RELE_OFF, D_CTRL_MFD_OFF, D_CTRL_STS_UNSPEC, D_CTRL_STD_OFF, D_CTRL_RCYC_8, 1 << DMA_CHANNEL_GIF);
    dmaKit_chan_init(DMA_CHANNEL_GIF);
    gsKit_init_screen(gs);
    gsKit_mode_switch(gs, GS_ONESHOT);

    GSTEXTURE a, b, c, d, e;
    make(gs, &a, 64, 64, GS_PSM_CT32, texA, 0, 0);
    make(gs, &b, 32, 32, GS_PSM_CT16, texB, 0, 0);
    make(gs, &c, 64, 64, GS_PSM_T8, texC, GS_PSM_CT32, clutC);
    make(gs, &d, 32, 32, GS_PSM_T4, texD, GS_PSM_CT32, clutD);
    make(gs, &e, 32, 32, GS_PSM_T8, texE, GS_PSM_CT16, clutE);
    u64 white = GS_SETREG_RGBAQ(0x80, 0x80, 0x80, 0x80, 0x00);

    while (1) {
        gsKit_clear(gs, GS_SETREG_RGBAQ(0x20, 0x20, 0x20, 0x80, 0x00));
        gsKit_prim_sprite_texture(gs, &a, 40, 40, 0, 0, 104, 104, 64, 64, 2, white);
        gsKit_prim_sprite_texture(gs, &b, 140, 40, 0, 0, 172, 72, 32, 32, 2, white);
        gsKit_prim_sprite_texture(gs, &c, 220, 40, 0, 0, 284, 104, 64, 64, 2, white);
        gsKit_prim_sprite_texture(gs, &d, 320, 40, 0, 0, 352, 72, 32, 32, 2, white);
        gsKit_prim_sprite_texture(gs, &e, 400, 40, 0, 0, 432, 72, 32, 32, 2, white);
        gsKit_queue_exec(gs);
        gsKit_sync_flip(gs);
    }
    return 0;
}
