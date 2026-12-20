# Prunery Theme

`prunery-theme.css` is the token block for single-file artifacts. It mirrors
`packages/brand/tokens.css` in the Prunery monorepo: brand hues locked, the rest a `color-mix`
of them.

Skills that emit standalone HTML inline the relevant part rather than linking it, so the file
survives being passed around. If the monorepo palette moves, this moves with it.
