import http from 'node:http'
import fs from 'node:fs'
const read=name=>fs.readFileSync(new URL('./docs/'+name,import.meta.url))
const types={html:'text/html; charset=utf-8',mjs:'text/javascript',js:'text/javascript',json:'application/json',png:'image/png',jpg:'image/jpeg',webp:'image/webp',wasm:'application/wasm',task:'application/octet-stream'}
http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname
 const file=path==='/'?'index.html':path==='/api/v1/products'?'catalog.json':path.slice(1)
 res.setHeader('Access-Control-Allow-Origin','*')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(!['HEAD','GET'].includes(req.method))return res.writeHead(405).end()
 if(path==='/api/v1/health')return res.writeHead(200,{'Content-Type':'application/json'}).end('{"ok":true}')
 const ext=file.split('.').pop()
 if(!/^[\w.-]+\.[a-z]+$/.test(file)||!Object.hasOwn(types,ext))return res.writeHead(404).end()
 try{const body=read(file);res.writeHead(200,{'Content-Type':types[ext]}).end(body)}catch{res.writeHead(404).end()}
}).listen(process.env.PORT||3000,process.env.HOST||'127.0.0.1',()=>console.log('Fitting room ready'))
