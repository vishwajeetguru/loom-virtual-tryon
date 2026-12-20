#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
base="$PWD"
root="${LOOM_HOME:-$HOME/.local/share/loom-joyai}"
repo="$root/JoyAI-Video-Edit"
envdir="$root/env"
check(){
 for tool in git node nvidia-smi nvcc conda; do
   command -v "$tool" >/dev/null || { echo "Missing $tool — see README.md"; return 1; }
 done
 node -e 'if(+process.versions.node.split(".")[0]<22)process.exit(1)'
 nvidia-smi --query-gpu=name,memory.total --format=csv
 nvcc --version | grep 'release 12.8'
 nvidia-smi --query-gpu=compute_cap,memory.total --format=csv,noheader,nounits -i 0 |
 awk -F, '$1==12 && $2>=30000{ok=1} END{exit !ok}' || { echo 'This launch profile is for sm120 with 32 GB or more.'; return 1; }
}
checkout(){
 if [[ ! -d "$2/.git" ]];then git clone --no-checkout "$1" "$2";fi
 git -C "$2" checkout --detach "$3"
}
case "${1:-run}" in
 check) check ;;
 setup)
 check
 mkdir -p "$root"
 checkout https://github.com/jd-opensource/JoyAI-Video-Edit.git "$repo" 079ac87bd7532e1499ad668460e913c314f0e41d
 if [[ ! -x "$envdir/bin/python" ]];then conda create -y -p "$envdir" python=3.10;fi
 source "$(conda info --base)/etc/profile.d/conda.sh"
 conda activate "$envdir"
 cd "$repo"
 export CUDA_HOME="${CUDA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v nvcc)")")")}"
 export MAX_JOBS="${MAX_JOBS:-4}" TORCH_CUDA_ARCH_LIST=12.0 JOYOMNI_OPS_CUDA_ARCHS=120a
 python -m pip install -U pip 'setuptools<82' wheel
 python -m pip install -r deploy/requirements.txt
 mkdir -p deploy/tmp deploy/deps/checkpoints
 checkout https://github.com/NVIDIA/cutlass.git deploy/tmp/cutlass dcf215af
 JOYOMNI_OPS_CUTLASS_DIR="$PWD/deploy/tmp/cutlass" python -m pip install --no-build-isolation ./deploy/joyomni_ops
 checkout https://github.com/thu-ml/SageAttention.git deploy/tmp/SageAttention d1a57a546c3d395b1ffcbeecc66d81db76f3b4b5
 (cd deploy/tmp/SageAttention
 git apply --reverse --check ../../sageattention-cudagraph-stream.patch 2>/dev/null || git apply ../../sageattention-cudagraph-stream.patch
 EXT_PARALLEL=2 NVCC_APPEND_FLAGS='--threads 2' python setup.py install)
 python -c 'import joyomni_ops, sageattention, torch; assert torch.cuda.is_available()'
 hf download jdopensource/JoyAI-Video-Edit --local-dir deploy/deps/checkpoints/JoyAI-Video-Edit --include 'dit/joyai_video_edit_dit_1101_face++.pth' 'vae/*'
 hf download XiaomiMiMo/MiMo-VL-7B-RL-2508 --local-dir deploy/deps/checkpoints/MiMo-VL-7B-RL-2508
 echo "Ready. Run bash loom.sh run in $base"
 ;;
 run)
 [[ -x "$envdir/bin/python" ]] || { echo 'Run bash loom.sh setup first.'; exit 1; }
 source "$(conda info --base)/etc/profile.d/conda.sh"
 conda activate "$envdir"
 bash start-joyai.sh "$repo" & gpu=$!
 LOOM_GPU=1 node server.mjs & web=$!
 trap 'kill "$gpu" "$web" 2>/dev/null || true' EXIT
 wait -n "$gpu" "$web"
 ;;
 *) echo 'Usage: bash loom.sh check|setup|run'; exit 2;;
esac
