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
  t.click('#joyOpen')
  assert t.locator('#joyHost iframe').count()==0
  assert 'forest-green' in t.input_value('#editPrompt')
  assert t.locator('#sample').get_attribute('src').startswith('data:image/jpeg')
  t.route('https://wxdai-joyai-video-edit.hf.space/**',lambda route:route.fulfill(body='Demo test'))
  t.click('#launchJoy')
  assert t.locator('#joyHost iframe').count()==1
  t.click('#exitJoy')
  t.wait_for_selector('#joyHost iframe',state='detached')
  t.click('#items button:nth-child(2)');t.click('#compare');t.click('#compare')
  t.set_input_files('#person','docs/model.jpg');t.wait_for_selector('#photo.active')
  t.set_input_files('#topfile','docs/clay.png');t.get_by_text('Custom top loaded',exact=False).wait_for()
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
     ws.send('{"type":"started"}')
   else:ws.send(Path('docs/model.jpg').read_bytes())
  ws.on_message(receive);ws.send('{"type":"session_granted"}')
 t.route_web_socket('**/ws',fake)
 t.route('**/catalog.json',lambda route:route.fulfill(json={**json.load(open('docs/catalog.json')),'joy':True}))
 t.on('dialog',lambda d:d.accept())
 t.goto(url);t.click('#live');t.wait_for_selector('#live.active');t.click('#ai')
 t.get_by_text('Server AI active',exact=False).wait_for(timeout=5000)
 t.click('#ai');t.click('#live');t.wait_for_timeout(200)
 print(messages[:8],errors)
 assert {'start','frame_meta','ack','stop'}<=set(messages) and not errors
 b.close()
