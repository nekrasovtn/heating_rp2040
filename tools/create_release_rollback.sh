#!/usr/bin/env bash
# Build the previous app + firmware archive and attach it without overwriting existing assets.
set -euo pipefail

CURRENT_TAG="${CURRENT_TAG:?CURRENT_TAG must be the release tag}"
RELEASE_COMMIT="$(git rev-parse --verify "refs/tags/${CURRENT_TAG}^{commit}")"

app_version() {
  git show "$1:boilernaya/config.yaml" 2>/dev/null |
    sed -nE "s/^version:[[:space:]]*['\"]?([0-9]+(\\.[0-9]+)*)['\"]?[[:space:]]*(#.*)?$/\\1/p"
}

CURRENT_VERSION="$(app_version "$RELEASE_COMMIT")"
if [[ -z "$CURRENT_VERSION" ]]; then
  echo "Cannot read the release application version" >&2
  exit 1
fi

# Prefer the closest earlier tagged build on the release branch. For the first
# release, remember the most recent older application build as a fallback.
SOURCE_REF=""
FALLBACK=""
while IFS= read -r COMMIT; do
  VERSION="$(app_version "$COMMIT")" || continue
  [[ -n "$VERSION" && "$VERSION" != "$CURRENT_VERSION" ]] || continue
  printf '%s\n' "$VERSION" "$CURRENT_VERSION" | sort -VC || continue
  if [[ -z "$FALLBACK" ]]; then FALLBACK="$COMMIT"; fi
  TAGS="$(git tag --points-at "$COMMIT")"
  if [[ -n "$TAGS" ]]; then
    SOURCE_REF="$COMMIT"
    break
  fi
done < <(git rev-list --first-parent --skip=1 "$RELEASE_COMMIT")
SOURCE_REF="${SOURCE_REF:-$FALLBACK}"
if [[ -z "$SOURCE_REF" ]]; then
  echo "Cannot locate an older application build in the release history" >&2
  exit 1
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
