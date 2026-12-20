import fs from 'node:fs'
const file=f=>fs.readFileSync('docs/'+f)
const data=f=>'data:image/'+(f.endsWith('jpg')?'jpeg':f.split('.').pop())+';base64,'+file(f).toString('base64')
const cfg=JSON.parse(file('catalog.json'))
cfg.stockPortrait=true
cfg.model=data('model.jpg')
cfg.joy=false; cfg.localPose=false
for(const product of cfg.products)product.image=data(product.image)
fs.writeFileSync('../Loom-TryOn.html',file('index.html').toString().replace('<script src="studio.js?v=90"></script>',()=>'<script>window.catalog='+JSON.stringify(cfg).replaceAll('<','\\u003c')+';\n'+file('studio.js')+'</script>'))
