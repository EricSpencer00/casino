#!/bin/zsh
# usage: art/gen.sh <asset> <round> <prompt-file>
# Codex (signed in to Eric's ChatGPT) generates 4 variations into art/raw/<asset>/
set -e
asset=$1; round=$2; pf=$3
out=/Users/eric/casino/art/raw/$asset; mkdir -p $out
codex exec --skip-git-repo-check -s workspace-write -C /Users/eric/casino \
"Use your image generation tool. Generate 4 separate images, each a genuinely distinct variation (different composition, not small tweaks) of the brief below. Save them as PNG files exactly at $out/$round-1.png, $out/$round-2.png, $out/$round-3.png, $out/$round-4.png (copy from wherever the tool writes them). Do nothing else: no other files, no commands beyond copying.

BRIEF:
$(cat $pf)" > $out/$round.codex.log 2>&1
ls $out
