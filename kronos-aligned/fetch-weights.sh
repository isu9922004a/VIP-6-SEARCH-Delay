#!/usr/bin/env bash
# Fixed public MIT revisions; direct GET avoids transient Hub metadata HEAD faults.
set -euo pipefail
: "${HF_HOME:?Set HF_HOME to isolated runner cache}"
fetch() {
  local name="$1" rev="$2" sha="$3" config_sha="$4" target="$HF_HOME/hub/models--NeoQuasar--$1/snapshots/$2"
  mkdir -p "$target"
  for file in config.json model.safetensors; do
    curl --fail --location --silent --show-error --retry 3 --max-time 240 --output "$target/$file.tmp" "https://huggingface.co/NeoQuasar/$name/resolve/$rev/$file"
    mv "$target/$file.tmp" "$target/$file"
  done
  printf '%s  %s\n' "$sha" "$target/model.safetensors" "$config_sha" "$target/config.json" | sha256sum --check
}
fetch Kronos-small 901c26c1332695a2a8f243eb2f37243a37bea320 b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020 5e0f6a605d5f81b5c9b559fe5cf716a1acb041c744e6f41bd05b097b7a685396
fetch Kronos-Tokenizer-base 0e0117387f39004a9016484a186a908917e22426 59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee 2366e7ccfec76cbc19cf3c4c1b9c5d901be336ca1e83f2d2292c9bff381b77a2
