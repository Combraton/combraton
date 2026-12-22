#!/usr/bin/env bash
# Puts one T3 Code release on the `upstream` branch, as one commit.
# Usage: combraton/scripts/import-upstream.sh v0.1.17
set -euo pipefail

tag="${1:?usage: import-upstream.sh <tag>}"
source_url="https://github.com/pingdotgg/t3code.git"
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

# A fresh clone has upstream only on origin, and starting over would lose its history.
if ! git show-ref --quiet refs/heads/upstream && git show-ref --quiet refs/remotes/origin/upstream; then
  git branch --quiet --no-track upstream refs/remotes/origin/upstream
fi
if git show-ref --quiet refs/remotes/origin/upstream &&
  ! git merge-base --is-ancestor refs/remotes/origin/upstream refs/heads/upstream; then
  echo "Stopped: your local upstream branch lacks commits of origin/upstream, so update it first with: git fetch origin upstream:upstream" >&2
  exit 1
fi

parent=""
if git show-ref --quiet refs/heads/upstream; then
  parent=refs/heads/upstream
fi

if [ -n "$parent" ] &&
  [ -n "$(git log --fixed-strings --grep="upstream: T3 Code $tag (" --format=%h "$parent")" ]; then
  echo "upstream already holds T3 Code $tag. Nothing changed."
  exit 0
fi

# A throwaway repository keeps T3's tags, history and shallow marker out of ours.
# The template is needed because macOS mktemp ignores TMPDIR without one.
temporary="$(mktemp -d "${TMPDIR:-/tmp}/t3code-import.XXXXXX")"
trap 'rm -rf -- "$temporary"' EXIT
git init --quiet "$temporary"
git -C "$temporary" fetch --quiet --depth 1 --no-tags "$source_url" "refs/tags/$tag"
commit="$(git -C "$temporary" rev-parse "FETCH_HEAD^{commit}")"

# `.repos` is copies of other projects for reference, which we do not want to carry.
# Only the index is edited: checking files out could change line endings or names.
git -C "$temporary" read-tree "$commit"
git -C "$temporary" rm -r --cached --force --quiet --ignore-unmatch .repos
tree="$(git -C "$temporary" write-tree)"

# Git can only fetch what a commit reaches, so wrap the tree in one that has no parent.
carrier="$(git -C "$temporary" commit-tree "$tree" -m carrier)"
git -C "$temporary" update-ref refs/heads/carrier "$carrier"
git fetch --quiet --no-tags --no-write-fetch-head "$temporary" refs/heads/carrier

new="$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "upstream: T3 Code $tag ($commit)")"
git branch --force --no-track upstream "$new"
echo "upstream now holds T3 Code $tag ($commit)."
