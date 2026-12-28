# Bonsai Shop

Prunery's shared stuff, for anyone who wants it. Docs: [shop.prunery.io](https://shop.prunery.io/).
One folder per thing, and each folder carries its own README for how to use it.

| Folder | What It Is | Kind | Runs On | How You Use It |
|---|---|---|---|---|
| [`cartridge`](cartridge) | Make and mod DS, PS1, PSP and PS2 games by talking to Claude | Claude plugin | Mac, Windows, Linux | `/plugin install cartridge@bonsai-shop` |
| [`shears`](shears) | Writing passes, fix-first reviewers and doc builders | Claude plugin | Mac, Windows, Linux | `/plugin install shears@bonsai-shop` |
| [`trellis`](trellis) | Moves and checks around the work, pieces side by side, montages that prove it | Claude plugin | Mac, Windows, Linux | `/plugin install trellis@bonsai-shop` |
| [`quota`](quota) | Your Claude plan limits above the prompt, with your pace and when you'd run out | Claude plugin | Mac, Windows, Linux | `/plugin install quota@bonsai-shop` |
| [`patterns`](patterns) | Ways of working with Claude Code to copy and adapt: Bento, answer styles | Patterns | Anywhere | Copy a folder, then edit it |
| [`templates`](templates) | Project doc templates: README, ARCHITECTURE, CLAUDE, VOICE and friends | Doc templates | Anywhere | Copy into a project |
| [`prunery-theme`](prunery-theme) | The Prunery color tokens and themes for single-file pages | CSS | Anywhere | Inline it |
| [`docs`](docs) | The shop's docs site: Cartridge, Shears, Trellis, Quota and Patterns | GitHub Pages | Anywhere | Edit the `.md` files, then run `python3 docs/build.py` |

## Adding Something

Give it a folder and a row in the table above. Whatever shape it needs is fine, as long as its
README says how to use it.

If it's a Claude plugin, add an entry to `.claude-plugin/marketplace.json` pointing at the folder,
say where it runs and how to check it in `platforms.json`. Give it a copy of the license too, since a
plugin installs without the rest of the shop. Nothing else in here has to be a plugin.

If it needs docs, give it a folder under `docs/` with Markdown pages and add its sidebar to `NAV` in
`docs/build.py`. The build writes a styled HTML page next to each Markdown file, and GitHub Pages
serves `docs/` from `main`.

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers commits, pull requests and what to run first. Security
problems go through [`SECURITY.md`](SECURITY.md).

## License

Copy it, change it and use it anywhere, work included. You can't sell any of it, or sell something
that's mostly it. The full terms are in [`LICENSE`](LICENSE): MIT with the Commons Clause.

## Out of Scope

Nothing employer-internal. No customer or tenant names, no credential stores, no coworker names,
no internal process, and no real client work as an example asset.
