import os
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,base64
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 t=b.new_page(viewport={'width':1200,'height':850})
 errors=[]
 t.on('pageerror',lambda e: errors.append(str(e)))
 url='http://127.0.0.1:3000/'
 for u in [(Path.cwd().parent/'Loom-TryOn.html').as_uri(),url]:
  t.goto(u);t.wait_for_selector('#items button:nth-child(3)')
  assert t.locator('#ai').is_disabled()
  assert not t.locator('#joyHost').count()
  t.click('#items button:nth-child(2)');t.click('#compare');t.click('#compare')
  t.set_input_files('#person','docs/model.jpg');t.wait_for_selector('#photo.active')
  t.set_input_files('#topfile','docs/clay.png');t.wait_for_function("document.querySelectorAll('#items [aria-pressed=true]').length===0")
  with t.expect_download() as d:t.click('#save')
  assert d.value.path().stat().st_size>10000
 t.set_viewport_size({'width':390,'height':830})
 t.goto(url+'?sku=clay');t.wait_for_selector('#items button:nth-child(3)[aria-pressed=true]')
 assert t.evaluate('document.documentElement.scrollWidth')<=390
 t.goto(url+'shop.html');t.click('button');t.frame_locator('iframe').locator('#items button').first.wait_for();t.click('dialog button')
 t.goto(url);t.click('#live');t.wait_for_selector('#live.active',timeout=5000);t.click('#live')
 assert t.evaluate('cam.srcObject===null')
 messages=[]
 def fake(ws):
  def receive(msg):
   if isinstance(msg,str):
    m=json.loads(msg);messages.append(m['type'])
    if m['type']=='start':
     assert m['ref_image'].startswith('data:image/jpeg')
     ws.send('{"type":"started","ref_image":true,"input_codec":"mjpeg","output_codec":"mjpeg"}')
   else:ws.send(Path('docs/model.jpg').read_bytes())
  ws.on_message(receive);ws.send('{"type":"session_granted"}')
 t.route_web_socket('**/ws',fake)
 t.route('**/api/v1/health',lambda route:route.fulfill(json={'engine':'loom','gpu':'ready'}))
 t.on('dialog',lambda d:d.accept())
 t.goto(url);t.click('#ai')
 t.get_by_text('AI video active',exact=False).wait_for(timeout=5000)
 t.click('#items button:nth-child(2)');t.wait_for_timeout(600);t.click('#ai');t.wait_for_timeout(200)
 assert messages.count('start')==2 and t.evaluate('cam.srcObject===null')
 print(messages[:8],errors)
 assert {'start','frame_meta','ack','stop'}<=set(messages) and not errors
 b.close()
