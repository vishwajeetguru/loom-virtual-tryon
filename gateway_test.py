"""Loopback integration test. No GPU, webcam or external requests."""
import asyncio, json, os, subprocess, urllib.request
from websockets.asyncio.server import serve
from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus
async def run():
    ready=False
    key=os.urandom(32).hex()
    studio='https://studio.example.org'
    host='gpu.example.org'
    async def request(conn,req):
        if req.path=='/health':
            return conn.respond(200,json.dumps(dict(ok=True,runtime_loaded=ready)))
    async def handler(ws):
        await ws.send('{"type":"session_granted"}')
        assert json.loads(await ws.recv())['type']=='start'
        await ws.send('{"type":"started"}')
        assert await ws.recv()==b'frame'
        await ws.send(b'result')
        assert json.loads(await ws.recv())['type']=='stop'
    async with serve(handler,'127.0.0.1',18304,process_request=request):
        p=subprocess.Popen(['node','server.mjs'],env=dict(os.environ,PORT='18303',LOOM_PUBLIC_HOST=host,LOOM_PAIR_KEY=key,LOOM_STUDIO_ORIGIN=studio,LOOM_GPU='1',LOOM_WORKER_PORT='18304'),stdout=subprocess.PIPE)
        try:
            assert b'LOOM' in p.stdout.readline()
            origin='http://127.0.0.1:18303'
            def health():
                return json.load(urllib.request.urlopen(origin+'/api/v1/health',timeout=4))['gpu']
            assert await asyncio.to_thread(health)=='loading'
            url='ws://127.0.0.1:18303/ws'
            for source,status in [(origin,503),('https://example.org',403)]:
                try:
                    async with connect(url,origin=source,proxy=None):raise AssertionError('unexpected connection')
                except InvalidStatus as e:assert e.response.status_code==status
            ready=True
            assert await asyncio.to_thread(health)=='ready'
            async with connect(url,origin=origin,proxy=None) as ws:
                assert json.loads(await ws.recv())['type']=='session_granted'
                await ws.send('{"type":"start"}')
                assert json.loads(await ws.recv())['type']=='started'
                await ws.send(b'frame')
                assert await ws.recv()==b'result'
                await ws.send('{"type":"stop"}')
            def paired(token,method='GET'):
                headers={'Host':host,'Origin':studio,'X-Forwarded-Proto':'https','Authorization':'Bearer '+token}
                req=urllib.request.Request(origin+'/api/v1/health',headers=headers,method=method)
                try:
                    with urllib.request.urlopen(req,timeout=4) as r:
                        assert r.headers['Access-Control-Allow-Origin']==studio
                        if method=='GET':assert json.load(r)['gpu']=='ready'
                        return r.status
                except urllib.error.HTTPError as e:return e.code
            assert await asyncio.to_thread(paired,'','OPTIONS')==204
            assert await asyncio.to_thread(paired,'0'*64)==401
            assert await asyncio.to_thread(paired,key)==200
            def remote(token,source=studio,proto='https'):
                return connect('ws://'+host+'/ws',host='127.0.0.1',port=18303,origin=source,proxy=None,
                    additional_headers={'X-Forwarded-Proto':proto},subprotocols=['loom-v1','auth-'+token])
            for rejected in [remote('0'*64),remote(key,'https://other.example.org'),remote(key,proto='http')]:
                try:
                    async with rejected:raise AssertionError('unexpected remote access')
                except InvalidStatus as e:assert e.response.status_code==403
            async with remote(key) as ws:
                assert ws.subprotocol=='loom-v1'
                assert json.loads(await ws.recv())['type']=='session_granted'
                await ws.send('{"type":"start"}')
                assert json.loads(await ws.recv())['type']=='started'
                await ws.send(b'frame')
                assert await ws.recv()==b'result'
                await ws.send('{"type":"stop"}')
            print('PASS: paired gateway, preflight, wrong key, origin and TLS guards')
            print('PASS: loading, origin, readiness, handshake, binary stream, stop')
        finally:
            p.terminate();p.wait()
asyncio.run(run())
