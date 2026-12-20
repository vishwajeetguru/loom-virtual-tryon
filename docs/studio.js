'use strict'
const $=id=>document.getElementById(id), view=$('view'), ctx=view.getContext('2d'),cam=$('cam'),params=new URLSearchParams(location.search)
const note=t=>{$('note').textContent=t}
if(params.has('embed'))document.body.classList.add('embed')
let mode='demo',model,source,shirt,original=false,tracker,previous=-1,stream,request=0,selected,ai=null
function image(url){return new Promise((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=()=>fail(Error('Invalid image'));img.src=url})}
function sheet(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function cutout(img){
 const scale=Math.min(1,1200/Math.max(img.width,img.height)),c=sheet(img.width*scale,img.height*scale),{width:w,height:h}=c,g=c.getContext('2d')
 g.drawImage(img,0,0,w,h)
 const pixels=g.getImageData(0,0,w,h),d=pixels.data
 const corners=[0,w-1,w*h-1,w*(h-1)].filter(i=>d[i*4+3]>240)
 if(corners.length===4){
  const bg=[0,1,2].map(c=>corners.map(i=>d[i*4+c]).sort((a,b)=>a-b)[1])
  const delta=i=>Math.max(Math.abs(d[i*4]-bg[0]),Math.abs(d[i*4+1]-bg[1]),Math.abs(d[i*4+2]-bg[2]))
  if(corners.filter(i=>delta(i)<39).length<3)throw Error('Use a single top against a plain, contrasting background.')
  const queue=new Int32Array(w*h);let tail=0
  function push(i){const k=i*4;if(d[k+3]&&delta(i)<24){d[k+3]=0;queue[tail++]=i}}
  for(let i=0;i<w;i++){push(i);push(w*(h-1)+i)}
  for(let i=0;i<h;i++){push(w*i);push(w*i+w-1)}
  for(let j=0;j<tail;j++){const i=queue[j];if(i%w)push(i-1);if(i%w<w-1)push(i+1);if(i>=w)push(i-w);if(i<w*(h-1))push(i+w)}
  g.putImageData(pixels,0,0)
 }
 let x=w,y=h,r=0,b=0
 for(let i=0;i<w*h;i++)if(d[i*4+3]>100){const u=i%w,v=Math.floor(i/w);x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v)}
 if(r-x<24||b-y<24)throw Error('Use a transparent PNG for a light garment.')
 const out=sheet(r-x+1,b-y+1);out.getContext('2d').drawImage(c,-x,-y);return out
}
function box(){
 const w=source.videoWidth||source.width,h=source.videoHeight||source.height
 const s=mode==='demo'?Math.min(view.height/h,view.width/w*1.52):mode==='live'?Math.min(view.height/h,view.width/w*1.25):Math.min(view.width/w,view.height/h)
 return {x:(view.width-w*s)/2,y:(view.height-h*s)/2,w:w*s,h:h*s}
}
// A small texture mesh rendered in shoulder space, with camera-space visibility.
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v))
const smooth=v=>{v=clamp(v);return v*v*(3-2*v)}
let cloth,textureSource
// Mark the exterior before filling it. Carry real cloth pixels into the edge
// so both bilinear sampling and shoulder warps stay clear of the white matte.
function extendMaterial(tex,bomber){
 const count=600*600,valid=new Uint8Array(count),queue=new Int32Array(count)
 let end=0
 for(let i=0;i<count;i++){
  const k=i*4
  valid[i]=tex[k+3]>=250&&(!bomber||Math.min(tex[k],tex[k+1],tex[k+2])<195)?1:0
 }
 const filled=new Uint8Array(count)
 for(let i=0;i<count;i++){
  if(!valid[i])continue
  const x=i%600
  if(x<5||x>594||i<3000||i>=count-3000)continue
  if(!valid[i-5]||!valid[i+5]||!valid[i-3000]||!valid[i+3000]||
     !valid[i-1803]||!valid[i-1797]||!valid[i+1803]||!valid[i+1797])continue
  filled[i]=1;queue[end++]=i
 }
 function spread(to,from){
  if(filled[to])return
  filled[to]=1;queue[end++]=to
  const k=to*4,j=from*4
  tex[k]=tex[j];tex[k+1]=tex[j+1];tex[k+2]=tex[j+2]
  tex[k+3]=255
 }
 for(let i=0;i<end;i++){
  const n=queue[i]
  if(n%600)spread(n-1,n)
  if(n%600!==599)spread(n+1,n)
  if(n>=600)spread(n-600,n)
  if(n<count-600)spread(n+600,n)
 }
}
function texture(){
 if(textureSource===shirt)return cloth
 const c=sheet(600,600),g=c.getContext('2d')
 g.drawImage(shirt,0,0,600,600)
 const image=g.getImageData(0,0,600,600).data
 panel=analyseTop(image)
 extendMaterial(image,selected?.dataset.kind==='jacket')
 textureSource=shirt;cloth=image;return image
}
// On-device clothing segmentation. No camera data leaves the browser.
let segmenter,loadingFabric=false,lastFabric=-Infinity,cacheKey=null,previousBounds,frameTime=0
const segmentInput=sheet(1,1),segCtx=segmentInput.getContext('2d',{willReadFrequently:true})
const fabricLayer=sheet(1,1),layerCtx=fabricLayer.getContext('2d')
let previousLight=null,previousCap=null,stableBody=null
const synced=sheet(1,1),snapCtx=synced.getContext("2d")
let maskData,maskWidth,maskHeight,activeMask=false
const sayFabric=t=>{if($('fabricState').textContent!==t)$('fabricState').textContent=t}
function invalidateFabric(){
 cacheKey=null;coatPose=null;poseTime=-Infinity;previousLight=previousCap=stableBody=null;previousBounds=null;activeMask=false;lastFabric=-Infinity;frameTime=0
}
async function prepareFabric(){
 if(segmenter||loadingFabric)return
 loadingFabric=true;$('retry').hidden=true;sayFabric('Loading clothing recognition on this device…')
 try{
  const root='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304'
  const {FilesetResolver,ImageSegmenter}=await import(root+'/vision_bundle.mjs')
  const files=await FilesetResolver.forVisionTasks(root+'/wasm')
  const modelAssetPath='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite'
  const config={baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false}
  segmenter=await ImageSegmenter.createFromOptions(files,config)
  invalidateFabric();render()
 }catch(e){console.warn('Clothing model',e);$('retry').hidden=false;sayFabric('Model unavailable. Check internet access, then retry.')}
 finally{loadingFabric=false}
}
$('retry').onclick=()=>{segmenter?.close();segmenter=null;prepareFabric();prepareCoat()}
// Known coordinates on the bundled 900px portrait. Only replace detection,
// never the garment renderer. Other portraits must be measured independently.
let stockPortrait=false,stockMask
function calibrated(){return stockPortrait&&mode==='demo'&&source===model}
function portraitMask(){
 if(stockMask)return stockMask
 const c=sheet(900,900),g=c.getContext('2d')
 g.fillStyle='red'
 g.beginPath()
 g.moveTo(394,237)
 g.bezierCurveTo(388,290,509,296,516,235)
 g.bezierCurveTo(547,248,601,280,629,298)
 g.bezierCurveTo(653,335,661,417,678,464)
 g.quadraticCurveTo(644,486,586,484)
 g.lineTo(584,473)
 g.bezierCurveTo(584,552,596,602,610,761)
 g.bezierCurveTo(582,790,319,795,287,771)
 g.bezierCurveTo(298,696,329,547,324,473)
 g.lineTo(320,484)
 g.quadraticCurveTo(265,482,232,462)
 g.bezierCurveTo(250,409,259,329,284,303)
 g.lineTo(394,237)
 g.fill()
 const d=g.getImageData(0,0,900,900).data
 stockMask=new Uint8Array(900*900)
 for(let i=0;i<stockMask.length;i++){
  const k=i*4,x=i%900,y=Math.floor(i/900)
  const inside=d[k+3]>100
  stockMask[i]=inside?4:y>440&&y<808&&x>215&&x<686?2:0
 }
 return stockMask
}
function portraitPoints(){
 const p=Array.from({length:33},()=>({x:0,y:0,visibility:0}))
 for(const [i,x,y] of [[11,305,320],[12,602,320],[13,260,537],[14,645,536],[15,243,758],[16,659,758],[19,263,858],[20,638,858],[23,343,688],[24,555,688]])
  p[i]={x:x/900,y:y/900,visibility:1}
 return p
}
function captureMask(w,h){
 const size=Math.min(1,(mode==='live'?432:calibrated()?900:760)/Math.max(w,h))
 const sw=Math.max(1,Math.round(w*size)),sh=Math.max(1,Math.round(h*size))
 if(segmentInput.width!==sw||segmentInput.height!==sh){segmentInput.width=sw;segmentInput.height=sh}
 if(mode==='live'){
  if(synced.width!==w||synced.height!==h){synced.width=w;synced.height=h}
  snapCtx.drawImage(source,0,0,w,h)
 }
 segCtx.save()
 if(mode==='live'){segCtx.translate(sw,0);segCtx.scale(-1,1)}
 segCtx.drawImage(mode==="live"?synced:source,0,0,sw,sh);segCtx.restore()
 if(calibrated()){maskWidth=maskHeight=900;maskData=portraitMask();cacheKey=source;return}
 segmenter.segment(segmentInput,result=>{
  const m=result.categoryMask
  maskWidth=m.width;maskHeight=m.height;maskData=m.getAsUint8Array().slice()
 })
 cacheKey=source
}
// Find a high-contrast waistband below the chest. Skip ambiguous boundaries.
function hemEdge(p,W,H,data,cap){
 let start=H,peak=0
 const rows=new Float32Array(H),widths=new Uint16Array(H)
 for(let y=0;y<cap;y++){
  for(let x=Math.floor(W*.3);x<W*.7;x++){
   const n=y*W+x
   if(p[n]!==4)continue
   const k=n*4
   rows[y]+=data[k]*.27+data[k+1]*.61+data[k+2]*.12;widths[y]++
  }
  if(widths[y])rows[y]/=widths[y]
  if(widths[y]>W*.10)start=Math.min(start,y)
  peak=Math.max(peak,widths[y])
 }
 const d=Math.max(2,Math.ceil(H*.016))
 let best=cap,score=54
 for(let y=Math.max(Math.floor(H*.55),start+Math.floor(H*.25));y<cap-d*2;y++){
  if(Math.min(widths[y-d],widths[y+d],widths[y+2*d])<.55*peak)continue
  const diff=Math.min(Math.abs(rows[y-d]-rows[y+d]),Math.abs(rows[y-d]-rows[y+2*d]))
  if(diff>score){score=diff;best=y}
 }
 return best===cap?cap:Math.min(cap,best+Math.floor(d*.48))
}

function bodyAxis(p,W,H,t,b,left,right){
 const mid=(left+right)/2,span=right-left,centers=[],widths=[],high=[],low=[]
 for(let j=0;j<23;j++){
  const y=Math.floor(t+(b-t)*(.22+j*.026))
  let lo=W,hi=0
  for(let x=0;x<W;x++)if(p[y*W+x]===4){lo=Math.min(lo,x);hi=x}
  if(hi-lo<span*.38||Math.abs((lo+hi)/2-mid)>span*.22)continue
  centers.push((lo+hi)/2);widths.push(hi-lo);(j<11?high:low).push((lo+hi)/2)
 }
 const median=(nums,fallback)=>nums.length?nums.sort((a,b)=>a-b)[nums.length>>1]:fallback
 const cx=median(centers,mid)
 const estimate=[cx,clamp(median(widths,span)*1.13,span*.74,span*1.09),clamp((median(low,cx)-median(high,cx))*2,-span*.35,span*.35)]
 if(mode==='live'&&stableBody)estimate.forEach((v,i)=>{
  const old=stableBody[i],a=clamp(Math.abs(v-old)*14/W,.22,.95)
  estimate[i]=old+(v-old)*a
 })
 return stableBody=estimate
}
function isCoat(){return selected?.dataset.kind==='jacket'||(!selected&&panel?.long)}
let coatPose=null,poseTime=-Infinity,startingPose=false
async function ensurePose(){
 if(tracker||startingPose)return
 startingPose=true
 try{
  const root=window.localPose?".":'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304'
  const {FilesetResolver,PoseLandmarker}=await import(root+'/vision_bundle.mjs')
  tracker=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(window.localPose?".":root+"/wasm"),{baseOptions:{modelAssetPath:window.localPose?"pose.task":'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'IMAGE',numPoses:1})
 }finally{startingPose=false}
}
function prepareCoat(){
 if(tracker||startingPose)return
 sayFabric('Loading sleeve tracking…')
 ensurePose().then(()=>{lastFabric=poseTime=-Infinity;render()}).catch(()=>{$('retry').hidden=false;sayFabric('Shoulder detection unavailable. Retry to enable sleeve tracking.')})
}
function sleeveSegment(p,q,start,end,ra,rb){
 const dx=q.x-p.x,dy=q.y-p.y,l2=Math.max(1,dx*dx+dy*dy)
 return {x:p.x,y:p.y,dx,dy,l2,start,end,ra,rb}
}
function coatGeometry(W,H){
 if(!tracker&&!calibrated())return null
 if(mode!=='live'||performance.now()-poseTime>65){
  const points=calibrated()?portraitPoints():tracker.detect(segmentInput).landmarks[0]
  poseTime=performance.now()
  if(!points||Math.min(points[11].visibility,points[12].visibility)<.53){coatPose=null;return null}
  coatPose=points.map((p,i)=>{
   const old=mode==='live'&&coatPose?.[i],x=p.x*W,y=p.y*H
   const a=old?clamp(Math.hypot(x-old.x,y-old.y)*15/W,.36,.97):1
   return {...p,x:old?old.x+(x-old.x)*a:x,y:old?old.y+(y-old.y)*a:y}
  })
 }
 if(!coatPose)return null
 const p=coatPose
 const left=p[11].x<p[12].x?11:12,right=23-left
 const l=p[left],r=p[right],span=Math.hypot(r.x-l.x,r.y-l.y)
 if(span<.13*W||span>.86*W)return null
 const cx=(l.x+r.x)/2,cy=(l.y+r.y)/2
 const angle=clamp(Math.atan2(r.y-l.y,r.x-l.x),-.46,.46)
 const length=calibrated()?590:clamp(((p[23].y+p[24].y)*.5-cy)*1.2,span*1.32,span*1.77)+span*.31
 const arms=[],hands=[]
 for(const i of [left,right]){
  const sign=i===left?-1:1
  const a=p[i],e=p[i+2],wrist=p[i+4]
  const elbow=e.visibility>.36?e:{x:a.x+sign*span*.12,y:a.y+span*.72}
  const hand=wrist.visibility>.39?wrist:{x:elbow.x+sign*span*.02,y:elbow.y+span*.65}
  const shoulder={x:a.x+sign*.026*span,y:a.y-.014*span}
  arms.push({sign,upper:sleeveSegment(shoulder,elbow,0,.53,span*.17,span*.132),
   lower:sleeveSegment(elbow,hand,.53,1,span*.132,span*.10)})
  if(wrist.visibility>.48)hands.push(sleeveSegment(wrist,p[i+8],0,1,span*.075,span*.106))
 }
 return {cx,cy,span,length,arms,hands,cos:Math.cos(angle),sin:Math.sin(angle),
 lean:clamp(((p[23].x+p[24].x)*.5-cx)/span,-.4,.4)}
}
function distanceToArm(s,x,y){
 const dx=x-s.x,dy=y-s.y,t=clamp((dx*s.dx+dy*s.dy)/s.l2)
 return ((dx-s.dx*t)**2+(dy-s.dy*t)**2)/(s.ra+(s.rb-s.ra)*t)**2
}
function jacketPixels(frame,tex,W,H,pixels,shape,mean,solid){
 const {span,cx,cy,cos,sin,arms,hands,length,lean}=shape
 const data=frame.data
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const n=y*W+x,k=n*4,kind=pixels[n]
  const light=data[k]*.27+data[k+1]*.61+data[k+2]*.12
  data[k+3]=0
  if(kind===1||kind===3||kind===5||y<cy-.38*span)continue
  const dx=x-cx,dy=y-cy
  const v=(dy*cos-dx*sin+.354*span+.053*dx*dx/span*smooth(dy/span))/length
  const u=(dx*cos+dy*sin*(1-smooth(v*1.6)))/span-lean*smooth(v)
  const ax=Math.abs(u)
  if(ax>2.2||v>1.58)continue
  const half=.565+.034*Math.cos(v*6)-.03*smooth((v-.86)/.14)
  const top=.014+Math.max(0,ax-.19)*.255+.044*smooth((ax-.51)*8)
  const collar=ax<.17&&v<.105*(1-(ax/.17)**2)
  let coverage=smooth((half-ax)*55)*smooth((v-top)*84)*smooth((1-v)*85)
  if(collar)coverage=0
  if(kind===0&&v>.22&&ax<.45)coverage=0
  if(kind===2&&!calibrated()&&v>.24&&ax<.4)coverage=0
  let tx=.5+u/half*.28,ty=Math.max(v*.947,top+.018)
  let best=1,segment,sign,lower=false
  for(const arm of arms){
   for(let j=0;j<2;j++){
    const s=j?arm.lower:arm.upper
    if(x<Math.min(s.x,s.x+s.dx)-s.ra||x>Math.max(s.x,s.x+s.dx)+s.ra||
       y<Math.min(s.y,s.y+s.dy)-s.ra||y>Math.max(s.y,s.y+s.dy)+s.ra)continue
    const d=distanceToArm(s,x,y)
    if(d<best){best=d;segment=s;sign=arm.sign;lower=!!j}
   }
  }
  if(segment&&(lower||ax>.463||coverage<.5)){
   const s=segment,sx=x-s.x,sy=y-s.y
   const along=(sx*s.dx+sy*s.dy)/s.l2
   const t=clamp(along),radius=s.ra+(s.rb-s.ra)*t
   const across=clamp((sx*s.dy-sy*s.dx)/Math.sqrt(s.l2)/radius,-1,1)
   const f=s.start+t*(s.end-s.start)
   if(lower?along<1.005:along>-.56){
    tx=(sign<0?.14:.86)+sign*.075*f+across*.048
    ty=.205+f*.77+Math.min(0,along)*.14
    coverage=Math.max(coverage,smooth((1-best)*8)*(lower?1:smooth((v-top+.005)*75)))
   }
  }
  // Round the sleeve cap into the upper arm with a continuous tangent.
  if(calibrated()&&v<.33&&ax>.43){
   const depth=Math.max(0,v-.0752)
   const edge=.43+.235*(1-Math.exp(-15*depth))+.32*depth
   const blend=1-smooth((v-.292)/.038)
   const cap=smooth((edge-ax)*55)
   coverage+=blend*(cap-coverage)
   if(!segment&&ax>.55){tx=u<0?.123:.877;ty=.15+v*.4}
  }
  if(!coverage||tx<0||tx>1||ty<0||ty>1)continue
  if(kind===2&&!calibrated()&&hands.some(s=>distanceToArm(s,x,y)<1&&(x-s.x)*s.dx+(y-s.y)*s.dy>0))continue
  let off=(Math.round(ty*599)*600+Math.round(tx*599))*4
  if(tex[off+3]<80){
   off=(Math.round(clamp(ty,.19,.92)*599)*600+Math.round(clamp(tx,.24,.76)*599))*4
  }
  const cuff=segment&&lower?1-.26*smooth((best-.24)*1.4):1
  const shade=(1-.19*smooth((ax-.34)*5)*(1-smooth((ax-.55)*9)))*cuff*(kind===4?clamp(1+.42*(light-mean)/(mean+38),.73,1.32):1)
  for(let c=0;c<3;c++)data[k+c]=tex[off+c]*shade*(solid?.[c]!==undefined?.48+solid[c]/164:1)
  data[k+3]=255*coverage
 }
}

// Inspect the silhouette below the armpits to find the actual front panel.
// A separated strip on both sides usually means the photograph has long sleeves.
function analyseTop(tex){
 const opaque=(x,y)=>tex[(600*y+x)*4+3]>100
 const starts=[],ends=[]
 let extended=0
 for(let y=300;y<=495;y+=5){
  let a=300,b=300
  while(a>0&&opaque(a-1,y))a--
  while(b<599&&opaque(b+1,y))b++
  if(b-a<120)continue
  starts.push(a);ends.push(b)
  let sides=0
  for(let x=0;x<a-6;x+=4)if(opaque(x,y))sides++
  for(let x=b+6;x<600;x+=4)if(opaque(x,y))sides++
  if(sides>9)extended++
 }
 const median=(arr,d)=>arr.length?arr.sort((a,b)=>a-b)[arr.length>>1]/600:d
 const left=median(starts,.19),right=median(ends,.81)
 const long=extended>8
 let hem=599
 while(hem>350&&!opaque(300,hem))hem--
 return {left,right,long,hem:hem/600}
}
let panel
function fitTop(frame,tex,W,H,pixels,body,shape,top,bottom,mean,cap){
 const {left,right,hem}=panel,srcCenter=(left+right)*.5
 const data=frame.data
 const open=calibrated()&&['forest','coast'].includes(selected?.dataset.sku)
 const span=shape?.span||body[1]*.68
 const tilt=shape?shape.sin:0
 const anchor=shape?shape.cx:body[0]
 const shoulderY=shape?shape.cy:top+.26*span
 const start=clamp(shoulderY-.289*span,top-.095*span,top+.04*span)
 const end=Math.min(cap,shape?Math.min(bottom+.028*span,shoulderY+1.62*span):bottom+.02*span)
 const height=Math.max(1,end-start)
 const length=Math.max(.01,right-left)
 const axisTop=shape?anchor:body[0]-body[2]*.5
 const axisBottom=clamp(body[0]+body[2]*.52,axisTop-span*.34,axisTop+span*.34)
 // Estimate chest width without letting the end of a moving sleeve pull the front print.
 const chest=shape?clamp(body[1]*.88,span*1.04,span*1.34):body[1]*.87
 
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const n=y*W+x,k=n*4
  data[k+3]=0
  if(pixels[n]!==4||y>=cap){
   if(open&&y>=260&&y<283&&Math.abs(x-454)<43-(y-258)*.48){
    const a=smooth((y-260)/12)
    const sample=4*(W*(260-Math.round((y-260)*.21))+x)
    for(let c=0;c<3;c++)data[k+c]=data[sample+c]
    data[k+3]=255*a
   }
   continue
  }
  const light=data[k]*.27+data[k+1]*.61+data[k+2]*.12
  const fold=clamp((light-mean)/(mean+28),-.68,.75)
  const v=clamp((y-start-(x-axisTop)*tilt*clamp(1-(y-start)/height))/height)
  const axis=axisTop+(axisBottom-axisTop)*smooth(v)
  const fraction=(x-axis)/chest
  const side=Math.abs(fraction)
  const curvature=1+.085*fraction*fraction
  let u=srcCenter+fraction*length*curvature
  let t=.026+v*(hem-.044)
  // Keep a vertical placket straight while allowing the surrounding material to crease.
  u+=fold*.017*smooth(side*9)*smooth(v*5)
  t+=fold*.021*smooth(v*6)+.014*Math.sin(fraction*5)*v*(1-v)
  const arm=shape?.arms[x<axis?0:1]
  if(arm&&side>.39){
   const s=arm.upper,dx=x-s.x,dy=y-s.y
   const p=clamp((dx*s.dx+dy*s.dy)/s.l2,0,.65)/.65
   const across=clamp((dx*s.dy-dy*s.dx)/Math.sqrt(s.l2)/s.ra,-1,1)
   const mix=smooth((side-.37)*6.8)*smooth((v-.09)*5)
   const sleeveU=clamp(.5+arm.sign*(.237+.153*p)+across*.062,.03,.97)
   u=u*(1-mix)+mix*sleeveU
   t=t*(1-mix)+mix*(.172+p*.184-arm.sign*across*.056)
  }
  // Bend the fabric over the shoulder instead of pinning several columns to the edge.
  const shoulderDepth=Math.max(0,Math.abs(u-srcCenter)-.09)
  t+=shoulderDepth*.68*(1-smooth(v*3.4))
  t=Math.max(t,(Math.abs(u-srcCenter)-.073)*.94)
  let ix=Math.round(clamp(u)*599),iy=Math.round(clamp(t)*599)
  let offset=(iy*600+ix)*4
  if(tex[offset+3]<100){
   // Fill only pixels already identified as clothing, never the neck or the room.
   ix=Math.round(clamp(u,left+.035,right-.035)*599)
   iy=Math.round(clamp(t,.19,hem-.03)*599)
   offset=(iy*600+ix)*4
   if(tex[offset+3]<100)continue
  }
  const shade=clamp(1+fold*.91-.14*smooth((side-.29)*4)-.08*smooth((v-.94)*17),.46,1.4)
  for(let c=0;c<3;c++)data[k+c]=tex[offset+c]*shade+Math.max(0,fold)*9
  if(open&&y<357){
   const gap=46-(y-258)*.48-Math.abs(x-454)
   if(gap>0){
    const sample=4*(W*(260-Math.round((y-260)*.21))+x)
    const shade=1-.21*Math.exp(-gap*.17)-.08*smooth((y-260)/85)
    for(let c=0;c<3;c++)data[k+c]=data[sample+c]*shade
   }
  }
  const neighbours=(pixels[n-1]===4)+(pixels[n+1]===4)+(pixels[n+W]===4)+(pixels[n-W]===4)
  data[k+3]=neighbours===4||open&&y<290&&Math.abs(x-454)<35?255:neighbours*70
 }
}

function dyeFabric(w,h){
 const pixels=maskData,W=maskWidth,H=maskHeight
 const rows=new Int32Array(H),cols=new Int32Array(W)
 if(fabricLayer.width!==W||fabricLayer.height!==H){fabricLayer.width=W;fabricLayer.height=H}
 layerCtx.drawImage(segmentInput,0,0,W,H)
 const frame=layerCtx.getImageData(0,0,W,H),data=frame.data
 const limit=H
 let cap=calibrated()?H:hemEdge(pixels,W,H,data,limit)
 if(mode==='live'&&previousCap&&Math.abs(cap-previousCap)<H*.12)cap=Math.round(previousCap*.68+cap*.32)
 previousCap=cap
 let count=0
 for(let j=0;j<cap;j++)for(let i=0;i<W;i++)if(pixels[j*W+i]===4){rows[j]++;cols[i]++;count++}
 if(count<W*H*.014){previousBounds=previousLight=stableBody=null;activeMask=false;sayFabric('Show the front of your shirt in good light.');return}
 const edge=(hist,dir)=>{
  let i=dir===1?0:hist.length-1,n=0
  while(i>=0&&i<hist.length){n+=hist[i];if(n>=count*.012)return i;i+=dir}
  return i
 }
 const bounds=[edge(cols,1),edge(cols,-1),edge(rows,1),edge(rows,-1)]
 if(previousBounds&&mode==='live')for(let n=0;n<4;n++){
  const a=clamp(Math.abs(bounds[n]-previousBounds[n])*18/W,.24,.94)
  bounds[n]=previousBounds[n]+a*(bounds[n]-previousBounds[n])
 }
 previousBounds=bounds
 const [left,right,top,bottom]=bounds,bw=Math.max(1,right-left),bh=Math.max(1,bottom-top)
 const tex=texture(),solid=null
 const lum=k=>(data[k]*.27+data[k+1]*.61+data[k+2]*.12)
 let luma=0
 for(let n=0;n<cap*W;n++)if(pixels[n]===4)luma+=lum(n*4)
 const mean=mode==='live'&&previousLight?previousLight*.63+.37*luma/count:luma/count
 previousLight=mean
 // Estimate the torso axis from many scanlines so a raised sleeve has little leverage.
 const body=bodyAxis(pixels,W,H,top,bottom,left,right)
 if(isCoat()){
  const shape=coatGeometry(W,H)
  if(!shape){activeMask=false;sayFabric(tracker?'Face forward with both shoulders in view.':startingPose?'Loading sleeve tracking…':'Sleeve tracking unavailable. Retry to load the pose model.');return}
  shape.bomber=!!selected; jacketPixels(frame,tex,W,H,pixels,shape,mean,solid)
  layerCtx.putImageData(frame,0,0);activeMask=true
  sayFabric(calibrated()?'Model preview · Calibrated to this portrait':'Jacket preview · Keep your shoulders and wrists in view.')
  return
 }

 const shape=coatGeometry(W,H)
 fitTop(frame,tex,W,H,pixels,body,shape,top,bottom,mean,cap)
 layerCtx.putImageData(frame,0,0);activeMask=true
 const now=performance.now()
 if(mode!=='live'||now-frameTime>1100){
  sayFabric(calibrated()?'Model preview · Calibrated to this portrait':!shape?'Keep both shoulders and your waist in view.':mode==='live'?'Live · Following your shoulders and arms':'Fitted automatically · Preview only')
  frameTime=now
 }
}
function renderFabric(g,x,y,w,h){
 if(!segmenter&&!calibrated())return
 const now=performance.now(),live=mode==='live'
 if(cacheKey!==source||!live||now-lastFabric>=32){
  try{
   if(cacheKey!==source||live)captureMask(source.videoWidth||source.width,source.videoHeight||source.height)
   dyeFabric(w,h);lastFabric=now
  }catch(error){
   console.error('Fabric transfer',error);activeMask=false;segmenter?.close();segmenter=null
   sayFabric('Could not process this frame. Retry or use another picture.');$('retry').hidden=false;return
  }
 }
 // Present the exact frame that produced the mask, even when inference skips frames.
 if(live&&cacheKey===source){
  g.save();g.translate(view.width,0);g.scale(-1,1);g.drawImage(synced,x,y,w,h);g.restore()
 }
 if(activeMask)g.drawImage(fabricLayer,x,y,w,h)
}

function render(){
 if(!source||!shirt||!view.width||!view.height||source===cam&&cam.readyState<2)return
 const {x,y,w,h}=box(),g=ctx
 g.fillStyle='#e6e3db';g.fillRect(0,0,view.width,view.height)
 if(ai?.frame&&!original){
  const f=ai.frame,s=Math.min(view.width/f.width,view.height/f.height)
  g.drawImage(f,(view.width-f.width*s)/2,(view.height-f.height*s)/2,f.width*s,f.height*s);return
 }
 g.save();if(mode==='live'){g.translate(view.width,0);g.scale(-1,1)}g.drawImage(source,x,y,w,h);g.restore()
 if(original||ai)return
 renderFabric(g,x,y,w,h)
}
new ResizeObserver(()=>{view.width=view.clientWidth*2;view.height=view.clientHeight*2;render()}).observe(view)
function compare(v){original=v;$('compare').textContent=v?'Show look':'Show original';render()}
$('compare').onclick=()=>compare(!original)
$('save').onclick=()=>{const a=document.createElement('a');a.download='look.jpg';a.href=view.toDataURL('image/jpeg',.94);a.click()}
function loop(t){
 if(mode!=='live')return
 if(cam.readyState>=2&&previous!==cam.currentTime&&(ai||original||!segmenter||t-lastFabric>=32)){
 previous=cam.currentTime
 render()
 }
 request=requestAnimationFrame(loop)
}
function switchTo(id,img,forAI=false){
 stopAI();cancelAnimationFrame(request)
 if(id!=='live'){cameraToken++;stream?.getTracks().forEach(t=>t.stop());cam.srcObject=null;stream=null}
 mode=id;source=img;invalidateFabric();previous=-1;compare(false)
 for(const key of ['demo','photo','live'])$(key).classList.toggle('active',key===mode)
 $('live').textContent=id==='live'?'Stop camera':'Live camera'
 if(!calibrated()&&!forAI){prepareFabric();prepareCoat()}
 if(id==='live')request=requestAnimationFrame(loop)
}
$('demo').onclick=()=>switchTo('demo',model)
async function startCamera(forAI=false){
 report()
 if(mode==='live')return forAI?true:switchTo('demo',model)
 const ticket=++cameraToken
 $('live').disabled=true; $('live').textContent='Opening…'
 try{
 const incoming=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:960},frameRate:{ideal:30}},audio:false})
 if(ticket!==cameraToken){incoming.getTracks().forEach(t=>t.stop());return false}
 stream=incoming;cam.srcObject=stream;await cam.play()
 if(ticket!==cameraToken)return false
 stream.getVideoTracks()[0].onended=()=>{if(mode==='live'&&stream===incoming)switchTo('demo',model)}
 switchTo('live',cam,forAI);return true
 }catch{if(ticket===cameraToken){stream?.getTracks().forEach(t=>t.stop());report('Camera unavailable. Allow access and tap Live camera, or select My photo.')}}
 finally{$('live').disabled=false;$('live').textContent=mode==='live'?'Stop camera':'Live camera'}
}
$('live').onclick=()=>startCamera()
window.addEventListener('pagehide',()=>{cameraToken++;stopAI();stream?.getTracks().forEach(t=>t.stop())})
let intake=0,loaded=false,cameraToken=0
function report(message=''){
 $('feedback').hidden=!message
 $('feedback').textContent=message
}
function select(img,button){
 const swap=ai?.swap
 if(swap&&ai.pending)return report('Wait for the current outfit to load before switching.')
 const restart=!!ai&&!swap
 if(!swap)stopAI()
 shirt=img;selected=button
 $('chosen').hidden=!!button
 $('uploadTitle').textContent=button?'Drop your shirt here':'Your top'
 $('fileHelp').textContent=button?'or choose a JPG, PNG or WebP':'Drop or choose another image'
 for(const b of $('items').children)b.setAttribute('aria-pressed',String(b===button))
 lastFabric=poseTime=-Infinity;frameTime=0
 compare(false)
 if(swap){report();swap()}else if(restart)connectAI()
}
async function takeFile(file,person=false){
 if(!file||!loaded)return
 const token=++intake
 report()
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>15000000)return report('Choose a PNG, JPG or WebP up to 15 MB.')
 const url=URL.createObjectURL(file)
 try{
  const img=await image(url)
  if(token!==intake)return
  if(person){switchTo('photo',img);return}
  const top=cutout(img)
  $('chosen').src=top.toDataURL('image/png')
  select(top,null)
  if(mode==='demo'&&!$('live').disabled)await startCamera()
 }catch(err){report(err.message||'Could not open this image. Try another front view.')}
 finally{URL.revokeObjectURL(url)}
}
for(const [button,input] of [['photo','person'],['upload','topfile']]){
 $(button).onclick=()=>$(input).click()
 $(input).onchange=e=>{
  const f=e.target.files[0];e.target.value='';takeFile(f,input==='person')
 }
}
const hasFile=e=>Array.from(e.dataTransfer?.types||[]).includes('Files')
window.addEventListener('dragover',e=>{
 if(!hasFile(e))return
 e.preventDefault();e.dataTransfer.dropEffect='copy';document.body.classList.add('dropping')
})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dropping')})
window.addEventListener('drop',e=>{
 e.preventDefault();document.body.classList.remove('dropping')
 if(!loaded)return report('Please wait for the fitting room to load.')
 const files=e.dataTransfer.files
 if(files.length!==1)return report('Drop one image file from your device.')
 takeFile(files[0])
})
window.addEventListener('paste',e=>{
 if(e.clipboardData?.files?.length===1){e.preventDefault();takeFile(e.clipboardData.files[0])}
})
async function init(){
 const cfg=window.catalog||await (await fetch('catalog.json',{cache:'no-cache'})).json()
 window.localPose=cfg.localPose; $("brand").textContent=cfg.brand
 const [base,...images]=await Promise.all([image(cfg.model||'model.jpg?v=52'),...cfg.products.map(p=>image(p.image).catch(()=>null))])
 stockPortrait=(!cfg.model||cfg.stockPortrait===true)&&base.width===900&&base.height===900
 model=source=base
 for(const [index,product] of cfg.products.entries()){
 const img=images[index]
 if(!img)continue
 const button=document.createElement('button')
 button.dataset.sku=product.id;button.dataset.kind=product.kind||'top';button.append(img,document.createTextNode(product.name));img.alt='';$('items').append(button)
 button.onclick=()=>select(img,button)
 if(!shirt||params.get('sku')===product.id)select(img,button)
 }
 loaded=true;$('upload').disabled=false;checkGPU();if(!calibrated()){prepareFabric();prepareCoat()}
}
function garmentReference(){
 const ref=sheet(768,768),g=ref.getContext('2d')
 const width=shirt.naturalWidth||shirt.width,height=shirt.naturalHeight||shirt.height
 const scale=720/Math.max(width,height),w=width*scale,h=height*scale
 g.fillStyle='#fff';g.fillRect(0,0,768,768)
 g.drawImage(shirt,(768-w)/2,(768-h)/2,w,h)
 return ref.toDataURL('image/jpeg',.96)
}
function outfitPrompt(){
 const looks={'Bomber':'a brown leather bomber jacket with long sleeves and brass zipper','Forest polo':'a dark forest-green, short-sleeved knit polo with an open collar','Coast shirt':'a cream and powder-blue vertically striped short-sleeve button-up shirt with a camp collar','Clay tee':'a washed terracotta short-sleeved cotton crew-neck T-shirt'}
 const garment=looks[selected?.textContent]||'the garment in the attached reference image'
 return 'Replace only the person’s top with '+garment+'. Use the reference image for the garment only. Preserve its exact color, print placement, neckline, sleeve length, seams and closures. Remove all visible traces of the original top. Keep the face, hair, hands, body proportions, motion and background unchanged. Make the fabric follow the shoulders and arms with natural folds, lighting and shadows.'
}
// The private Space serves the entire LOOM build and the model on one origin.
const trial=globalThis.catalog?.zeroTrial===true&&location.hostname.endsWith('.hf.space')
const localStudio=['127.0.0.1','localhost'].includes(location.hostname)
let online=false,checking=false,connection=null,revision=0
function resetPair(){
 revision++;online=false;connection=null
 $('ai').disabled=true
 $('gpuStatus').textContent='Not connected · Camera preview only'
}
for(const id of ['endpoint','pairKey'])$(id).oninput=resetPair
function lockPair(active){
 for(const id of ['endpoint','pairKey','probe'])$(id).disabled=active
}
async function checkGPU(manual=false){
 if(checking||ai)return
 $('gpu').hidden=false;$('pair').hidden=localStudio
 if(localStudio)$('gpu').open=true
 resetPair()
 if(trial){
  $('gpu').open=true;$('pair').hidden=true
  $('probe').textContent='Check model'
  $('gpuStatus').textContent='Checking the model…'
  try{
   const response=await fetch('/health',{cache:'no-store',signal:AbortSignal.timeout(8000)})
   if(!response.ok||!(await response.json()).ok)throw Error()
   online=true;connection={origin:location.origin,key:''}
   $('ai').disabled=false
   $('gpuStatus').textContent='Model loaded · Start to request a short ZeroGPU session. Queue and quota apply.'
  }catch{$('gpuStatus').textContent='Model unavailable. Check your Space build logs.'}
  return
 }
 if(!localStudio&&!manual)return
 const version=revision,state=$('gpuStatus')
 let origin=location.origin,key=''
 if(!localStudio){
  try{
   const u=new URL($('endpoint').value.trim())
   if(u.protocol!=='https:'||u.pathname!=='/'||u.username||u.password||u.search||u.hash)throw Error()
   origin=u.origin
  }catch{state.textContent='Enter the HTTPS origin of your own LOOM server.';return}
  key=$('pairKey').value.trim()
  if(!/^[a-f0-9]{64}$/.test(key)){state.textContent='Enter your server’s 64-character pairing key.';return}
  if(!confirm('Send your pairing key to '+origin+' to check GPU readiness? Only continue if you control this server.'))return
 }
 checking=true;lockPair(true)
 try{
  state.textContent='Checking your GPU…'
  const r=await fetch(origin+'/api/v1/health',{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:key?{Authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(7000)})
  if(version!==revision)return
  if(r.status===401){state.textContent='Pairing key rejected.';return}
  const info=await r.json()
  if(version!==revision)return
  online=r.ok&&info.engine==='loom'&&info.gpu==='ready'
  if(online)connection={origin,key}
  state.textContent=online?'GPU ready · '+origin:({disabled:'GPU mode off · Start with bash loom.sh run.',loading:'Model loading · Check again shortly.',error:'Model failed to load. Check the GPU console.'}[info.gpu]||'GPU offline or warming up. Check again shortly.')
 }catch{state.textContent='Could not reach your LOOM server. Check the address, TLS and allowed origin.'}
 finally{checking=false;lockPair(false);$('ai').disabled=!online}
}
$('probe').onclick=()=>checkGPU(true)
init().catch(()=>report('Could not load the catalog. Check product files and restart the server.'))

// The operator must explicitly enable a same-origin WebSocket reverse proxy.
function stopAI(reason){
 if(!ai)return
 const job=ai;ai=null;lockPair(false);$('clothOptions').hidden=false;clearInterval(job.timer);clearTimeout(job.timeout);clearInterval(job.ping)
 if(job.ws.readyState===1)job.send({type:'stop'})
 job.ws.close();job.frame?.close()
 $('privacy').textContent='On-device preview';$('ai').textContent='Start AI outfit change';$('note').hidden=true;$('save').disabled=false
 note(reason||'AI stopped.');render()
 if(reason){if(mode==='live')switchTo('demo',model);$('note').hidden=false;note(reason);resetPair()}
}
$('ai').onclick=async()=>{
 if(ai){switchTo('demo',model);return}
 if(!online||!connection||!shirt||$('live').disabled)return
 if(trial&&!confirm('Use your Hugging Face ZeroGPU quota and send video and selected clothes to this Space? Continue only on your Free account.'))return
 if(!trial&&!confirm('Send video and garment images to your LOOM server at '+connection.origin+'? Switching tops sends the new selection. Stop AI ends the camera.'))return
 $('ai').disabled=true
 lockPair(true)
 try{if(await startCamera(true)){
  let ticket=''
  if(trial){
   const id=crypto.randomUUID()
   const r=await fetch('/mint/'+id,{cache:'no-store',signal:AbortSignal.timeout(8000)})
   if(!r.ok||!(await r.json()).stashed)throw Error('No quota ticket')
   ticket='?mint='+id
  }
  if(mode==='live')connectAI(ticket)
 }}catch{switchTo('demo',model);report('Could not start the GPU session. Check access and try again.')}finally{if(!ai)lockPair(false);$('ai').disabled=!online}
}
function connectAI(ticket=''){
 compare(false);$('note').hidden=false;$('save').disabled=true
 const {origin,key}=connection
 const url=origin.replace(/^http/,'ws')+'/ws'+ticket
 const ws=key?new WebSocket(url,['loom-v1','auth-'+key]):new WebSocket(url)
 lockPair(true);$('clothOptions').hidden=true
 let sessionID=crypto.randomUUID()
 const send=msg=>ws.send(JSON.stringify({session_id:sessionID,...msg}))
 const job=ai={ws,send,pending:true,epoch:0};$('guide').hidden=true;let seq=0,recv=0,busy=false,decoding=false
 $('privacy').textContent='AI • connecting';$('ai').textContent='Stop AI & camera';note('Connecting to server…')
 const guard=()=>{clearTimeout(job.timeout);job.timeout=setTimeout(()=>{if(ai===job)stopAI('Server timed out.')},60000)}
 function begin(){
  job.epoch++;job.pending=true;job.accepted=false;guard()
  clearInterval(job.timer);clearInterval(job.ping);job.timer=null
  job.frame?.close();job.frame=null;recv=seq=0;sessionID=crypto.randomUUID()
  $('save').disabled=true;note('Preparing your selected garment…');if(job.epoch>1)render()
  const refImage=garmentReference()
  send({type:'start',prompt:outfitPrompt(),width:840,height:480,fps:24,num_inference_steps:2,seed:42,use_pe:false,detection_mode:'off',kv_reset_frames:600,input_codec:'mjpeg',output_codec:'mjpeg',output_quality:85,ref_image:refImage})
 }
 if(trial)job.swap=begin
 guard()
 ws.onclose=()=>{if(ai===job)stopAI('Server disconnected. Check the GPU service.')}
 ws.onmessage=async e=>{
 if(ai!==job)return
 try{
 if(typeof e.data!=='string'){
  if(job.pending&&job.epoch>1)return
  if(!job.accepted)return stopAI('No confirmed garment reference. Stream stopped.')
  recv++;send({type:'ack',recv});guard()
  if(decoding)return
  decoding=true
  const epoch=job.epoch
  const f=await createImageBitmap(e.data)
  decoding=false
  if(job!==ai||epoch!==job.epoch)return f.close()
  job.frame?.close();job.frame=f;$('save').disabled=false;$('privacy').textContent='AI • live';render();note('AI video active. Select another top to change outfits.'+(job.lease??''));return
 }
 const msg=JSON.parse(e.data)
 if(msg.type==='queue_position'){guard();note('Waiting for GPU · '+(msg.ahead??'?')+' ahead')}
 if(msg.type==='session_reset'){guard();note('Refreshing video context · Keeping the same garment.');return}
 if(msg.type==='gpu_wait'){guard();note('Waiting for a shared GPU…')}
 if(msg.type==='gpu_ready'){guard();note('GPU allocated. Preparing your outfit…')}
 if(msg.type==='lease_left')job.lease=' · '+msg.left_s+'s left'
 if(msg.type==='session_granted')begin()
 if(msg.type==='started'&&!job.timer){
  if(msg.ref_image!==true||msg.input_codec!=='mjpeg'||msg.output_codec!=='mjpeg')return stopAI('The worker did not confirm the garment and JPEG stream. Check your JoyAI version.')
  job.accepted=true;job.pending=false;guard()
  const c=sheet(msg.width||840,msg.height||480),g=c.getContext('2d')
  note('Processing camera frames…')
  job.ping=setInterval(()=>send({type:'ping',t:Date.now(),recv,rtt:0}),2500)
  job.timer=setInterval(()=>{
   if(busy||ws.readyState!==1||ws.bufferedAmount>350000||cam.readyState<2)return
   const s=Math.min(c.width/cam.videoWidth,c.height/cam.videoHeight),w=cam.videoWidth*s,h=cam.videoHeight*s
   g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.save();g.translate(c.width,0);g.scale(-1,1);g.drawImage(cam,(c.width-w)/2,(c.height-h)/2,w,h);g.restore()
   const epoch=job.epoch
   busy=true;c.toBlob(blob=>{busy=false;if(blob&&ai===job&&epoch===job.epoch&&ws.readyState===1){send({type:'frame_meta',seq:++seq,t_capture_ms:Date.now()});ws.send(blob)}},'image/jpeg',.85)
  },1000/24)
 }
 if(['error','session_timeout'].includes(msg.type))stopAI(msg.message||'Server session ended.')
 }catch{if(ai===job)stopAI('Unexpected server response. Check JoyAI version.')}
 }
}
