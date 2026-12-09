#!/usr/bin/env bash
set -euo pipefail

SCRIPT_NAME="${0##*/}"

usage() {
  cat <<EOF
Usage: $SCRIPT_NAME [vMAJOR.MINOR.PATCH]

Create an annotated release tag on the current commit.

With a version (for example v1.2.3), creates release-v1.2.3.
Without a version, describes the current commit from the latest base tag
(for example release-v0.1.0-3-g1a2b3c4).

Push the tag and its commit with:
  git push --follow-tags

The worktree must be clean. Git's --dirty marker is used when checking it.
EOF
}

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit "${2:-1}"
}

if (($# > 1)); then
  usage >&2
  exit 2
fi
if (($# == 1)) && [[ "$1" == -h || "$1" == --help ]]; then
  usage
  exit 0
fi

command -v git >/dev/null 2>&1 || fail "git is required"
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "run this inside a Git repository"
git rev-parse --verify HEAD >/dev/null 2>&1 || fail "make the initial commit before creating release tags"

DESCRIPTION="$(git describe --tags --long --dirty --match='release-v[0-9]*.[0-9]*.[0-9]*' --exclude='release-v*-*-g*' 2>/dev/null || true)"
[[ "$DESCRIPTION" != *-dirty ]] || fail "worktree has uncommitted changes; commit or stash them before tagging"

if (($# == 1)); then
  VERSION="$1"
  [[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version must look like v1.2.3" 2
  TAG="release-$VERSION"
else
  [[ -n "$DESCRIPTION" ]] || fail "no base release tag found; create one first, for example: $SCRIPT_NAME v0.1.0"
  TAG="$DESCRIPTION"
fi

git check-ref-format "refs/tags/$TAG" >/dev/null || fail "generated invalid tag name: $TAG"
if git show-ref --verify --quiet "refs/tags/$TAG"; then
  fail "tag already exists: $TAG"
fi

git tag -a "$TAG" -m "$TAG"
printf 'Created annotated tag %s\n' "$TAG"
printf 'Push it with: git push --follow-tags\n'
