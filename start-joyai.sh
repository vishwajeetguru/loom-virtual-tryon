#!/usr/bin/env bash
# Run from an activated, provisioned JoyAI environment. RTX 5090 settings.
set -euo pipefail
cd "${1:?Supply the path to your prepared JoyAI-Video-Edit checkout}/deploy"
export PYTHONPATH="$PWD" JOYOMNI_FP8_IMG=1 PYTHONUNBUFFERED=1
export JOYOMNI_PE_BACKEND=none JOYOMNI_FA4_ATTN=0 JOYOMNI_SAGE_ATTN=1
export JOYOMNI_LOW_VRAM=1 JOYOMNI_FP8_FAST_ACCUM=1
export JOYOMNI_CACHE_ROOT="${JOYOMNI_CACHE_ROOT:-$PWD/deps/cache_loom}"
mkdir -p "$JOYOMNI_CACHE_ROOT"
root="${JOYOMNI_CKPT_ROOT:-$PWD/deps/checkpoints}"
exec python xvideo/serving/serve_joyomni_streaming.py \
 --dit-ckpt "$root/JoyAI-Video-Edit/dit/joyai_video_edit_dit_1101_face++.pth" \
 --vae-ckpt "$root/JoyAI-Video-Edit/vae" --text-encoder-ckpt "$root/MiMo-VL-7B-RL-2508" \
 --device cuda:0 --vae-encode-device cuda:0 --vae-decode-device cuda:0 \
 --vae-pseudo-device cuda:0 --postprocess-device cuda:0 \
 --width 840 --height 480 --fps 24 --num-inference-steps 2 \
 --host 127.0.0.1 --port 8080
