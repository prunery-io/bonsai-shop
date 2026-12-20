#include <nds.h>
// known test pattern for grab verification:
// sprite 0: 16x16 4bpp, tile pixel value = (x + y) % 15 + 1, palette bank 2 colors i -> RGB15(i*2,31-i*2,i)
// sprite 1: 32x32 8bpp, pixel = 1 + ((x / 4) + (y / 4) * 8) % 200, palette i -> RGB15(i%32,(i/8)%32,31-(i%32))
// sprite 2: sprite 1's graphics, affine slot 0 rotated 30 degrees, double size, at (170, 100)
// bg1 (main, text, 4bpp): tile 1 solid index 3 in bank 0, map fills a 4x4 block at (2,2)
int main(void)
{
    videoSetMode(MODE_0_2D | DISPLAY_BG1_ACTIVE);
    vramSetBankA(VRAM_A_MAIN_BG);
    vramSetBankB(VRAM_B_MAIN_SPRITE);
    oamInit(&oamMain, SpriteMapping_1D_32, false);

    for (int i = 0; i < 16; i++) SPRITE_PALETTE[2 * 16 + i] = RGB15(i * 2, 31 - i * 2, i);
    u16 *g4 = oamAllocateGfx(&oamMain, SpriteSize_16x16, SpriteColorFormat_16Color);
    u8 tmp[16 * 16];
    for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) tmp[y * 16 + x] = (x + y) % 15 + 1;
    // obj vram ignores 8-bit writes, so build 16-bit words
    for (int t = 0; t < 4; t++) for (int r = 0; r < 8; r++) for (int c = 0; c < 8; c += 4) {
        int x = (t % 2) * 8 + c, y = (t / 2) * 8 + r;
        u16 v = tmp[y * 16 + x] | (tmp[y * 16 + x + 1] << 4) | (tmp[y * 16 + x + 2] << 8) | (tmp[y * 16 + x + 3] << 12);
        g4[(t * 32 + r * 4 + c / 2) / 2] = v;
    }
    oamSet(&oamMain, 0, 40, 30, 0, 2, SpriteSize_16x16, SpriteColorFormat_16Color, g4, -1, false, false, false, false, false);

    u16 *g8 = oamAllocateGfx(&oamMain, SpriteSize_32x32, SpriteColorFormat_256Color);
    // 256-colour sprites share the main OBJ palette, so this also repaints sprite 0's bank 2 (entries 32-47);
    // check sprite 0 against entries 32 + i, not the 16-colour ramp above
    for (int i = 33; i < 256; i++) SPRITE_PALETTE[i] = RGB15(i % 32, (i / 8) % 32, 31 - (i % 32));
    for (int t = 0; t < 16; t++) for (int r = 0; r < 8; r++) for (int c = 0; c < 8; c += 2) {
        int x = (t % 4) * 8 + c, y = (t / 4) * 8 + r;
        u8 lo = 33 + ((x / 4) + (y / 4) * 8) % 200, hi = 33 + (((x + 1) / 4) + (y / 4) * 8) % 200;
        g8[(t * 64 + r * 8 + c) / 2] = lo | (hi << 8);
    }
    oamSet(&oamMain, 1, 120, 60, 0, 0, SpriteSize_32x32, SpriteColorFormat_256Color, g8, -1, false, false, false, false, false);
    oamRotateScale(&oamMain, 0, degreesToAngle(30), 1 << 8, 1 << 8);
    oamSet(&oamMain, 2, 170, 100, 0, 0, SpriteSize_32x32, SpriteColorFormat_256Color, g8, 0, true, false, false, false, false);
    oamUpdate(&oamMain);

    int bg = bgInit(1, BgType_Text4bpp, BgSize_T_256x256, 4, 1);
    BG_PALETTE[3] = RGB15(31, 10, 0);
    u8 *chr = (u8 *)bgGetGfxPtr(bg);
    for (int i = 0; i < 32; i++) chr[32 + i] = 0x33;
    u16 *map = bgGetMapPtr(bg);
    for (int y = 2; y < 6; y++) for (int x = 2; x < 6; x++) map[y * 32 + x] = 1;

    while (1) swiWaitForVBlank();
}
