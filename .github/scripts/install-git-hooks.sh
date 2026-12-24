#!/bin/sh
set -eu
cd "$(git rev-parse --show-toplevel)"
existing=$(git config --get core.hooksPath || :)
if [ -n "$existing" ] && [ "$existing" != ".githooks" ]; then
    echo "Git hooks are already configured at $existing. Preserve them and add .githooks/pre-push to your existing pre-push hook manually." >&2
    exit 1
fi
git config --local core.hooksPath .githooks
echo "Installed the repository pre-push check."
