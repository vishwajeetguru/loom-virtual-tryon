// Headless motion regression for the same garment math used by the browser.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const js=fs.readFileSync(new URL('./docs/studio.js',import.meta.url),'utf8')
const W=384,H=288,mask=new Uint8Array(W*H).fill(4)
const poses=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}))
const place=(i,x,y)=>poses[i]={x:x/W,y:y/H,visibility:1}
place(11,137,88);place(12,247,88);place(13,120,166);place(14,264,166)
place(15,119,232);place(16,264,232);place(19,119,251);place(20,264,251)
place(23,144,228);place(24,240,228)
const context={calibrated:()=>false,selected:null,performance,mode:'live',segmentInput:{},tracker:{detect:()=>({landmarks:[poses]})},previousBounds:null,stableBody:null}
vm.createContext(context)
vm.runInContext(js.slice(js.indexOf('const clamp='),js.indexOf('let cloth,textureSource'))+js.slice(js.indexOf('function bodyAxis'),js.indexOf('function dyeFabric')),context)
const tex=new Uint8ClampedArray(600*600*4).fill(100)
const pix=new Uint8ClampedArray(W*H*4)
const draw=()=>{
 pix.fill(165)
 vm.runInContext('poseTime=-Infinity',context)
 const shape=context.coatGeometry(W,H)
 if(shape)context.jacketPixels({data:pix},tex,W,H,mask,shape,165,null)
 return shape
}
const alpha=(x,y)=>pix[(y*W+x)*4+3]
assert(draw());assert(alpha(192,141));assert(alpha(119,211));assert(!alpha(192,12))
for(let i=1;i<=15;i++){
 place(15,119-i*5,232-i*6)
 draw()
}
assert(!alpha(119,211));assert(alpha(64,148))
mask[148*W+64]=3;draw();assert(!alpha(64,148),'Protect the face when an arm crosses it')
poses[11].visibility=0;assert.equal(draw(),null)
const body=new Uint8Array(W*H)
for(let y=65;y<229;y++)body.fill(4,y*W+129,y*W+255)
for(let i=0;i<20;i++){
 const axis=context.bodyAxis(body,W,H,65,229,129,255)
 assert(Math.abs(axis[0]-192)<2)
}
console.log('PASS: straight and bent sleeves, face, pose loss, stable centre')
const product=new Uint8ClampedArray(600*600*4)
for(let y=0;y<600;y++)for(let x=0;x<600;x++){
 const i=4*(600*y+x)
 if(y<205||x>=110&&x<490){
  product[i]=Math.abs(x-300)<20?230:60;product[i+1]=60;product[i+2]=70;product[i+3]=255
 }
}
context.product=product
vm.runInContext('panel=analyseTop(product)',context)
assert.equal(context.analyseTop(product).long,false)
for(let i=0;i<12;i++){
 const left=100+i*2
 const garment=new Uint8Array(W*H)
 for(let y=60;y<226;y++)garment.fill(4,y*W+left,y*W+left+142)
 garment[92*W+left+71]=2
 pix.fill(165)
 context.fitTop({data:pix},product,W,H,garment,[left+71,142,0],null,60,226,165,226)
 assert.equal(alpha(left+71,92),0)
 assert.equal(alpha(left-3,110),0)
 assert.equal(alpha(left+71,130),255)
 assert.equal(pix[4*(130*W+left+71)],230,'placket follows the torso')
}
console.log('PASS: twelve moving shirt frames, centre print, skin and room protection')
const events={},elements={},log=[]
const ui=id=>elements[id]??={classList:{add(){},remove(){}},children:[],setAttribute(){}}
const dropTest={window:{addEventListener:(name,f)=>events[name]=f},document:{body:ui('body')},$:ui,
 URL:{createObjectURL:()=> 'blob:local',revokeObjectURL:()=>{}},image:async()=>({}),cutout:()=>({toDataURL:()=> 'sample'}),
 stopAI(){},compare(){log.push('fitted')},startCamera(){log.push('camera');dropTest.mode='live'},
 mode:'demo',ai:null,shirt:null,selected:null,lastFabric:0,poseTime:0,frameTime:0}
vm.createContext(dropTest)
vm.runInContext(js.slice(js.indexOf('let intake='),js.indexOf('async function init()'))+'\nloaded=true',dropTest)
const drop=async type=>{
 events.drop({preventDefault(){},dataTransfer:{files:[{type,size:3000}]}})
 await new Promise(resolve=>setImmediate(resolve))
}
await drop('text/html');assert.equal(log.length,0)
await drop('image/png');await drop('image/jpeg')
assert.deepEqual(log,['fitted','camera','fitted'])
console.log('PASS: invalid drop blocked, first garment requests camera, second reuses it')
