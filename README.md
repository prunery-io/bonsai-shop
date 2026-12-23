# Bonsai Shop

Prunery's shared stuff, for anyone who wants it. Docs: [prunery-io.github.io/bonsai-shop](https://prunery-io.github.io/bonsai-shop/). One folder per thing, and each folder carries its
own README for how to use it.

| Folder | What It Is | Kind | How You Use It |
|---|---|---|---|
| [`cartridge`](cartridge) | Make and mod DS, PS1, PSP and PS2 games by talking to Claude | Claude plugin | `/plugin install cartridge@bonsai-shop` |
| [`shears`](shears) | Writing passes, fix-first reviewers and doc builders | Claude plugin | `/plugin install shears@bonsai-shop` |
| [`trellis`](trellis) | Moves and checks around the work, pieces side by side, montages that prove it | Claude plugin | `/plugin install trellis@bonsai-shop` |
| [`patterns`](patterns) | Ways of working with Claude Code to copy and adapt: Bento, answer styles | Patterns | Copy a folder, then edit it |
| [`templates`](templates) | Project doc templates: README, ARCHITECTURE, CLAUDE, VOICE and friends | Doc templates | Copy into a project |
| [`prunery-theme`](prunery-theme) | The Prunery color tokens for single-file pages | CSS | Inline it |
| [`docs`](docs) | The shop's docs site: Cartridge, Shears, Trellis and Patterns | GitHub Pages | Edit the `.md` files, then run `python3 docs/build.py` |

## Adding Something

Give it a folder and a row in the table above. Whatever shape it needs is fine, as long as its
README says how to use it.

If it's a Claude plugin, add an entry to `.claude-plugin/marketplace.json` pointing at the folder.
Nothing else in here has to be a plugin.

If it needs docs, give it a folder under `docs/` with Markdown pages and add its sidebar to `NAV` in
`docs/build.py`. The build writes a styled HTML page next to each Markdown file, and GitHub Pages
serves `docs/` from `main`.

## License

MIT, in [`LICENSE`](LICENSE), unless a folder has its own. `cartridge` is GPL-3.0.

## Out of Scope

Nothing employer-internal. No customer or tenant names, no credential stores, no coworker names,
no internal process, and no real client work as an example asset.
