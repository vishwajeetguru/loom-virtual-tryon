// Run from the repository root with @napi-rs/canvas installed.
const {createCanvas,loadImage}=require('@napi-rs/canvas'),fs=require('node:fs')
const assert=require('node:assert/strict')
const viewCanvas=createCanvas(900,900)
const document={createElement:()=>createCanvas(1,1),getElementById:id=>id==='view'?viewCanvas:{}},location={search:''}
const js=fs.readFileSync('docs/studio.js','utf8')
const run=new Function('document','location','createCanvas','loadImage','fs','assert','products','target',
 js.slice(0,js.indexOf('new ResizeObserver'))+'\nreturn ('+review.toString()+')()')
async function review(){
 stockPortrait=true;source=model=await loadImage('docs/model.jpg')
 const out=sheet(1200,1740),o=out.getContext('2d')
 const at=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data)
 ctx.drawImage(model,0,0)
 const originalFace=at(451,122),palette=new Set()
 for(const [i,p] of products.entries()){
  selected={dataset:{kind:p.kind,sku:p.id}};shirt=await loadImage('docs/'+p.image)
  render()
  assert(activeMask)
  assert.deepEqual(at(451,122),originalFace)
  const color=at(430,477)
  palette.add(color.join())
  for(const [x,y] of [[380,770],[455,782],[520,770],[297,333],[615,331]]){
   assert(layerCtx.getImageData(x,y,1,1).data[3]>165,p.id+' coverage at '+x+','+y)
  }
  for(const x of [243,659]){
   assert.equal(layerCtx.getImageData(x,737,1,1).data[3]>100,p.kind==='jacket')
   assert.equal(layerCtx.getImageData(x,823,1,1).data[3],0)
  }
  const x=i%2*600,y=Math.floor(i/2)*870
  o.drawImage(view,125,0,650,850,x,y,600,785)
  o.fillStyle='#f7f5ef';o.fillRect(x,y+785,600,85)
  o.fillStyle='#18372d';o.font='30px Georgia';o.fillText(p.name,x+32,y+836)
  o.drawImage(shirt,x+496,y+791,72,72)
  original=true;render();assert.notDeepEqual(at(430,477),color);original=false
  console.log('PASS',p.id,'face, shoulders, hem, cuffs, hands and compare')
 }
 assert.equal(palette.size,4)
 for(mode of ['photo','live'])assert(!calibrated())
 if(target)fs.writeFileSync(target,out.toBuffer('image/jpeg',96))
}
run(document,location,createCanvas,loadImage,fs,assert,require('./docs/catalog.json').products,process.argv[2]).catch(e=>{console.error(e);process.exitCode=1})
