#!/bin/sh
# Runs the original project's behaviour tests, at the fixed commit we started from, against our script.
# Tests that compare its script variants with each other can fail once ours differs: check each
# failure is that kind before accepting it. Needs network access to GitHub.
# Expected since 1.1.0, all from deliberate changes: "platform: ... site-PS4 is back in the list", "channel_home_live and
# dashboard are tried right after site" (new search order), "hold-main: the numbering check is identical" (renumbering).
# Expected since 1.2.0: "held-session recheck: ... identical in all four vaft files" (variant comparison) and "right after a
# reload ... fast-autoplay head lost" (FastAutoplayFirstTry is off by default, so breaks no longer start in low quality).
# Expected since 1.4.5: "frozen-picture helper is byte-identical across the four vaft files" (variant comparison).
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q https://github.com/ryanbr/TwitchAdSolutions "$tmp/base"
git -C "$tmp/base" checkout -q 1d1fb240ca90fcd9e07054475623523ae21dd9f8
cp "$here/twitch-adblock.js" "$tmp/base/vaft/vaft-ublock-origin.js"
cd "$tmp/base"
node tests/test-shipped.js
