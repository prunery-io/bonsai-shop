// grab test: known 15-bit and 24-bit screens. starts in 15-bit; cross switches to 24-bit, circle back.
// 15-bit pixel at (x, y): red = x & 31, green = y & 31, blue = (x >> 5) & 31, shown at vram (0, 0).
// 24-bit pixel at (x, y): red = x & 255, green = y & 255, blue = (x + y) & 255, shown at vram (0, 256).
#include <stdint.h>
#include <psxgpu.h>
#include <psxapi.h>
#include <psxpad.h>

#define W 320
#define H 240

static uint8_t pads[2][34];
static uint16_t row16[W];
static uint8_t row24[W * 3];

static void fill(void)
{
    RECT r;
    for (int y = 0; y < H; y++) {
        for (int x = 0; x < W; x++) {
            row16[x] = (x & 31) | ((y & 31) << 5) | (((x >> 5) & 31) << 10);
            row24[x * 3] = x & 255;
            row24[x * 3 + 1] = y & 255;
            row24[x * 3 + 2] = (x + y) & 255;
        }
        setRECT(&r, 0, y, W, 1);
        LoadImage(&r, (uint32_t *)row16);
        DrawSync(0);
        setRECT(&r, 0, 256 + y, W * 3 / 2, 1);
        LoadImage(&r, (uint32_t *)row24);
        DrawSync(0);
    }
}

int main(void)
{
    DISPENV d15, d24;
    ResetGraph(0);
    SetDefDispEnv(&d15, 0, 0, W, H);
    SetDefDispEnv(&d24, 0, 256, W, H);
    d24.isrgb24 = 1;
    fill();
    InitPAD(pads[0], 34, pads[1], 34);
    StartPAD();
    ChangeClearPAD(0);
    PutDispEnv(&d15);
    SetDispMask(1);
    for (;;) {
        VSync(0);
        PADTYPE *pad = (PADTYPE *)pads[0];
        if (pad->stat == 0) {
            uint16_t b = ~pad->btn;
            if (b & PAD_CROSS) PutDispEnv(&d24);
            if (b & PAD_CIRCLE) PutDispEnv(&d15);
        }
    }
}
