#!/usr/bin/env bash
# Builds the TER upload zip from the committed HEAD.
#
#   Build/Scripts/build-ter.sh            -> .Build/release/category_treebuilder_<version>.zip
#
# Checks: clean working tree, composer.json and ext_emconf.php versions match,
# compiled JavaScript up to date with the TypeScript sources.
set -euo pipefail
cd "$(dirname "$0")/../.."

EXT_KEY=category_treebuilder
# no PHP needed on the host
COMPOSER_VERSION=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' composer.json | head -n 1)
EMCONF_VERSION=$(sed -n "s/^ *'version' => '\([^']*\)'.*/\1/p" ext_emconf.php | head -n 1)

if [[ -z "$COMPOSER_VERSION" || "$COMPOSER_VERSION" != "$EMCONF_VERSION" ]]; then
    echo "Version mismatch: composer.json=$COMPOSER_VERSION ext_emconf.php=$EMCONF_VERSION" >&2
    exit 1
fi
if ! [[ "$COMPOSER_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "TER needs a x.y.z version, got $COMPOSER_VERSION" >&2
    exit 1
fi

if command -v npm >/dev/null && [[ -d node_modules ]]; then
    npm run --silent build
fi
if [[ -n "$(git status --porcelain)" ]]; then
    echo "Working tree not clean (or compiled JavaScript out of date): commit first." >&2
    git status --short >&2
    exit 1
fi

mkdir -p .Build/release
ZIP=".Build/release/${EXT_KEY}_${COMPOSER_VERSION}.zip"
rm -f "$ZIP"
git archive --format=zip --output="$ZIP" HEAD
echo "$ZIP"
unzip -l "$ZIP" | tail -n 1
