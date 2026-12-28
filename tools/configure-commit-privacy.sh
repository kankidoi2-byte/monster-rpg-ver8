#!/bin/sh
# Run sh tools/configure-commit-privacy.sh with your GitHub noreply address.
set -eu
test -f tools/check-commit-privacy.py
command -v python3 >/dev/null
if git config --get core.hooksPath >/dev/null; then
    echo 'Existing hooks path: integrate manually.' >&2
    exit 1
fi
python3 - "$1" <<'PY'
import re,sys
if not re.fullmatch(r'(?:[0-9]+\+)?[a-z0-9-]+@users\.noreply\.github\.com',sys.argv[1],re.I):
    sys.exit('Use your GitHub-provided noreply address.')
PY
hooks=$(git rev-parse --git-path hooks)
mkdir -p "$hooks"
hook="$hooks/pre-push"
if [ -e "$hook" ] || [ -L "$hook" ]; then
    echo 'Existing pre-push hook: integrate manually.' >&2
    exit 1
fi
# Keep a reviewed copy in Git's local directory. Checking out a branch cannot replace it.
(
    set -C
    echo '#!/usr/bin/env python3' > "$hook"
    cat tools/check-commit-privacy.py >> "$hook"
)
chmod 700 "$hook"
git config --local user.name "Pactforge Studio"
git config --local user.email "$1"
git config --local user.useConfigOnly true
