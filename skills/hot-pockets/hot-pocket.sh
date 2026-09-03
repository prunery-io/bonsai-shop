#!/usr/bin/env bash
# hot-pocket: pipe unreadable text in, get gpt's readable version out.
# reads text on stdin, prints the rewrite on stdout, nothing else.
# auth is codex's chatgpt login, no api key involved.

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULES="$DIR/rules.md"

if ! command -v codex >/dev/null 2>&1; then
  echo "codex cli not found. npm install -g @openai/codex" >&2
  exit 1
fi

if ! codex login status >/dev/null 2>&1; then
  echo "codex not logged in. run: codex login" >&2
  exit 1
fi

INPUT="$(cat)"
if [ -z "${INPUT//[[:space:]]/}" ]; then
  echo "nothing on stdin" >&2
  exit 1
fi

OUT="$(mktemp -t hotpocket)"
trap 'rm -f "$OUT"' EXIT

printf '%s\n\n%s\n' "$(cat "$RULES")" "$INPUT" \
  | codex exec \
      --ephemeral \
      --skip-git-repo-check \
      --sandbox read-only \
      --color never \
      -o "$OUT" \
      - >/dev/null 2>&1

if [ ! -s "$OUT" ]; then
  echo "codex returned nothing" >&2
  exit 1
fi

cat "$OUT"
