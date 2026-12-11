#!/usr/bin/env bash
# Build the previous app + firmware archive and attach it without overwriting existing assets.
set -euo pipefail

CURRENT_TAG="${CURRENT_TAG:?CURRENT_TAG must be the release tag}"
RELEASE_COMMIT="$(git rev-parse --verify "${CURRENT_TAG}^{commit}")"
PREVIOUS_TAG="$(git tag --list --sort=-version:refname | grep -Fxv "$CURRENT_TAG" | head -n 1 || true)"

if [[ -n "$PREVIOUS_TAG" ]]; then
  SOURCE_REF="$PREVIOUS_TAG"
else
  CURRENT_VERSION="$(git show "${RELEASE_COMMIT}:boilernaya/config.yaml" | sed -n 's/^version: *"\{0,1\}\([^"]*\).*/\1/p' | head -n 1)"
  SOURCE_REF=""
  while IFS= read -r COMMIT; do
    VERSION="$(git show "$COMMIT:boilernaya/config.yaml" 2>/dev/null | sed -n 's/^version: *"\{0,1\}\([^"]*\).*/\1/p' | head -n 1)"
    if [[ -n "$VERSION" && "$VERSION" != "$CURRENT_VERSION" ]]; then
      SOURCE_REF="$COMMIT"
      break
    fi
  done < <(git rev-list --first-parent "$RELEASE_COMMIT")
  if [[ -z "$SOURCE_REF" ]]; then
    echo "Cannot locate the previous application version in git history" >&2
    exit 1
  fi
fi

mkdir -p previous dist
git archive "$SOURCE_REF" | tar -x -C previous
python3 tools/build_firmware_rollback.py --root previous --source-ref "$SOURCE_REF" --output-dir dist

ARCHIVE_NAME="$(basename dist/*.zip)"
MANIFEST_NAME="$(basename dist/*.manifest.json)"
EXISTING_ASSETS="$(gh release view "$CURRENT_TAG" --json assets --jq '.assets[].name')"
HAS_ARCHIVE=0
HAS_MANIFEST=0
printf '%s\n' "$EXISTING_ASSETS" | grep -Fxq "$ARCHIVE_NAME" && HAS_ARCHIVE=1 || true
printf '%s\n' "$EXISTING_ASSETS" | grep -Fxq "$MANIFEST_NAME" && HAS_MANIFEST=1 || true
if [[ "$HAS_ARCHIVE" -eq 1 && "$HAS_MANIFEST" -eq 1 ]]; then
  echo "Rollback assets already exist; keeping the published archive unchanged."
elif [[ "$HAS_ARCHIVE" -eq 1 || "$HAS_MANIFEST" -eq 1 ]]; then
  echo "Only one rollback asset exists; refusing to overwrite a partial archive." >&2
  exit 1
else
  gh release upload "$CURRENT_TAG" dist/*.zip dist/*.manifest.json
fi
