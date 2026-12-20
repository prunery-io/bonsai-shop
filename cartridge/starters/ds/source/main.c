#include <nds.h>
#include <stdio.h>

// tuning
#define SPEED   2
#define SIZE    16
#define SKY     RGB15(4, 2, 10)
#define PLAYER  RGB15(31, 31, 0)

#define W 256
#define H 192

static u16 *screen;

static void box(int x, int y, int w, int h, u16 color)
{
    for (int j = y; j < y + h; j++)
        if (j >= 0 && j < H)
            for (int i = x; i < x + w; i++)
                if (i >= 0 && i < W)
                    screen[j * W + i] = color | BIT(15);
}

int main(void)
{
    videoSetMode(MODE_5_2D);
    vramSetBankA(VRAM_A_MAIN_BG);
    screen = bgGetGfxPtr(bgInit(3, BgType_Bmp16, BgSize_B16_256x256, 0, 0));
    consoleDemoInit();

    int x = (W - SIZE) / 2, y = (H - SIZE) / 2;

    while (1)
    {
        swiWaitForVBlank();
        scanKeys();
        int held = keysHeld();

        if (held & KEY_LEFT)  x -= SPEED;
        if (held & KEY_RIGHT) x += SPEED;
        if (held & KEY_UP)    y -= SPEED;
        if (held & KEY_DOWN)  y += SPEED;
        if (keysDown() & KEY_START) { x = (W - SIZE) / 2; y = (H - SIZE) / 2; }

        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x > W - SIZE) x = W - SIZE;
        if (y > H - SIZE) y = H - SIZE;

        dmaFillHalfWords(SKY | BIT(15), screen, W * H * 2);
        box(x, y, SIZE, SIZE, PLAYER);
        printf("\x1b[0;0Hx %3d  y %3d ", x, y);
    }
}
