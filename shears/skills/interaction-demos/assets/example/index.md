# Add a Dry-Run Flag

A worked example of an animated Claude session in a docs page.

<!-- kicker: Demo -->
## One Small Change

Ask for the change in plain words. Claude reads the script, edits it, and runs the tests before it answers.

<!-- demo: dry-run -->
```text
> Add a --dry-run flag to tidy.py that lists what it would delete

  Read tidy.py
  Edited tidy.py

Added --dry-run. With it, tidy.py prints each file it would delete and exits without touching anything.

  Ran pytest

All 9 tests pass, including a new one for the flag.

Try python3 tidy.py --dry-run ~/Downloads to see the list.
```
