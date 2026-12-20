#include <stdint.h>
#include <stdio.h>
#include <psxgpu.h>
#include <psxapi.h>
#include <psxpad.h>

// tuning
#define SPEED   2
#define SIZE    32
#define SKY_R   63
#define SKY_G   0
#define SKY_B   127
#define PLAYER_R 255
#define PLAYER_G 255
#define PLAYER_B 0

#define W 320
#define H 240
#define OT_LEN 8
#define BUF_LEN 4096

typedef struct {
    DISPENV disp;
    DRAWENV draw;
    uint32_t ot[OT_LEN];
    uint8_t buf[BUF_LEN];
} Frame;

static Frame frames[2];
static int cur = 0;
static uint8_t *next;
static uint8_t pads[2][34];

static void setup(void)
{
    ResetGraph(0);
    for (int i = 0; i < 2; i++) {
        SetDefDrawEnv(&frames[i].draw, 0, i * H, W, H);
        SetDefDispEnv(&frames[i].disp, 0, (1 - i) * H, W, H);
        setRGB0(&frames[i].draw, SKY_R, SKY_G, SKY_B);
        frames[i].draw.isbg = 1;
    }
    FntLoad(960, 0);
    InitPAD(pads[0], 34, pads[1], 34);
    StartPAD();
    ChangeClearPAD(0);
    SetDispMask(1);
}

static void flip(void)
{
    DrawSync(0);
    VSync(0);
    PutDispEnv(&frames[cur].disp);
    PutDrawEnv(&frames[cur].draw);
    DrawOTag(&frames[cur].ot[OT_LEN - 1]);
    cur ^= 1;
    ClearOTagR(frames[cur].ot, OT_LEN);
    next = frames[cur].buf;
}

int main(void)
{
    setup();
    ClearOTagR(frames[0].ot, OT_LEN);
    next = frames[0].buf;

    int x = (W - SIZE) / 2, y = (H - SIZE) / 2;
    char text[32];

    for (;;) {
        PADTYPE *pad = (PADTYPE *)pads[0];
        if (pad->stat == 0) {
            uint16_t b = ~pad->btn;
            if (b & PAD_LEFT)  x -= SPEED;
            if (b & PAD_RIGHT) x += SPEED;
            if (b & PAD_UP)    y -= SPEED;
            if (b & PAD_DOWN)  y += SPEED;
            if (b & PAD_START) { x = (W - SIZE) / 2; y = (H - SIZE) / 2; }
        }
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x > W - SIZE) x = W - SIZE;
        if (y > H - SIZE) y = H - SIZE;

        TILE *t = (TILE *)next;
        setTile(t);
        setXY0(t, x, y);
        setWH(t, SIZE, SIZE);
        setRGB0(t, PLAYER_R, PLAYER_G, PLAYER_B);
        addPrim(&frames[cur].ot[1], t);
        next += sizeof(TILE);

        sprintf(text, "X %3d  Y %3d", x, y);
        next = (uint8_t *)FntSort(&frames[cur].ot[0], next, 8, 8, text);

        flip();
    }
}
