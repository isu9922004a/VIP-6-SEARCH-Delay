#!/usr/bin/env bash
set -euo pipefail
: "${1:?model directory required}"
mkdir -p "$1"
for f in config.json model.safetensors; do
 curl -fLsS --retry 3 --max-time 240 -o "$1/$f.tmp" "https://huggingface.co/amazon/chronos-3-mini/resolve/beab35ff4ac40b6a0c1c814cc2911c87af64cc2f/$f"
 mv "$1/$f.tmp" "$1/$f"
done
printf '%s  %s\n' dc42c2b3f18cfac3838af76fc325a54a88ddf44b170268a80f719b133504ca4c "$1/model.safetensors" 3cef5aa4c2a8621292c12b2918b43a817a303efca30af38859726c4245a7b014 "$1/config.json" | sha256sum -c
