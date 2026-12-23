# Prunery Theme

`prunery-theme.css` is the token block for single-file artifacts. It mirrors
`packages/brand/tokens.css` in the Prunery monorepo: brand hues locked, the rest a `color-mix`
of them.

Skills that emit standalone HTML inline the relevant part rather than linking it, so the file
survives being passed around.

`themes.css` has the finished colors for every Prunery theme, from Frost to Basalt. Load it after
`prunery-theme.css` and put `data-look="frost"` on the `html` element. `data-theme` picks light or
dark. These docs use both files.

Both files are generated in Prunery's own repo and copied here, so an edit to a color gets
overwritten. Open an issue for those.
