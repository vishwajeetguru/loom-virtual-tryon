"""Install the LOOM UI into a new personal, private ZeroGPU duplicate only."""
import argparse
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parent
SOURCE = "wxDai/joyai-video-edit"
REV = "51943ba45f8245af8cc000f7f9d497023079c210"
ZERO = "zero-a10g"  # HF hardware identifier, not an A10G rental
VARIABLES = {"JOYOMNI_PE_BACKEND": "none", "JOYOMNI_SPACES_DURATION": "30",
             "JOYOMNI_GPU_SIZE": "xlarge", "JOYOMNI_RECORD_DIR": ""}

def build():
    subprocess.run(["node", "build.mjs", "--zerogpu"], cwd=ROOT, check=True)
    html = (ROOT.parent / "loom-zero.html").read_bytes()
    for marker in [b'"zeroTrial":true', b'/mint/', b'forest', b'coast', b'clay', b'bomber', b'lease_left']:
        if marker not in html:
            raise ValueError("Incomplete trial build")
    return html

def install(api, html):
    me = api.whoami()
    if me.get("type") != "user" or me.get("isPro") is not False:
        raise RuntimeError("Cannot confirm a personal Free account. No deployment.")
    target = me["name"] + "/loom-tryon-zero"
    if api.repo_exists(target, repo_type="space"):
        raise RuntimeError("Target already exists. No changes made.")
    if api.space_info(SOURCE).sha != REV:
        raise RuntimeError("Upstream changed. Review the new engine revision first.")
    api.duplicate_repo(from_id=SOURCE, to_id=target, repo_type="space", private=True,
                       space_hardware=ZERO, exist_ok=False,
                       space_variables=[dict(key=k,value=v) for k,v in VARIABLES.items()])
    for _ in range(30):
        info = api.space_info(target)
        runtime = api.get_space_runtime(target)
        if info.private is not True or info.sha != REV:
            raise RuntimeError("Unexpected duplicate. Check private Space settings before continuing.")
        if (runtime.requested_hardware or runtime.hardware) == ZERO:
            break
        time.sleep(2)
    else:
        raise RuntimeError("ZeroGPU not confirmed. No alternate hardware requested.")
    api.upload_file(repo_id=target, repo_type="space", path_in_repo="static/index.html",
                    path_or_fileobj=html, parent_commit=info.sha,
                    commit_message="Run LOOM on the native JoyAI ZeroGPU worker")
    print("Build requested. Check logs before testing: https://huggingface.co/spaces/" + target)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--create-private-free-space", action="store_true")
    args = parser.parse_args()
    page = build()
    if args.create_private_free_space:
        from huggingface_hub import HfApi
        install(HfApi(endpoint="https://huggingface.co", token=True), page)
    else:
        print("Built local UI only. No network request, deployment or GPU usage.")
