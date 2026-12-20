import fs from 'node:fs/promises'
const root='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/'
for(const asset of ['vision_bundle.mjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm','wasm/vision_wasm_nosimd_internal.js','wasm/vision_wasm_nosimd_internal.wasm','pose.task']){
 const response=await fetch(asset==='pose.task'?'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task':root+asset)
 if(!response.ok)throw Error(asset+' '+response.status)
 await fs.writeFile('docs/'+asset.split('/').pop(),new Uint8Array(await response.arrayBuffer()))
}
const file='docs/catalog.json'
await fs.writeFile(file,JSON.stringify({...JSON.parse(await fs.readFile(file)),localPose:true},null,2))
