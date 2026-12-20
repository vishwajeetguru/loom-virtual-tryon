// Check LOOM's real browser protocol against simulated JoyAI events without a GPU.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const js=fs.readFileSync('docs/studio.js','utf8')
const fields={},messages=[],timers=new Map()
const $=id=>fields[id]??={value:'',textContent:''}
let socket,drawn=0
class Socket{
 constructor(url,protocols){socket=this;this.url=url;this.protocols=protocols;this.readyState=1;this.bufferedAmount=0}
 send(x){messages.push(typeof x==='string'?JSON.parse(x):x)}
 close(){this.readyState=3}
}
const ctx={$,crypto,URL,AbortSignal,location:{hostname:'vishwajeetguru.github.io',origin:'https://vishwajeetguru.github.io'},
 WebSocket:Socket,ai:null,confirm:()=>true,init:async()=>{},checkGPU:null,compare(){},render(){drawn++},
 mode:'live',switchTo(id){ctx.mode=id},note:text=>$('note').textContent=text,
 startCamera:async()=>true,fetch:async(url,options)=>{
  assert.equal(url,'https://gpu.example.org/api/v1/health')
  assert.equal(options.headers.Authorization,'Bearer '+'a'.repeat(64))
  return {ok:true,json:async()=>({engine:'loom',gpu:'ready'})}
 },
 setInterval(fn,ms){timers.set(ms,fn);return ms},clearInterval:ms=>timers.delete(ms),setTimeout(){},clearTimeout(){},
 cam:{videoWidth:1280,videoHeight:720,readyState:4},shirt:{width:600,height:800},selected:{textContent:'Forest polo'},
 sheet: (width,height)=>({width,height,getContext:()=>({drawImage(){},fillRect(){},scale(){},save(){},translate(){},restore(){}}),
 toDataURL:()=> 'data:image/jpeg;base64,abc',toBlob:cb=>cb(new Uint8Array([1,2]))}),
 createImageBitmap:async()=>({close(){}})}
vm.runInNewContext(js.slice(js.indexOf('function garmentReference')),ctx)
$('endpoint').value='https://gpu.example.org'
$('pairKey').value='a'.repeat(64)
await $('probe').onclick()
assert.equal($('ai').disabled,false)
const event=msg=>socket.onmessage({data:JSON.stringify(msg)})
for(const accepted of [true,false]){
 await $('ai').onclick()
 assert.equal(socket.url,'wss://gpu.example.org/ws')
 assert.equal(socket.protocols[0],'loom-v1')
 await event({type:'session_granted'})
 const start=messages.at(-1)
 assert(start.ref_image.startsWith('data:image/jpeg'))
 assert(start.prompt.includes('forest-green'))
 assert(!JSON.stringify(start).includes($('pairKey').value))
 await event({type:'started',ref_image:accepted,input_codec:'mjpeg',output_codec:'mjpeg'})
 if(!accepted){assert.equal(timers.size,0);assert.equal(socket.readyState,3);break}
 const tick=timers.get(1000/24)
 tick()
 assert.equal(messages.at(-2).type,'frame_meta')
 await event({type:'session_reset',reason:'kv_reset_frames'})
 assert.equal(socket.readyState,1)
 tick()
 assert.equal(messages.at(-2).seq,2)
 await socket.onmessage({data:new Uint8Array([1,2])})
 assert.equal(messages.at(-1).type,'ack')
 assert.equal(drawn,1)
 ctx.stopAI()
 assert.equal(timers.size,0)
}
console.log('PASS: authenticated worker, garment prompt, reference requirement, streaming across reset, ACK and stop')
