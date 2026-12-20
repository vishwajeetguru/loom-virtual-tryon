# LOOM | Self-hosted video fitting room

[Open LOOM](https://vishwajeetguru.github.io/loom-virtual-tryon/)

Drop, paste or choose a front-facing photograph of one shirt. Use a transparent PNG or a plain background contrasting with the garment. The first valid upload from the model view requests camera access. In My photo, the new garment is applied to the selected photo. Live camera users can change garments without restarting the camera. Use Show original to compare.

The browser downloads MediaPipe models, estimates garment bounds, and tracks shoulders, arms, lighting and the visible shirt. A segmented texture transfer preserves the worn shirt’s shape. For detected long sleeves with clear side gaps, LOOM uses a sleeve projection. Crossed arms, loose clothing, white-on-white garments and large differences in shape can produce errors. This is a visual approximation. The default preview uses no server inference. Starting JoyAI explicitly sends the camera and selected garment to your paired server. Generative video requires the optional separate worker below.

## Run your own GPU

Target profile: Linux x86-64 with an NVIDIA RTX 5090 (32 GB), compatible driver, CUDA 12.8 toolkit with nvcc, Git, Conda, Python build tools, C++ compiler, Node.js 22+ and disk space for large model weights and CUDA builds. The setup checks the first GPU for compute capability 12.0 and at least 30,000 MiB VRAM. The setup and inference still need validation on that hardware. No paid API key is required. Hardware, power and hosting have separate costs.

Run these on your GPU machine. Setup creates a private Conda environment, builds SageAttention and JoyOmni CUDA operators and downloads JoyAI and MiMo weights. Read [upstream deployment notes](https://github.com/jd-opensource/JoyAI-Video-Edit/blob/main/DEPLOYMENT.md) and review model licenses before commercial use.

```bash
git clone https://github.com/vishwajeetguru/loom-virtual-tryon.git
cd loom-virtual-tryon
bash loom.sh check
bash loom.sh setup
bash loom.sh run
```

On subsequent launches only run the last command. LOOM_HOME defaults to ~/.local/share/loom-joyai. The server uses loopback ports 3000 (studio) and 8080 (worker). For a remote machine, forward the studio port from your own computer with `ssh -N -L 3000:127.0.0.1:3000 user@your-gpu-host`. Keep both ports private. Use [the local fitting room](http://127.0.0.1:3000/) in the browser on your computer.

1. Choose a garment or upload a tightly cropped transparent front view of a top.
2. Click Check GPU after model warmup. Only a loaded worker enables Start AI outfit change.
3. Start AI outfit change and allow the camera. Keep your upper body visible. LOOM sends camera frames and a product reference directly through your local server. The launcher omits the worker's optional recording flag.
4. Select another garment to restart the model session using the same camera. Stop AI & camera ends both. Save look writes a local JPEG.
5. Stop the worker and gateway with Ctrl+C. Use git pull --ff-only to receive further code updates.

The AR camera estimates movement with MediaPipe, a mesh and arm landmarks. It cannot replace the original clothes. Tracking downloads browser components from jsDelivr and Google. For local tracking assets run node vendor.mjs before launching. AI mode on localhost does not require AR tracking.

### Connect the GitHub Pages studio to a private GPU

For one owner testing from the Pages URL, run the updated gateway on your GPU machine after setup. The default SSH method above still works without a domain. For direct pairing you need a domain pointing at the GPU machine and a TLS reverse proxy. Set the following in the launch shell, substituting your own host.

```bash
export LOOM_PUBLIC_HOST=gpu.example.com
export LOOM_STUDIO_ORIGIN=https://vishwajeetguru.github.io
export LOOM_PAIR_KEY="$(openssl rand -hex 32)"
printf 'Private key for this launch: %s\n' "$LOOM_PAIR_KEY"
bash loom.sh run
```

Example Caddyfile for the same host, using the default gateway port. Only expose the proxy on HTTPS. Keep ports 3000 and 8080 on loopback. Do not log Authorization or Sec-WebSocket-Protocol headers.

```caddyfile
gpu.example.com {
    @loom path /api/v1/health /ws
    handle @loom {
        reverse_proxy 127.0.0.1:3000 {
            header_up Host gpu.example.com
            header_up X-Forwarded-Proto https
        }
    }
    handle {
        respond 404
    }
}
```

Open **JoyAI · Live outfit change** on [LOOM](https://vishwajeetguru.github.io/loom-virtual-tryon/?v=90). Enter the HTTPS server origin and private key. Check GPU, select the garment, then start AI and approve camera transmission. Only pair with your own server. Never commit or share the key. The web app holds it in the page for the session. Reload to clear it and restart with a fresh key to revoke access. This is a private operator workflow. For a public store use authenticated customer sessions and limits on a separate backend. Do not distribute the operator key to shoppers.

The client passes the selected garment image as ref_image, requires a positive reference acknowledgement before starting camera uploads and keeps streaming across JoyAI KV resets. The model can change colors, prints, logos or details. Verify real garments on your GPU before using product previews commercially. Run node joy-test.mjs and python gateway_test.py for simulated protocol tests. They do not perform model inference.

## Camera and bomber

Live Fabric uses the same captured frame for recognition and display. The torso axis follows multiple scanlines and a moving average reduces light flicker. Choose Bomber for the built-in leather jacket. This uses an AI-generated garment photograph, a pose-driven body and sleeve projection and segmentation for visibility. It is an approximation for front-facing views, not a measurement or a generative wardrobe change. Crossed wrists, fast motion and loose originals may produce artifacts. Uploaded garments are classified from their silhouette. Run node camera-test.mjs for simulated arm movement, face protection and tracking loss.

## Verification

Run `python gateway_test.py` with Python and websockets 16 installed. It starts a temporary loopback worker, tests model readiness, rejects unrelated browser origins, and exercises bidirectional binary and control frames. It does not test inference. For UI tests, run node build.mjs, start node server.mjs in a second terminal, and run python tests.py with Python Playwright and Chromium installed. CHROME can specify the browser executable. These tests use synthetic camera and GPU data.

## Catalog and embedding

Edit docs/catalog.json and add top images to docs/. GitHub Pages publishes that directory from main. The static widget supports AR preview via docs/shop.html. Load widget.js and call LoomTryOn.open('forest') from your store. The optional Node server supplies GET /api/v1/products. The loopback GPU gateway is for private testing. A public multi-customer deployment needs its own authenticated hosting, session limits and privacy review.

### Model portrait calibration

The built-in portrait uses a measured 900 × 900 garment mask and pose anchors, with a small neckline extension for Forest and Coast sampled from the neck. All four products are rendered at runtime using the catalog images. The fixed anchors are disabled for My photo and Live camera. Replace the portrait via a custom catalog model URL to use automatic detection. The bundled portrait coordinates must be changed if replacing model.jpg in place.

Run `node camera-test.mjs` for simulated motion. With @napi-rs/canvas installed, run `node fit-test.cjs review.jpg` for coverage checks and a four-product review sheet. These tests do not establish camera tracking quality, garment size or physical fit.

## Private ZeroGPU trial

This branch builds the LOOM interface and all four products into the same Space as the [JoyAI team's streaming implementation](https://huggingface.co/spaces/wxDai/joyai-video-edit). No rental server, remote pairing key or separate paid model endpoint is used for this build. It requires an eligible verified personal Free account older than 30 days, available ZeroGPU capacity and daily quota. Review [current hosting rules](https://huggingface.co/docs/hub/spaces-zerogpu) first. Never choose paid hardware for this test.

1. Run `python zero_trial.py` for a local build only with Node 22+ and Python 3.10+. The output is ../loom-zero.html. Opening the file locally does not run inference.
2. On a trusted machine with the current huggingface_hub package supporting HfApi.duplicate_repo, use `hf auth login` locally with permission to create a private Space. Keep credentials out of GitHub, chat and the deployed Space.
3. On an eligible Free account only, run `python zero_trial.py --create-private-free-space`. This requests a new private loom-tryon-zero duplicate pinned to the reviewed source revision. It installs LOOM as static/index.html on the Space. Paid hardware is never requested. If blocked by eligibility, quota, source changes or a build error, check the Space before retrying. The script will not overwrite an existing Space.
4. Check the build logs and open the resulting Space. Pick a product and start AI outfit change. The first GPU request follows confirmation. Start with Coast shirt, then switch to Bomber while the same GPU session remains active. The target session is 30 seconds on xlarge, consuming up to 60 seconds of daily quota. Inference receives video and garment data. The launcher sets JOYOMNI_RECORD_DIR to empty and prompt enhancement to none. Only use consenting test subjects.

The trial uses a same-origin quota ticket, WebSocket JPEGs and fresh reference conditioning for each change. The standard Pages URL remains a browser preview. Tests with simulated GPU messages and mock deployments are not evidence of completed GPU inference. Run node joy-test.mjs and python zero_test.py for those tests. Check collar, print, zipper, cuffs, crossed hands, side turns and face stability on actual model output before any purchase.
