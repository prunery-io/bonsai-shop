#include <pspkernel.h>
#include <pspdisplay.h>
#include <pspgu.h>
#include <stdint.h>
PSP_MODULE_INFO("gutest", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);
// known textures for grab verification
// A: 64x64 8888 linear, pixel (x*4, y*4, (x^y)*4, 255)
// B: 32x32 CLUT8 swizzled, index (x + y*3) & 255, clut 8888 (i, 255-i, i/2, 255)
// C/D/E: 32x32 DXT1/DXT3/DXT5. block k: colours 0xF800|(k&31) and 0x07E0, index lines e4 1b e4 1b;
//   DXT3 alpha nibbles (x + y*4 + k) & 15; DXT5 alpha 255..0 over indices (x + y) & 7
static unsigned int __attribute__((aligned(16))) list[4096];
static uint32_t __attribute__((aligned(16))) texA[64 * 64];
static uint8_t __attribute__((aligned(16))) linB[32 * 32];
static uint8_t __attribute__((aligned(16))) texB[32 * 32];
static uint32_t __attribute__((aligned(16))) clut[256];
static uint8_t __attribute__((aligned(16))) dxt1[64 * 8];
static uint8_t __attribute__((aligned(16))) dxt3[64 * 16];
static uint8_t __attribute__((aligned(16))) dxt5[64 * 16];
struct V { unsigned short u, v; short x, y, z; };
static void colour_block(uint8_t *b, int k)
{
    static const uint8_t lines[4] = {0xe4, 0x1b, 0xe4, 0x1b};
    uint16_t c1 = 0xF800 | (k & 31), c2 = 0x07E0;
    for (int i = 0; i < 4; i++) b[i] = lines[i];
    b[4] = c1 & 255; b[5] = c1 >> 8; b[6] = c2 & 255; b[7] = c2 >> 8;
}
static void draw_tex(int psm, void *tex, int x)
{
    sceGuTexMode(psm, 0, 0, 0);
    sceGuTexImage(0, 32, 32, 32, tex);
    struct V *v = sceGuGetMemory(2 * sizeof(struct V));
    v[0] = (struct V){0, 0, x, 140, 0}; v[1] = (struct V){32, 32, x + 32, 172, 0};
    sceGuDrawArray(GU_SPRITES, GU_TEXTURE_16BIT | GU_VERTEX_16BIT | GU_TRANSFORM_2D, 2, 0, v);
}
static void swizzle(uint8_t *out, const uint8_t *in, int wbytes, int h)
{
    int bx = wbytes / 16, by = h / 8, o = 0;
    for (int j = 0; j < by; j++) for (int i = 0; i < bx; i++) for (int r = 0; r < 8; r++) {
        const uint8_t *src = in + (j * 8 + r) * wbytes + i * 16;
        for (int k = 0; k < 16; k++) out[o++] = src[k];
    }
}
int main(void)
{
    for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++)
        texA[y * 64 + x] = (x * 4) | ((y * 4) << 8) | (((x ^ y) * 4) << 16) | 0xFF000000u;
    for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++) linB[y * 32 + x] = (x + y * 3) & 255;
    swizzle(texB, linB, 32, 32);
    for (int i = 0; i < 256; i++) clut[i] = i | ((255 - i) << 8) | ((i / 2) << 16) | 0xFF000000u;
    for (int k = 0; k < 64; k++) {
        colour_block(dxt1 + k * 8, k);
        colour_block(dxt3 + k * 16, k);
        colour_block(dxt5 + k * 16, k);
        uint16_t *al = (uint16_t *)(dxt3 + k * 16 + 8);
        for (int y = 0; y < 4; y++) {
            uint16_t v = 0;
            for (int x = 0; x < 4; x++) v |= ((x + y * 4 + k) & 15) << (x * 4);
            al[y] = v;
        }
        uint64_t bits = 0;
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) bits |= (uint64_t)((x + y) & 7) << (y * 12 + x * 3);
        uint8_t *a5 = dxt5 + k * 16 + 8;
        for (int i = 0; i < 6; i++) a5[i] = (uint8_t)(bits >> (i * 8));
        a5[6] = 255; a5[7] = 0;
    }
    sceKernelDcacheWritebackAll();
    sceGuInit();
    sceGuStart(GU_DIRECT, list);
    sceGuDrawBuffer(GU_PSM_8888, (void *)0, 512);
    sceGuDispBuffer(480, 272, (void *)0x88000, 512);
    sceGuDepthBuffer((void *)0x110000, 512);
    sceGuOffset(2048 - 240, 2048 - 136);
    sceGuViewport(2048, 2048, 480, 272);
    sceGuScissor(0, 0, 480, 272);
    sceGuEnable(GU_SCISSOR_TEST);
    sceGuEnable(GU_TEXTURE_2D);
    sceGuTexFilter(GU_NEAREST, GU_NEAREST);
    sceGuFinish();
    sceGuSync(0, 0);
    sceDisplayWaitVblankStart();
    sceGuDisplay(GU_TRUE);
    while (1) {
        sceGuStart(GU_DIRECT, list);
        sceGuClearColor(0xFF202020);
        sceGuClear(GU_COLOR_BUFFER_BIT);
        sceGuTexMode(GU_PSM_8888, 0, 0, 0);
        sceGuTexImage(0, 64, 64, 64, texA);
        sceGuTexFunc(GU_TFX_REPLACE, GU_TCC_RGBA);
        struct V *a = sceGuGetMemory(2 * sizeof(struct V));
        a[0] = (struct V){0, 0, 40, 40, 0}; a[1] = (struct V){64, 64, 104, 104, 0};
        sceGuDrawArray(GU_SPRITES, GU_TEXTURE_16BIT | GU_VERTEX_16BIT | GU_TRANSFORM_2D, 2, 0, a);
        sceGuClutMode(GU_PSM_8888, 0, 0xFF, 0);
        sceGuClutLoad(256 / 8, clut);
        sceGuTexMode(GU_PSM_T8, 0, 0, 1);
        sceGuTexImage(0, 32, 32, 32, texB);
        struct V *b = sceGuGetMemory(2 * sizeof(struct V));
        b[0] = (struct V){0, 0, 200, 40, 0}; b[1] = (struct V){32, 32, 232, 72, 0};
        sceGuDrawArray(GU_SPRITES, GU_TEXTURE_16BIT | GU_VERTEX_16BIT | GU_TRANSFORM_2D, 2, 0, b);
        draw_tex(GU_PSM_DXT1, dxt1, 40);
        draw_tex(GU_PSM_DXT3, dxt3, 100);
        draw_tex(GU_PSM_DXT5, dxt5, 160);
        sceGuFinish();
        sceGuSync(0, 0);
        sceDisplayWaitVblankStart();
        sceGuSwapBuffers();
    }
    return 0;
}
