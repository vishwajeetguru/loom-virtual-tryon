'use strict'
const $=id=>document.getElementById(id), view=$('view'), ctx=view.getContext('2d'),cam=$('cam'),params=new URLSearchParams(location.search)
const note=t=>{if($('note').textContent!==t){$('note').textContent=t;$('guide').hidden=mode==='demo'||!!fit||!!ai||original||fabric;$('guide').textContent=t}}
if(params.has('embed'))document.body.classList.add('embed')
let mode='demo',model,source,shirt,original=false,fit=null,dx=0,dy=0,drag,tracker,tracking=false,previous=-1,last=0,stream,request=0,selected,ai=null
const adjustments={}
for(const [key,min,max,value] of [['Width',45,180,100],['Length',45,180,100],['Angle',-50,50,0]]){
 const row=document.createElement('label')
 row.innerHTML=key+'<input type="range" min="'+min+'" max="'+max+'" value="'+value+'"><output></output>'
 $('controls').append(row)
 const slider=row.querySelector('input')
 slider.oninput=()=>{adjustments[key]=+slider.value;row.lastChild.value=slider.value+(key==='Angle'?'°':'%');render()}
 slider.oninput()
}
function reset(){dx=dy=0;for(const el of document.querySelectorAll('input[type=range]')){el.value=el.defaultValue;el.oninput()}}
$('reset').onclick=reset
function image(url){return new Promise((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=()=>fail(Error('Invalid image'));img.src=url})}
function sheet(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function cutout(img){
 const scale=Math.min(1,1200/Math.max(img.width,img.height)),c=sheet(img.width*scale,img.height*scale),{width:w,height:h}=c,g=c.getContext('2d')
 g.drawImage(img,0,0,w,h)
 const pixels=g.getImageData(0,0,w,h),d=pixels.data
 if([0,w-1,w*h-1,w*(h-1)].every(i=>d[4*i+3]>240)){
  const queue=new Int32Array(w*h);let tail=0
  function push(i){const k=i*4;if(d[k+3]&&Math.min(d[k],d[k+1],d[k+2])>236){d[k+3]=0;queue[tail++]=i}}
  for(let i=0;i<w;i++){push(i);push(w*(h-1)+i)}
  for(let i=0;i<h;i++){push(w*i);push(w*i+w-1)}
  for(let j=0;j<tail;j++){const i=queue[j];if(i%w)push(i-1);if(i%w<w-1)push(i+1);if(i>=w)push(i-w);if(i<w*(h-1))push(i+w)}
  g.putImageData(pixels,0,0)
 }
 let x=w,y=h,r=0,b=0
 for(let i=0;i<w*h;i++)if(d[i*4+3]>100){const u=i%w,v=Math.floor(i/w);x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v)}
 if(r<=x||b<=y)throw Error('Use a transparent PNG for a light garment.')
 const out=sheet(r-x+1,b-y+1);out.getContext('2d').drawImage(c,-x,-y);return out
}
function box(){
 const w=source.videoWidth||source.width,h=source.videoHeight||source.height
 const s=mode==='demo'?Math.min(view.height/h,view.width/w*1.52):Math.min(view.width/w,view.height/h)
 return {x:(view.width-w*s)/2,y:(view.height-h*s)/2,w:w*s,h:h*s}
}
// A small texture mesh rendered in shoulder space, with camera-space visibility.
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v))
const smooth=v=>{v=clamp(v);return v*v*(3-2*v)}
const surface=sheet(1,1),paint=surface.getContext('2d',{willReadFrequently:true})
let cloth,pose,previousPose,textureSource
function texture(){
 if(textureSource===shirt)return cloth
 const c=sheet(600,600),g=c.getContext('2d')
 g.drawImage(shirt,0,0,600,600)
 const image=g.getImageData(0,0,600,600).data
 const id=selected?.textContent
 // Remove the product photograph's inside back collar, retaining the front placket.
 if(id&&!isCoat()){
  const depth=id==='Clay tee'?.107:id==='Coast shirt'?.186:.167
  const radius=id==='Clay tee'?.098:.085
  for(let y=0;y<depth*600;y++)for(let x=220;x<380;x++){
   const t=y/600/depth
   const edge=radius*(id==='Clay tee'?Math.sqrt(1-t*t):1-t**1.65)
   image[(y*600+x)*4+3]*=smooth((Math.abs(x/600-.5)-edge)*240)
  }
 }
 textureSource=shirt;cloth=image;return image
}
function drawFit(g,boxRect){
 const {x,y,w,h}=boxRect
 const [cx,cy,width,height,theta]=fit||[.495,.336,.284,.455,0]
 const span=width*w,angle=theta+adjustments.Angle*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle)
 const ox=x+(cx+dx)*w,oy=y+(cy+dy)*h
 const scale=Math.min(1,500/Math.max(w,h)),W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
 if(surface.width!==W||surface.height!==H){surface.width=W;surface.height=H}
 const input=texture(),frame=paint.createImageData(W,H),pixels=frame.data
 const at=i=>pose&&pose[i].visibility>.48?[(pose[i].x*w)*scale,pose[i].y*h*scale]:null
 const angles=[-1,1].map((sign,k)=>{
  const arm=at(13+k),joint=at(11+k)
  if(!arm||!joint)return .31
  const ax=arm[0]-joint[0],ay=arm[1]-joint[1]
  return clamp(Math.atan2(ay*cs-ax*sn,sign*(ax*cs+ay*sn))-.78,-1.22,.86)*.43
 })
 const hipA=at(23),hipB=at(24)
 const lean=hipA&&hipB?clamp(((hipA[0]+hipB[0])*.5/scale-cx*w+sn*height*h*.75)/span,-.48,.48):0
 const length=height*h/span*adjustments.Length/100
 const wide=adjustments.Width/100
 function vertex(u,v){
  const sign=u<.5?-1:1,d=Math.abs(u-.5),side=sign>0?1:0
  const sleeve=smooth((d-.31)/.12)*(1-smooth((v-.48)/.12))
  const a=angles[side]*sleeve,ca=Math.cos(a),sa=Math.sin(a)
  const taper=1-.04*Math.sin(v*Math.PI)
  const X=d*2.02*taper,Y=(v-.138)*length-.079*(1-v)
  const px=(.56+(X-.56)*ca-(Y+.055)*sa)*sign*wide
  const py=-.055+(X-.56)*sa+(Y+.055)*ca
  const bend=lean*smooth(v*1.13)*(1-sleeve)
  const fold=.019*Math.sin(15*u+6*v+lean*4)*v*v
  return [(ox-x+span*(px*cs-(py+fold)*sn+bend))*scale,(oy-y+span*(px*sn+(py+fold)*cs))*scale,u,v]
 }
 // Barycentric scan conversion avoids visible seams between adjacent cloth patches.
 function triangle(A,B,C){
  const [x0,y0,u0,v0]=A,bx=B[0]-x0,by=B[1]-y0,cx=C[0]-x0,cy=C[1]-y0
  const det=bx*cy-by*cx
  if(det<.001)return
  const left=Math.max(0,Math.ceil(Math.min(x0,B[0],C[0]))),right=Math.min(W-1,Math.floor(Math.max(x0,B[0],C[0])))
  const top=Math.max(0,Math.ceil(Math.min(y0,B[1],C[1]))),bottom=Math.min(H-1,Math.floor(Math.max(y0,B[1],C[1])))
  for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
   const s=((i-x0)*cy-(j-y0)*cx)/det,t=((j-y0)*bx-(i-x0)*by)/det
   if(s<-.0001||t<-.0001||s+t>1.0001)continue
   const u=u0+s*(B[2]-u0)+t*(C[2]-u0),v=v0+s*(B[3]-v0)+t*(C[3]-v0)
   const n=4*(Math.min(599,Math.floor(v*600))*600+Math.min(599,Math.floor(u*600)))
   if(!input[n+3])continue
   const k=(j*W+i)*4
   const shade=1.045-.24*Math.pow(Math.abs(u-.5)*2,2)-.075*Math.sin(v*3.14)+.04*Math.cos(u*23+v*3+lean*5)
   for(let c=0;c<3;c++)pixels[k+c]=input[n+c]*shade
   pixels[k+3]=input[n+3]
  }
 }
 let row
 for(let j=0;j<=18;j++){
  const next=Array.from({length:25},(_,i)=>vertex(i/24,j/18))
  if(row)for(let i=0;i<24;i++){triangle(row[i],row[i+1],next[i]);triangle(next[i],row[i+1],next[i+1])}
  row=next
 }
 paint.putImageData(frame,0,0)
 // Restore visible forearms and hands crossing in front of the shirt.
 if(pose){
  paint.save();paint.globalCompositeOperation='destination-out';paint.lineCap='round';paint.lineJoin='round'
  for(const side of [0,1]){
   const elbow=at(13+side),wrist=at(15+side)
   if(!elbow||!wrist||pose[15+side].z>pose[11+side].z+.08)continue
   const stroke=(a,b,r)=>{if(!b)return;paint.lineWidth=span*scale*r;paint.beginPath();paint.moveTo(...a);paint.lineTo(...b);paint.stroke()}
   stroke(elbow,wrist,.182)
   for(const i of [17,19,21])stroke(wrist,at(i+side),.153)
  }
  paint.restore()
 }
 g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.drawImage(surface,x,y,w,h);g.restore()
}

// On-device clothing segmentation. No camera data leaves the browser.
let fabric=true,segmenter,loadingFabric=false,flatColor='',lastFabric=-Infinity,cacheKey=null,previousBounds,frameTime=0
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
function changeFabric(on){
 fabric=on;invalidateFabric();clearPose();toggle(false)
 $('fabricMode').classList.toggle('active',on);$('meshMode').classList.toggle('active',!on)
 $('arControls').hidden=on;$('note').hidden=on;$('clothOptions').hidden=!on
 $('guide').hidden=true;original=false;$('compare').textContent='Show original'
 view.style.cursor=on?'default':'move'
 if(on)prepareFabric();else if(!$('track').disabled)$('track').click()
 render()
}
$('retry').onclick=()=>{segmenter?.close();segmenter=null;prepareFabric()}
$('fabricMode').onclick=()=>changeFabric(true)
$('meshMode').onclick=()=>changeFabric(false)
$('dye').oninput=()=>{flatColor=$('dye').value;render()}
$('pattern').onclick=()=>{flatColor='';render()}
$('waist').onchange=()=>{invalidateFabric();render()}
$('hem').oninput=()=>{invalidateFabric();render()}
function captureMask(w,h){
 const size=Math.min(1,(mode==='live'?384:640)/Math.max(w,h))
 const sw=Math.max(1,Math.round(w*size)),sh=Math.max(1,Math.round(h*size))
 if(segmentInput.width!==sw||segmentInput.height!==sh){segmentInput.width=sw;segmentInput.height=sh}
 if(mode==='live'){
  if(synced.width!==w||synced.height!==h){synced.width=w;synced.height=h}
  snapCtx.drawImage(source,0,0,w,h)
 }
 segCtx.save()
 if(mode==='live'){segCtx.translate(sw,0);segCtx.scale(-1,1)}
 segCtx.drawImage(mode==="live"?synced:source,0,0,sw,sh);segCtx.restore()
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
 return best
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
function isCoat(){return selected?.dataset.kind==='jacket'}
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
 if(!isCoat()||tracker||startingPose)return
 sayFabric('Loading sleeve tracking…')
 ensurePose().then(()=>{lastFabric=poseTime=-Infinity;render()}).catch(()=>sayFabric('Sleeve tracking unavailable. Select the jacket again to retry.'))
}
function sleeveSegment(p,q,start,end,ra,rb){
 const dx=q.x-p.x,dy=q.y-p.y,l2=Math.max(1,dx*dx+dy*dy)
 return {x:p.x,y:p.y,dx,dy,l2,start,end,ra,rb}
}
function coatGeometry(W,H){
 if(!tracker)return null
 if(mode!=='live'||performance.now()-poseTime>65){
  const points=tracker.detect(segmentInput).landmarks[0]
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
 const length=clamp(((p[23].y+p[24].y)*.5-cy)*1.2,span*1.32,span*1.77)+span*.31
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
  const v=(dy*cos-dx*sin+.385*span)/length
  const u=(dx*cos+dy*sin*(1-smooth(v*1.6)))/span-lean*smooth(v)
  const ax=Math.abs(u)
  if(ax>2.2||v>1.58)continue
  const half=.594+.022*Math.cos(v*6)
  const top=.007+Math.max(0,ax-.19)*.238
  const collar=ax<.166&&v<.092*(1-(ax/.166)**2)
  let coverage=smooth((half-ax)*55)*smooth((v-top)*84)*smooth((1-v)*85)
  if(collar)coverage=0
  if(kind===0&&v>.22&&ax<.45)coverage=0
  if(kind===2&&v>.24&&ax<.4)coverage=0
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
   if(lower?along<.98:along>-.22){
    tx=(sign<0?.14:.86)+sign*.075*f+across*.048
    ty=.205+f*.77+Math.min(0,along)*.26
    coverage=Math.max(coverage,smooth((1-best)*8)*(lower?1:smooth((v-top+.005)*75)))
   }
  }
  if(!coverage||tx<0||tx>1||ty<0||ty>1)continue
  if(kind===2&&hands.some(s=>distanceToArm(s,x,y)<1&&(x-s.x)*s.dx+(y-s.y)*s.dy>0))continue
  let off=(Math.round(ty*599)*600+Math.round(tx*599))*4
  if(tex[off+3]<80||Math.min(tex[off],tex[off+1],tex[off+2])>222){
   off=(Math.round(clamp(ty,.19,.92)*599)*600+Math.round(clamp(tx,.24,.76)*599))*4
  }
  const shade=kind===4?clamp(1+.36*(light-mean)/(mean+38),.74,1.32):1
  for(let c=0;c<3;c++)data[k+c]=tex[off+c]*shade*(solid?.[c]!==undefined?.48+solid[c]/164:1)
  data[k+3]=255*coverage
 }
}

function dyeFabric(w,h){
 const pixels=maskData,W=maskWidth,H=maskHeight
 const rows=new Int32Array(H),cols=new Int32Array(W)
 if(fabricLayer.width!==W||fabricLayer.height!==H){fabricLayer.width=W;fabricLayer.height=H}
 layerCtx.drawImage(segmentInput,0,0,W,H)
 const frame=layerCtx.getImageData(0,0,W,H),data=frame.data
 const limit=Math.floor(H*Number($('hem').value)/100)
 let cap=$('waist').checked?hemEdge(pixels,W,H,data,limit):limit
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
 const tex=texture(),solid=flatColor?flatColor.slice(1).match(/../g).map(c=>parseInt(c,16)):null
 const lum=k=>(data[k]*.27+data[k+1]*.61+data[k+2]*.12)
 let luma=0
 for(let n=0;n<cap*W;n++)if(pixels[n]===4)luma+=lum(n*4)
 const mean=mode==='live'&&previousLight?previousLight*.63+.37*luma/count:luma/count
 previousLight=mean
 // Estimate the torso axis from many scanlines so a raised sleeve has little leverage.
 const body=bodyAxis(pixels,W,H,top,bottom,left,right)
 if(isCoat()){
  const shape=coatGeometry(W,H)
  if(!shape){activeMask=false;sayFabric(tracker?'Face forward with both shoulders in view.':startingPose?'Loading sleeve tracking…':'Sleeve tracking unavailable. Tap Bomber to retry.');return}
  jacketPixels(frame,tex,W,H,pixels,shape,mean,solid)
  layerCtx.putImageData(frame,0,0);activeMask=true
  sayFabric('Jacket preview · Keep your shoulders and wrists in view.')
  return
 }

 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const n=y*W+x,k=n*4
  if(y>=cap||pixels[n]!==4){data[k+3]=0;continue}
  const light=lum(k),ratio=(light+24)/(mean+24),fold=clamp((ratio-1)*.75,-.52,.45)
  const v=clamp((y-top)/bh),axis=body[0]+(v-.5)*body[2]
  const u=clamp(.5+(x-axis)/body[1])

  const tx=Math.round(599*clamp(.22+u*.56+fold*.023,.2,.8))
  const ty=Math.round(599*clamp(.23+v*.70+fold*.018,.21,.94))
  let offset=(ty*600+tx)*4
  if(tex[offset+3]<125)offset=(Math.max(175,ty)*600+tx)*4
  const edge=(pixels[n-1]===4)+(pixels[n+1]===4)+(pixels[n+W]===4)+(pixels[n-W]===4)
  for(let c=0;c<3;c++){
   const color=solid?solid[c]:tex[offset+c]
   data[k+c]=color*(1+fold)+Math.max(0,light-mean)*.09
  }
  data[k+3]=edge>=4?255:edge*58
 }
 layerCtx.putImageData(frame,0,0);activeMask=true
 const now=performance.now()
 if(mode!=='live'||now-frameTime>1100){
  sayFabric(mode==='live'?'Live · Fabric mapped on your device':'Fabric mapped on your device')
  frameTime=now
 }
}
function renderFabric(g,x,y,w,h){
 if(!segmenter)return
 const now=performance.now(),live=mode==='live'
 if(cacheKey!==source||!live||now-lastFabric>=32){
  try{
   if(cacheKey!==source||live)captureMask(source.videoWidth||source.width,source.videoHeight||source.height)
   dyeFabric(w,h);lastFabric=now
  }catch(error){
   console.error('Fabric transfer',error);activeMask=false;segmenter.close();segmenter=null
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
 if(!source||!shirt||!view.width||!view.height)return
 const {x,y,w,h}=box(),g=ctx
 g.fillStyle='#e6e3db';g.fillRect(0,0,view.width,view.height)
 if(ai?.frame&&!original){
  const f=ai.frame,s=Math.min(view.width/f.width,view.height/f.height)
  g.drawImage(f,(view.width-f.width*s)/2,(view.height-f.height*s)/2,f.width*s,f.height*s);return
 }
 g.save();if(mode==='live'){g.translate(view.width,0);g.scale(-1,1)}g.drawImage(source,x,y,w,h);g.restore()
 if(original||ai)return
 if(fabric)return renderFabric(g,x,y,w,h)
 if(!fit&&mode!=='demo')return
 drawFit(g,{x,y,w,h})
}
new ResizeObserver(()=>{view.width=view.clientWidth*2;view.height=view.clientHeight*2;render()}).observe(view)
view.onpointerdown=e=>{if(fabric||ai)return;view.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,dx,dy]}
view.onpointermove=e=>{if(!drag||!source)return;const {w,h}=box();dx=drag[2]+2*(e.clientX-drag[0])/w;dy=drag[3]+2*(e.clientY-drag[1])/h;render()}
view.onlostpointercapture=()=>drag=null
function compare(v){original=v;$('compare').textContent=v?'Show look':'Show original';render()}
$('compare').onclick=()=>compare(!original)
$('save').onclick=()=>{const a=document.createElement('a');a.download='look.jpg';a.href=view.toDataURL('image/jpeg',.94);a.click()}
function clearPose(){pose=fit=previousPose=null}
function detect(){
 const result=tracker.detect(source)
 const p=result.landmarks[0]
 const m=mode==='live',w=source.videoWidth||source.width,h=source.videoHeight||source.height
 {
  let problem=''
  if(!p||Math.min(p[11].visibility,p[12].visibility)<.6)problem='Face the camera and keep both shoulders visible.'
  else{
   const span=Math.hypot((p[11].x-p[12].x)*w,(p[11].y-p[12].y)*h)
   const level=(p[11].y+p[12].y)/2
   if(span>w*.68||level+span/h*1.02>1||Math.min(p[11].x,p[12].x)<.07||Math.max(p[11].x,p[12].x)>.93)problem=m?'Step back until your waist and both arms are visible.':'Choose a wider photo showing your waist and both arms.'
   else if(span<w*.12||p[11].x<=p[12].x)problem='Face forward and move closer.'
  }
  if(problem){clearPose();note(problem);return}
  pose=p.map((_,i)=>{
   const n=p[m||!i?i:i%2?i+1:i-1],old=previousPose?.[i]
   const tx=m?1-n.x:n.x,ty=n.y
   const a=old&&m?clamp(Math.hypot(tx-old.x,ty-old.y)*9,.32,.95):1
   return {...n,x:old?old.x+(tx-old.x)*a:tx,y:old?old.y+(ty-old.y)*a:ty}
  })
  previousPose=pose
  const a=pose[11],b=pose[12],cx=(a.x+b.x)/2,cy=(a.y+b.y)/2
  const span=Math.hypot((b.x-a.x)*w,(b.y-a.y)*h)
  const hips=(pose[23].y+pose[24].y)/2
  const length=clamp((hips-cy)*h*1.25,span*1.46,span*1.68)
  fit=[cx,cy,span/w,length/h,Math.atan2((b.y-a.y)*h,(b.x-a.x)*w)]
  note('Tracking shoulders, arms and waist. Stay front-facing for the best preview.')
 }
}
function toggle(on){tracking=on;$('track').textContent=on?'Stop tracking':'Enable body tracking'}
$('track').onclick=async()=>{
 if(tracking){toggle(false);clearPose();render();note('Tracking off.');return}
 $('track').disabled=true;note('Loading pose model…')
 try{
 await ensurePose()
 if(!ai&&!fabric){toggle(true);detect();render()}
 }catch(err){console.error('Pose tracking',err);clearPose();toggle(false);render();note('Tracking unavailable. Check your connection and retry.')}
 finally{$('track').disabled=false}
}
function loop(t){
 if(mode!=='live')return
 if(cam.readyState>=2&&previous!==cam.currentTime&&(!fabric||ai||original||!segmenter||t-lastFabric>=32)){
 previous=cam.currentTime
 if(tracking&&!ai&&t-last>52){last=t;try{detect()}catch{clearPose();toggle(false);note('Tracking paused. Retry body tracking.')}}
 render()
 }
 request=requestAnimationFrame(loop)
}
function switchTo(id,img,forAI=false){
 stopAI();cancelAnimationFrame(request)
 if(id!=='live'){stream?.getTracks().forEach(t=>t.stop());cam.srcObject=null;stream=null}
 mode=id;source=img;$('hem').value=id==='demo'?86:100;invalidateFabric();clearPose();previous=-1;compare(false);reset()
 for(const key of ['demo','photo','live'])$(key).classList.toggle('active',key===mode)
 $('live').textContent=id==='live'?'Stop camera':'Live camera'
 note(id==='demo'?'Drag the top to position it. Preview only, not a size prediction.':'Keep your torso visible. Enable tracking or drag the garment.')
 if(forAI||fabric){toggle(false);clearPose();$('guide').hidden=true}else if(tracking){try{detect();render()}catch{clearPose();toggle(false);render();note('Tracking paused. Retry body tracking.')}}else if(!ai&&!$('track').disabled&&id!=='demo')$('track').click()
 if(id==='live')request=requestAnimationFrame(loop)
}
$('demo').onclick=()=>switchTo('demo',model)
async function startCamera(forAI=false){
 if(mode==='live')return forAI?true:switchTo('demo',model)
 $('live').disabled=true
 try{
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:960},frameRate:{ideal:30}},audio:false})
 cam.srcObject=stream;await cam.play();switchTo('live',cam,forAI);return true
 }catch{stream?.getTracks().forEach(t=>t.stop());sayFabric('Camera unavailable. Allow camera access and retry.');note('Camera unavailable. Allow access or select My photo.')}
 finally{$('live').disabled=false}
}
$('live').onclick=()=>startCamera()
window.addEventListener('pagehide',()=>{stopAI();stream?.getTracks().forEach(t=>t.stop())})
function select(img,button){const restart=!!ai;stopAI();flatColor='';shirt=img;selected=button;if(isCoat()){
  if(!fabric&&!ai)changeFabric(true)
  prepareCoat()
 }
 $('meshMode').disabled=isCoat()
 $('waist').parentElement.hidden=$('limit').hidden=isCoat()
 if(!fabric)reset();lastFabric=-Infinity;for(const b of $('items').children)b.setAttribute('aria-pressed',String(b===button));compare(false);if(restart)connectAI()}
for(const [button,input] of [['photo','person'],['upload','topfile']]){
 $(button).onclick=()=>$(input).click()
 $(input).onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return
 if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>15000000)return note('Select a PNG, JPG or WebP under 15 MB.')
 const url=URL.createObjectURL(f)
 try{const img=await image(url);if(input==='person')switchTo('photo',img);else{select(cutout(img),null);if(!ai)note('Custom top loaded. Drag it into position.')}}catch(err){note(err.message)}finally{URL.revokeObjectURL(url)}
 }
}
async function init(){
 const cfg=window.catalog||await (await fetch('catalog.json',{cache:'no-cache'})).json()
 window.localPose=cfg.localPose; $("brand").textContent=cfg.brand
 model=source=await image(cfg.model||'model.jpg?v=52')
 for(const product of cfg.products){
 const button=document.createElement('button'),img=await image(product.image)
 button.dataset.kind=product.kind||'top';button.append(img,document.createTextNode(product.name));img.alt='';$('items').append(button)
 button.onclick=()=>select(img,button)
 if(!shirt||params.get('sku')===product.id)select(img,button)
 }
 $('hem').value=86;checkGPU();changeFabric(true)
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
 return 'Replace only the person’s top with '+garment+'. Match the reference garment when supplied. Keep the face, hair, hands, body proportions, motion and background unchanged. Make the fabric follow the shoulders and arms with natural folds, lighting and shadows.'
}
let online=false,checking=false
async function checkGPU(){
 if(checking||ai)return
 $('gpu').hidden=false;checking=true;online=false
 const state=$('gpuStatus')
 $('ai').disabled=true
 try{
  if(!['127.0.0.1','localhost'].includes(location.hostname)){$('gpu').hidden=true;
   state.textContent='AI offline · Open your own running LOOM server to change outfits. This page has AR only.'
   $('probe').hidden=true
   return
  }
  state.textContent='Checking your GPU…'
  const r=await fetch('/api/v1/health',{cache:'no-store',signal:AbortSignal.timeout(4500)})
  const info=await r.json()
  online=r.ok&&info.engine==='loom'&&info.gpu==='ready'
  state.textContent=online?'GPU ready · Your camera and garment will go to this LOOM server.':({disabled:'GPU mode off · Start with bash loom.sh run.',loading:'Model loading · Check again shortly.',error:'Model failed to load. Check the GPU console.'}[info.gpu]||'GPU offline or warming up. Check again shortly.')
 }catch{state.textContent='Could not reach your LOOM server.'}
 finally{checking=false;$('ai').disabled=!online}
}
$('probe').onclick=checkGPU
init().catch(()=>note('Could not load the catalog. Check product files and restart the server.'))

// The operator must explicitly enable a same-origin WebSocket reverse proxy.
function stopAI(reason){
 if(!ai)return
 const job=ai;ai=null;clearInterval(job.timer);clearTimeout(job.timeout);clearInterval(job.ping)
 if(job.ws.readyState===1)job.send({type:'stop'})
 job.ws.close();job.frame?.close()
 $('privacy').textContent='On-device preview';$('ai').textContent='Start AI outfit change';$('arControls').hidden=fabric;$('clothOptions').hidden=!fabric;$('modes').hidden=false;$('note').hidden=fabric;$('save').disabled=false
 note(reason||'AI stopped.');render();if(reason&&mode==='live'){switchTo('demo',model);note(reason);checkGPU()}
}
$('ai').onclick=async()=>{
 if(ai){switchTo('demo',model);return}
 if(!online||!shirt||$('live').disabled)return
 if(!confirm('Send video and garment images to your LOOM server at '+location.host+'? Switching tops sends the new selection. Stop AI ends the camera.'))return
 $('ai').disabled=true
 try{if(await startCamera(true))connectAI()}finally{$('ai').disabled=false}
}
function connectAI(){
 compare(false);clearPose();toggle(false);$('arControls').hidden=true;$('clothOptions').hidden=true;$('modes').hidden=true;$('note').hidden=false;$('save').disabled=true
 const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
 const send=msg=>ws.send(JSON.stringify({session_id:'1',...msg}))
 const job=ai={ws,send};$('guide').hidden=true;let seq=0,recv=0,busy=false,decoding=false
 $('privacy').textContent='AI • connecting';$('ai').textContent='Stop AI & camera';note('Connecting to server…')
 const guard=()=>{clearTimeout(job.timeout);job.timeout=setTimeout(()=>{if(ai===job)stopAI('Server timed out.')},60000)}
 guard()
 ws.onclose=()=>{if(ai===job)stopAI('Server disconnected. Check the GPU service.')}
 ws.onmessage=async e=>{
 if(ai!==job)return
 try{
 if(typeof e.data!=='string'){
  recv++;send({type:'ack',recv});guard()
  if(decoding)return
  decoding=true
  const f=await createImageBitmap(e.data)
  decoding=false
  if(job!==ai)return f.close()
  job.frame?.close();job.frame=f;$('save').disabled=false;$('privacy').textContent='AI • live';render();note('AI video active. Select another top to change outfits.');return
 }
 const msg=JSON.parse(e.data)
 if(msg.type==='queue_position')note('Waiting for a GPU session…')
 if(msg.type==='session_granted'){
  const refImage=garmentReference()
  send({type:'start',prompt:outfitPrompt(),width:840,height:480,fps:24,num_inference_steps:2,seed:42,use_pe:false,detection_mode:'off',kv_reset_frames:600,input_codec:'mjpeg',output_codec:'mjpeg',output_quality:85,ref_image:refImage})
 }
 if(msg.type==='started'&&!job.timer){
  const c=sheet(msg.width||840,msg.height||480),g=c.getContext('2d')
  note('Processing camera frames…')
  job.ping=setInterval(()=>send({type:'ping',t:Date.now(),recv,rtt:0}),2500)
  job.timer=setInterval(()=>{
   if(busy||ws.readyState!==1||ws.bufferedAmount>350000||cam.readyState<2)return
   const s=Math.min(c.width/cam.videoWidth,c.height/cam.videoHeight),w=cam.videoWidth*s,h=cam.videoHeight*s
   g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.save();g.translate(c.width,0);g.scale(-1,1);g.drawImage(cam,(c.width-w)/2,(c.height-h)/2,w,h);g.restore()
   busy=true;c.toBlob(blob=>{busy=false;if(blob&&ai===job&&ws.readyState===1){send({type:'frame_meta',seq:++seq,t_capture_ms:Date.now()});ws.send(blob)}},'image/jpeg',.85)
  },1000/24)
 }
 if(['error','session_timeout','session_reset'].includes(msg.type))stopAI(msg.message||'Server session ended.')
 }catch{if(ai===job)stopAI('Unexpected server response. Check JoyAI version.')}
 }
}
