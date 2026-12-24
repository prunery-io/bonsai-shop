# Contributing

Everything lands on `main` through a pull request. Pull requests are squashed, and the title and
description become the commit. Write them as the commit you'd want to find a year from now.

## Commits and Pull Requests

- **Title** Say what's different now, in plain words. Sentence case, no period, no `feat:` or `fix:`
  in front.
- **Description** Open with what was wrong or missing. Then a flat list of what changed, one bullet
  each. Stop there.
- **Leave out** Headings, test counts, recaps, and AI attribution or co-author lines.

This one shows the shape:

```text
The sidebar marker loses its square corner

The marker on the current page had one square corner poking out past the round ones.

- The marker follows the shape of the row it's on.
- Every docs page gets it, since they share one stylesheet.
```

## Before You Open One

- **Any plugin** Run `claude plugin validate <folder>`.
- **Trellis** Run `npm run lint` and `npm test` in `trellis/`. [`AGENTS.md`](trellis/AGENTS.md) has
  its rules.
- **Quota** Run `claude plugin test quota` too.
- **Docs** Edit the `.md` files, then run `python3 docs/build.py` and commit the pages it writes.

The [README](README.md#adding-something) covers adding something new, and what
[stays out](README.md#out-of-scope).

## Security

Found a hole? Don't open an issue. [`SECURITY.md`](SECURITY.md) says where to send it.
