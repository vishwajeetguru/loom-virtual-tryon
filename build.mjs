import fs from 'node:fs'
const file=f=>fs.readFileSync('docs/'+f)
const data=f=>'data:image/'+(f.endsWith('jpg')?'jpeg':f.split('.').pop())+';base64,'+file(f).toString('base64')
const cfg=JSON.parse(file('catalog.json'))
const trial=process.argv.includes('--zerogpu')
cfg.zeroTrial=trial
cfg.stockPortrait=true
cfg.model=data('model.jpg')
cfg.joy=false; cfg.localPose=false
for(const product of cfg.products)product.image=data(product.image)
let html=file('index.html').toString()
if(trial)html=html.replace('LOOM 09','LOOM · GPU trial').replace('JoyAI · Live outfit change','Live outfit change · ZeroGPU').replace('GPU setup instructions ↗','LOOM project ↗').replace('JoyAI sends images to your server only after confirmation.', 'AI mode sends the camera and top to this private Hugging Face Space after confirmation.')
if(!html.includes('studio.js?v=90'))throw Error('Missing studio script')
fs.writeFileSync(trial?'../loom-zero.html':'../Loom-TryOn.html',html.replace('<script src="studio.js?v=90"></script>',()=>'<script>window.catalog='+JSON.stringify(cfg).replaceAll('<','\\u003c')+';\n'+file('studio.js')+'</script>'))
