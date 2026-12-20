# LOOM | Self-hosted video fitting room

[Open Live Fabric](https://vishwajeetguru.github.io/loom-virtual-tryon/)

GitHub Pages runs Live Fabric by default. MediaPipe classifies clothing on your device. LOOM maps colour and textile samples onto those pixels, keeping the current shirt shape and its shadows. This can also affect trousers or other garments. Adjust Hem limit to protect the lower frame. The local model and runtime download from Google and jsDelivr. This mode needs no API key or server. Select AR overlay for the older geometry preview. Live AI uses your own JoyAI-Video-Edit worker. There is no public demo iframe, external inference API or subscription. The GPU service is separate from GitHub Pages. This is a single-user workstation setup. The model is upstream JoyAI, not a newly trained model. Results may change logos, faces, details and proportions.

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

## Camera and bomber

Live Fabric uses the same captured frame for recognition and display. The torso axis follows multiple scanlines and a moving average reduces light flicker. Choose Bomber for the built-in leather jacket. This uses an AI-generated garment photograph, a pose-driven body and sleeve projection and segmentation for visibility. It is an approximation for front-facing views, not a measurement or a generative wardrobe change. Crossed wrists, fast motion and loose originals may produce artifacts. Uploaded garments still use the fabric sample mode. Run node camera-test.mjs for simulated arm movement, face protection and tracking loss.

## Verification

Run `python gateway_test.py` with Python and websockets 16 installed. It starts a temporary loopback worker, tests model readiness, rejects unrelated browser origins, and exercises bidirectional binary and control frames. It does not test inference. For UI tests, run node build.mjs, start node server.mjs in a second terminal, and run python tests.py with Python Playwright and Chromium installed. CHROME can specify the browser executable. These tests use synthetic camera and GPU data.

## Catalog and embedding

Edit docs/catalog.json and add top images to docs/. GitHub Pages publishes that directory from main. The static widget supports AR preview via docs/shop.html. Load widget.js and call LoomTryOn.open('forest') from your store. The optional Node server supplies GET /api/v1/products. The loopback GPU gateway is for private testing. A public multi-customer deployment needs its own authenticated hosting, session limits and privacy review.
