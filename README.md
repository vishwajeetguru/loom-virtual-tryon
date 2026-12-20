# Loom • Virtual fitting room
 
[Open live fitting room](https://vishwajeetguru.github.io/loom-virtual-tryon/) · [Test store widget](https://vishwajeetguru.github.io/loom-virtual-tryon/shop.html)

GitHub Pages automatically publishes the docs directory on main. Use the static catalog at docs/catalog.json. The optional Node API and JoyAI GPU service require separate hosting. Leave joy disabled on Pages.


## Real-Time Outfit Change

[Launch JoyAI from LOOM](https://vishwajeetguru.github.io/loom-virtual-tryon/?mode=joy). The public site embeds the upstream Hugging Face Space only on explicit load. Camera and GPU sessions belong to that service. Click Copy prompt and optionally Save reference, then load the demo, choose EN, attach the reference with +, paste and submit. The cross-origin demo cannot read the local catalog or camera. Close removes its iframe. Availability, terms, accounts and limits are controlled by the Space operator. Do not rely on it for a customer deployment.

## पहले इसे चलाएँ

Node.js 22 या नया इन्स्टॉल करें। Windows पर Start-Windows.bat खोलें। दूसरे सिस्टम पर इस फोल्डर में `node server.mjs` चलाएँ और http://127.0.0.1:3000 खोलें। npm install की जरूरत नहीं है।

My photo या AR camera चुनें। सामने से खड़े हों, दोनों कंधे और कमर दिखाएँ। Add your own top में पारदर्शी PNG डालें। Body tracking अपने आप शुरू होगी। जरूरत हो तो कपड़े को खींचकर सही जगह रखें और Width, Length, Angle बदलें। Save look से फोटो डाउनलोड होगी। Stop camera से कैमरा बंद होगा।

## What runs locally

Lite 02 is a front-facing AR approximation for short sleeves. It uses a textured mesh and estimated forearm occlusion. It cannot infer true sizes, replace existing clothing, reconstruct hidden areas, or simulate real fabric. Hands, hair, and turns can cause artifacts. White background removal is a simple edge flood fill. Use transparent PNGs for white clothing. Demo pictures are generated examples. Tracking is optional and runs in the browser, with a model and JS/WASM downloaded from Google and jsDelivr. Manual controls work without those downloads. The Node service only serves files. It does not accept photos or create accounts.

To serve tracking dependencies yourself, run `node vendor.mjs` with internet access before deployment. This optional download script enables localPose in docs/catalog.json after all downloads complete. Test this on the target browser and review upstream license and notice requirements before redistribution. To rebuild the standalone demo run `node build.mjs`. It writes ../Loom-TryOn.html with remote tracking dependencies and no GPU mode.

## Add your brand

Change brand and products in docs/catalog.json. Use unique IDs and simple filenames. Place cropped transparent PNG or WebP files in public. The first item is the default. Keep catalog data public. GET /api/v1/products returns the catalog with relative image paths. GET /api/v1/health returns {"ok":true}. The catalog API does not render images. Rendering takes place in the widget or through the optional GPU stream.

Open /shop.html for a working example. On your product page use your HTTPS origin and product ID.

```html
<script src="https://fit.example.com/widget.js"></script>
<button onclick="LoomTryOn.open('forest')">Try on</button>
```

Or embed directly with an iframe src of https://fit.example.com/?embed=1&sku=forest and allow="camera". Permit the fitting room origin in the parent camera Permissions-Policy and frame-src settings. A phone needs HTTPS on a deployed domain. For WordPress enqueue widget.js and call the same open function from the product button. No secret key belongs in browser code.

## Host

Run `docker build -t loom .` and `docker run --rm -p 127.0.0.1:3000:3000 loom`. Put an HTTPS reverse proxy in front of port 3000. Limit embedding to your shop origins with CSP frame-ancestors. Keep only public assets in docs/.

## Optional GPU experiment

Follow https://github.com/jd-opensource/JoyAI-Video-Edit/blob/main/DEPLOYMENT.md to install the separate CUDA server and checkpoints. None are bundled. After installing the upstream dependencies and checkpoints, activate the JoyAI environment and run `bash start-joyai.sh /path/to/JoyAI-Video-Edit` for the RTX 5090 configuration. The upstream launch script enables recordings by default. The LOOM launcher omits --record-dir and binds to loopback. Verify /health and recording settings before use. Keep port 8080 private. Proxy WebSocket /ws on the fitting room domain to the GPU service. Example Nginx fragment inside an authenticated HTTPS server with origin checks and session limits configured separately:

```
location /ws {
    proxy_pass http://127.0.0.1:8080/ws;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 180s;
}
location / { proxy_pass http://127.0.0.1:3000; }
```

Set "joy": true at the top level in docs/catalog.json. Reload, start AR camera, then Start server AI and consent. The client sends a reference JPEG and camera frames to your server. Stop server AI ends transmission. Check upstream recording, logs, data retention, model terms, user consent and GPU capacity before customer use. Do not expose the demo server directly. Verify session_granted, start, started, frame_meta, JPEG output, ack and stop against your exact upstream revision. Only the simulated protocol was tested. The upstream editor may change identity or garment details. No quality or latency guarantee.

## Tests

Build the standalone file first. With the local server running, Python Playwright and Chromium installed, run `python tests.py`. Set CHROME to the browser executable if needed. Tests use a fake camera and mock GPU socket. Real hardware, tracking downloads, Docker, Windows launcher and production deployment require separate validation.
