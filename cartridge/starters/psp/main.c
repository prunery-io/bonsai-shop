#include <pspkernel.h>
#include <pspdisplay.h>
#include <pspctrl.h>
#include <pspdebug.h>
#include <stdint.h>

PSP_MODULE_INFO("game", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);

// tuning (colors are 0xAABBGGRR)
#define SPEED   3
#define SIZE    24
#define SKY     0xFF3A1020
#define PLAYER  0xFF00FFFF

#define W 480
#define H 272
#define STRIDE 512

static uint32_t *vram = (uint32_t *)(0x40000000 | 0x04000000);

static void box(int x, int y, int w, int h, uint32_t c)
{
    for (int j = y; j < y + h; j++)
        if (j >= 0 && j < H)
            for (int i = x; i < x + w; i++)
                if (i >= 0 && i < W)
                    vram[j * STRIDE + i] = c;
}

static int quit(int a, int b, void *c) { sceKernelExitGame(); return 0; }
static int cbthread(SceSize a, void *b)
{
    sceKernelRegisterExitCallback(sceKernelCreateCallback("exit", quit, NULL));
    sceKernelSleepThreadCB();
    return 0;
}

int main(void)
{
    int th = sceKernelCreateThread("cb", cbthread, 0x11, 0xFA0, 0, 0);
    if (th >= 0) sceKernelStartThread(th, 0, 0);

    pspDebugScreenInit();
    sceDisplaySetFrameBuf(vram, STRIDE, PSP_DISPLAY_PIXEL_FORMAT_8888, PSP_DISPLAY_SETBUF_NEXTFRAME);
    sceCtrlSetSamplingCycle(0);
    sceCtrlSetSamplingMode(PSP_CTRL_MODE_ANALOG);

    int x = (W - SIZE) / 2, y = (H - SIZE) / 2;
    SceCtrlData pad;

    while (1) {
        sceCtrlReadBufferPositive(&pad, 1);
        if (pad.Buttons & PSP_CTRL_LEFT)  x -= SPEED;
        if (pad.Buttons & PSP_CTRL_RIGHT) x += SPEED;
        if (pad.Buttons & PSP_CTRL_UP)    y -= SPEED;
        if (pad.Buttons & PSP_CTRL_DOWN)  y += SPEED;
        if (pad.Buttons & PSP_CTRL_START) { x = (W - SIZE) / 2; y = (H - SIZE) / 2; }
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x > W - SIZE) x = W - SIZE;
        if (y > H - SIZE) y = H - SIZE;

        sceDisplayWaitVblankStart();
        box(0, 0, W, H, SKY);
        box(x, y, SIZE, SIZE, PLAYER);
        pspDebugScreenSetXY(0, 0);
        pspDebugScreenPrintf("x %3d  y %3d ", x, y);
    }
    return 0;
}
