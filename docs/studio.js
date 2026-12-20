'use strict'
const $=id=>document.getElementById(id), view=$('view'), ctx=view.getContext('2d'),cam=$('cam'),params=new URLSearchParams(location.search)
const note=t=>$('note').textContent=t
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
function render(){
 if(!source||!shirt)return
 const {x,y,w,h}=box(),g=ctx
 g.fillStyle='#e6e3db';g.fillRect(0,0,view.width,view.height)
 if(ai?.frame&&!original){
  const f=ai.frame,s=Math.min(view.width/f.width,view.height/f.height)
  g.drawImage(f,(view.width-f.width*s)/2,(view.height-f.height*s)/2,f.width*s,f.height*s);return
 }
 g.save();if(mode==='live'){g.translate(view.width,0);g.scale(-1,1)}g.drawImage(source,x,y,w,h);g.restore()
 if(original||ai||tracking&&!fit&&mode==='live')return
 const [cx,cy,width,height,angle]=fit|| (mode==='demo'?[.496,.309,.55,.455,0]:[.5,.34,.62,.62*w/h,0])
 const a=width*w*adjustments.Width/100,b=height*h*adjustments.Length/100
 g.save();g.translate(x+(cx+dx)*w,y+(cy+dy)*h);g.rotate(angle+adjustments.Angle*Math.PI/180)
 g.shadowColor='#100b0638';g.shadowBlur=w*.009;g.shadowOffsetY=h*.005;g.drawImage(shirt,-a/2,-b*.16,a,b);g.restore()
}
new ResizeObserver(()=>{view.width=view.clientWidth*2;view.height=view.clientHeight*2;render()}).observe(view)
view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,dx,dy]}
view.onpointermove=e=>{if(!drag||!source)return;const {w,h}=box();dx=drag[2]+2*(e.clientX-drag[0])/w;dy=drag[3]+2*(e.clientY-drag[1])/h;render()}
view.onlostpointercapture=()=>drag=null
function compare(v){original=v;$('compare').textContent=v?'Show look':'Show original';render()}
$('compare').onclick=()=>compare(!original)
$('save').onclick=()=>{const a=document.createElement('a');a.download='look.jpg';a.href=view.toDataURL('image/jpeg',.94);a.click()}
function detect(){
 const p=tracker.detect(source).landmarks[0]
 if(!p||Math.min(p[11].visibility,p[12].visibility)<.5){fit=null;note('Face the camera with both shoulders visible. Drag manually if needed.');return}
 const w=source.videoWidth||source.width,h=source.videoHeight||source.height,m=mode==='live',a=p[11],b=p[12],span=Math.hypot((a.x-b.x)*w,(a.y-b.y)*h)
 const center=(a.x+b.x)/2,level=(a.y+b.y)/2,hip=(p[23].y+p[24].y)/2
 const length=Math.max(1.34*span,Math.min(1.95*span,(hip-level)*h*1.22))
 const target=[m?1-center:center,level,span*1.97/w,length/h,(m?-1:1)*Math.atan2((a.y-b.y)*h,Math.abs(a.x-b.x)*w)]
 fit=fit&&m?target.map((v,i)=>fit[i]*.58+v*.42):target
 note('Shoulders detected. Drag or adjust the sliders to refine placement.')
}
function toggle(on){tracking=on;$('track').textContent=on?'Stop tracking':'Enable body tracking'}
$('track').onclick=async()=>{
 if(tracking){toggle(false);return}
 $('track').disabled=true;note('Loading pose model…')
 try{
 if(!tracker){
 const root=window.localPose?".":'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304'
 const {FilesetResolver,PoseLandmarker}=await import(root+'/vision_bundle.mjs')
 tracker=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(window.localPose?".":root+"/wasm"),{baseOptions:{modelAssetPath:window.localPose?"pose.task":'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'IMAGE',numPoses:1})
 }
 toggle(true);detect();render()
 }catch{toggle(false);note('Tracking unavailable. Check internet access or drag the top manually.')}
 finally{$('track').disabled=false}
}
function loop(t){
 if(mode!=='live')return
 if(cam.readyState>=2&&previous!==cam.currentTime){
 previous=cam.currentTime
 if(tracking&&!ai&&t-last>66){last=t;try{detect()}catch{toggle(false);note('Tracking paused. Use manual placement.')}}
 render()
 }
 request=requestAnimationFrame(loop)
}
function switchTo(id,img){
 stopAI();cancelAnimationFrame(request)
 if(id!=='live'){stream?.getTracks().forEach(t=>t.stop());cam.srcObject=null;stream=null}
 mode=id;source=img;fit=null;compare(false);reset()
 for(const key of ['demo','photo','live'])$(key).classList.toggle('active',key===mode)
 $('live').textContent=id==='live'?'Stop camera':'Live camera'
 note(id==='demo'?'Drag the top to position it. Preview only, not a size prediction.':'Keep your torso visible. Enable tracking or drag the garment.')
 if(tracking)detect()
 if(id==='live')request=requestAnimationFrame(loop)
}
$('demo').onclick=()=>switchTo('demo',model)
$('live').onclick=async()=>{
 if(mode==='live')return switchTo('demo',model)
 $('live').disabled=true
 try{
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:960},height:{ideal:720}},audio:false})
 cam.srcObject=stream;await cam.play();switchTo('live',cam)
 }catch{stream?.getTracks().forEach(t=>t.stop());note('Camera unavailable. Use localhost or HTTPS, allow camera access, or select My photo.')}
 finally{$('live').disabled=false}
}
window.addEventListener('pagehide',()=>{stopAI();stream?.getTracks().forEach(t=>t.stop())})
function select(img,button){stopAI();shirt=img;selected=button;for(const b of $('items').children)b.setAttribute('aria-pressed',String(b===button));compare(false)}
for(const [button,input] of [['photo','person'],['upload','topfile']]){
 $(button).onclick=()=>$(input).click()
 $(input).onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return
 if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>15000000)return note('Select a PNG, JPG or WebP under 15 MB.')
 const url=URL.createObjectURL(f)
 try{const img=await image(url);if(input==='person')switchTo('photo',img);else{select(cutout(img),null);note('Custom top loaded. Drag it into position.')}}catch(err){note(err.message)}finally{URL.revokeObjectURL(url)}
 }
}
async function init(){
 const cfg=window.catalog||await (await fetch('catalog.json')).json()
 window.localPose=cfg.localPose; $("brand").textContent=cfg.brand
 model=source=await image(cfg.model||'model.jpg')
 for(const product of cfg.products){
 const button=document.createElement('button'),img=await image(product.image)
 button.append(img,document.createTextNode(product.name));img.alt='';$('items').append(button)
 button.onclick=()=>select(img,button)
 if(!shirt||params.get('sku')===product.id)select(img,button)
 }
 $('ai').hidden=!cfg.joy
}
init().catch(()=>note('Could not load the catalog. Check product files and restart the server.'))

// The operator must explicitly enable a same-origin WebSocket reverse proxy.
function stopAI(reason){
 if(!ai)return
 const job=ai;ai=null;clearInterval(job.timer);clearTimeout(job.timeout);clearInterval(job.ping)
 if(job.ws.readyState===1)job.send({type:'stop'})
 job.ws.close();job.frame?.close()
 $('privacy').textContent='On-device preview';$('ai').textContent='Start server AI'
 note(reason||'Server stream stopped.');render()
}
$('ai').onclick=()=>{
 if(ai)return stopAI()
 if(mode!=='live')return note('Start Live camera first.')
 if(!confirm('Send live camera frames and this garment to '+location.host+' for AI processing? Stop server AI to end transmission.'))return
 const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
 const send=msg=>ws.send(JSON.stringify({session_id:'1',...msg}))
 const job=ai={ws,send};let seq=0,recv=0,busy=false,decoding=false
 $('privacy').textContent='Server AI • sending video';$('ai').textContent='Stop server AI';note('Connecting to server…')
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
  job.frame?.close();job.frame=f;render();note('Server AI active. Change garments to stop this session.');return
 }
 const msg=JSON.parse(e.data)
 if(msg.type==='queue_position')note('Waiting for a GPU session…')
 if(msg.type==='session_granted'){
  const ref=sheet(640,640),g=ref.getContext('2d'),s=600/Math.max(shirt.naturalWidth||shirt.width,shirt.naturalHeight||shirt.height),w=(shirt.naturalWidth||shirt.width)*s,h=(shirt.naturalHeight||shirt.height)*s
  g.fillStyle='#fff';g.fillRect(0,0,640,640);g.drawImage(shirt,(640-w)/2,(640-h)/2,w,h)
  send({type:'start',prompt:'Replace only the upper body clothing with the exact top in the reference image. Retain face, body, movement and background.',width:840,height:480,fps:24,num_inference_steps:4,seed:42,use_pe:false,detection_mode:'off',kv_reset_frames:0,input_codec:'mjpeg',output_codec:'mjpeg',output_quality:85,ref_image:ref.toDataURL('image/jpeg',.94)})
 }
 if(msg.type==='started'&&!job.timer){
  const c=sheet(msg.width||840,msg.height||480),g=c.getContext('2d')
  note('Processing camera frames…')
  job.ping=setInterval(()=>send({type:'ping',t:Date.now(),recv,rtt:0}),2500)
  job.timer=setInterval(()=>{
   if(busy||ws.readyState!==1||ws.bufferedAmount>350000||cam.readyState<2)return
   const s=Math.min(c.width/cam.videoWidth,c.height/cam.videoHeight),w=cam.videoWidth*s,h=cam.videoHeight*s
   g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.drawImage(cam,(c.width-w)/2,(c.height-h)/2,w,h)
   busy=true;c.toBlob(blob=>{busy=false;if(blob&&ai===job&&ws.readyState===1){send({type:'frame_meta',seq:++seq,t_capture_ms:Date.now()});ws.send(blob)}},'image/jpeg',.85)
  },1000/24)
 }
 if(['error','session_timeout','session_reset'].includes(msg.type))stopAI(msg.message||'Server session ended.')
 }catch{if(ai===job)stopAI('Unexpected server response. Check JoyAI version.')}
 }
}
