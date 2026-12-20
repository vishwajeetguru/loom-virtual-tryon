import {timingSafeEqual} from 'node:crypto'
import http from 'node:http'
import fs from 'node:fs'
const read=name=>fs.readFileSync(new URL('./docs/'+name,import.meta.url))
const port=Number(process.env.PORT||3000)
const types={html:'text/html; charset=utf-8',mjs:'text/javascript',js:'text/javascript',json:'application/json',png:'image/png',jpg:'image/jpeg',webp:'image/webp',wasm:'application/wasm',task:'application/octet-stream'}
const local=new Set(['127.0.0.1','localhost'].map(host=>host+':'+port))
const worker='http://127.0.0.1:'+Number(process.env.LOOM_WORKER_PORT||8080)
// Optional TLS reverse proxy. The public studio is never given a built-in key.
const publicHost=process.env.LOOM_PUBLIC_HOST
const studio=process.env.LOOM_STUDIO_ORIGIN||'https://vishwajeetguru.github.io'
const key=process.env.LOOM_PAIR_KEY||''
delete process.env.LOOM_PAIR_KEY
if(publicHost&&(!/^[a-z0-9.-]+(:[0-9]+)?$/.test(publicHost)||!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(studio)||!/^[a-f0-9]{64}$/.test(key)))throw Error('Set LOOM_PUBLIC_HOST, HTTPS studio origin and 64 hex digit LOOM_PAIR_KEY')
function remote(req){
 return !!publicHost&&req.headers.host===publicHost&&req.headers.origin===studio&&req.headers['x-forwarded-proto']==='https'
}
function matches(value){
 return !!publicHost&&/^[a-f0-9]{64}$/.test(value||'')&&timingSafeEqual(Buffer.from(value),Buffer.from(key))
}
async function probe(){
 if(process.env.LOOM_GPU!=='1')return 'disabled'
 try{
  const r=await fetch(worker+'/health',{signal:AbortSignal.timeout(2500),redirect:'error'})
  const status=await r.json()
  if(!r.ok||status.ok!==true)return 'error'
  return status.runtime_loaded===true?'ready':'loading'
 }catch{return 'offline'}
}
const app=http.createServer(async(req,res)=>{
 const path=new URL('http://localhost'+req.url).pathname
 const file=path==='/'?'index.html':path==='/api/v1/products'?'catalog.json':path.slice(1)
 res.setHeader('X-Content-Type-Options','nosniff')
 if(path==='/api/v1/health'&&remote(req)){
  res.setHeader('Access-Control-Allow-Origin',studio)
  res.setHeader('Vary','Origin')
  res.setHeader('Access-Control-Allow-Headers','Authorization')
  res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS')
  if(req.method==='OPTIONS')return res.writeHead(204).end()
  if(!matches(/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]))return res.writeHead(401).end()
 }else if(path==='/api/v1/health'&&!local.has(req.headers.host))return res.writeHead(403).end()
 if(!['HEAD','GET'].includes(req.method))return res.writeHead(405).end()
 if(path==='/api/v1/health'){

  return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,engine:'loom',gpu:await probe()}))
 }
 res.setHeader('Access-Control-Allow-Origin','*')
 const ext=file.split('.').pop()
 if(!/^[\w.-]+\.[a-z]+$/.test(file)||!Object.hasOwn(types,ext))return res.writeHead(404).end()
 try{const body=read(file);res.writeHead(200,{'Content-Type':types[ext]}).end(body)}catch{res.writeHead(404).end()}
})
// Only the local studio may open a stream. Never forward cookies or other HTTP paths.
app.on('upgrade',async(req,socket,head)=>{
 socket.on('error',()=>socket.destroy())
 const reject=code=>socket.end('HTTP/1.1 '+code+'\r\nConnection: close\r\n\r\n')
 const here=local.has(req.headers.host)&&req.headers.origin==='http://'+req.headers.host
 const paired=remote(req)&&matches(/^loom-v1, *auth-([a-f0-9]{64})$/.exec(req.headers['sec-websocket-protocol']||'')?.[1])
 if(req.url!=='/ws'||(!here&&!paired)||
 req.headers.upgrade?.toLowerCase()!=='websocket'||!req.headers['sec-websocket-key'])return reject('403 Forbidden')
 if(await probe()!=='ready')return reject('503 Unavailable')
 if(socket.destroyed)return
 const proxy=http.request(worker+'/ws',{headers:{Connection:'Upgrade',Upgrade:'websocket',
 'Sec-WebSocket-Key':req.headers['sec-websocket-key'],'Sec-WebSocket-Version':'13'}})
 proxy.setTimeout(8000,()=>proxy.destroy())
 proxy.on('error',()=>socket.destroy())
 proxy.on('response',res=>{res.resume();reject('502 Bad Gateway')})
 proxy.on('upgrade',(res,remote,early)=>{
  remote.setTimeout(0)
  remote.on('error',()=>socket.destroy())
  remote.on('close',()=>socket.destroy())
  socket.on('close',()=>remote.destroy())
  if(socket.destroyed)return remote.destroy()
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+res.headers['sec-websocket-accept']+'\r\n'+(paired?'Sec-WebSocket-Protocol: loom-v1\r\n':'')+'\r\n')
  if(early.length)socket.write(early)
  if(head.length)remote.write(head)
  socket.pipe(remote).pipe(socket)
 })
 proxy.end()
})
app.listen(port,process.env.LOOM_GPU==='1'?'127.0.0.1':process.env.HOST||'127.0.0.1',()=>console.log('LOOM http://127.0.0.1:'+port))
