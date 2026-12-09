#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<EOF
Usage: ${0##*/}

Push the current branch and any reachable annotated tags to origin.
This sends release tags created by do-release-tag.sh and triggers CI/release.
EOF
}

if (($#)); then
  if (($# == 1)) && [[ "$1" == -h || "$1" == --help ]]; then
    usage
    exit 0
  fi
  printf 'Error: this script takes no arguments (use --help for usage)\n' >&2
  exit 2
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || {
  printf 'Error: run this inside a Git repository\n' >&2
  exit 1
}

BRANCH="$(git branch --show-current)"
[[ -n "$BRANCH" ]] || {
  printf 'Error: cannot push from a detached HEAD\n' >&2
  exit 1
}
git remote get-url origin >/dev/null 2>&1 || {
  printf 'Error: no origin remote is configured\n' >&2
  exit 1
}

if git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' >/dev/null 2>&1; then
  git push --follow-tags
else
  git push --set-upstream origin "$BRANCH" --follow-tags
fi
