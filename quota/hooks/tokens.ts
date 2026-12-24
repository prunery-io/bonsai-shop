// The Prunery brand tokens, as packages/brand/tokens.css in the Prunery monorepo has them.
// Copy changes over from the monorepo rather than editing here.
export const TOKENS = `
svg{
  --green:#348538;--teal:#0b6278;--amber:#f5b800;--brown:#623a15;--bad:#8e210b;
  --bg:#f5f1ea;--ink:#231a10;--mute:#6b5d4a;--hair:#e4dccd;
  --surface:color-mix(in srgb, white 62%, var(--bg));
  --text-l:.48;
}
@media (prefers-color-scheme:dark){
  svg{
    --green:#76c26c;--teal:#419cb3;--amber:#f5b800;--brown:#c6a589;--bad:#e0705a;
    --bg:#120d07;--ink:#ece2d4;--mute:#9d8f7b;--hair:#2a2016;
    --surface:color-mix(in srgb, var(--ink) 7%, var(--bg));
    --text-l:1;
  }
}
svg{
  --ok-ink:color-mix(in srgb, var(--green) 70%, var(--ink));
  --warn-ink:oklch(from var(--amber) min(l, var(--text-l)) c h);
  --ok-wash:color-mix(in srgb, var(--green) 14%, transparent);
  --warn-wash:color-mix(in srgb, var(--amber) 18%, transparent);
  --bad-wash:color-mix(in srgb, var(--bad) 14%, transparent);
  --control-edge:color-mix(in srgb, var(--mute) 85%, var(--bg));
}
`
