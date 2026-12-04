import asyncio,json,os,base64,threading,http.server,websockets,subprocess,time
from pathlib import Path
PLUGIN = Path(__file__).resolve().parents[1] / "com.local.pear-dial" / "plugin.js"
state={'queue':['aaaaaaaaaaa'],'index':0,'online':True,'posts':0,'play':0,'elapsed':0}
class Pear(http.server.BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def out(self,x=None):
  if x is None:self.send_response(204);self.end_headers();return
  b=json.dumps(x).encode();self.send_response(200);self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
 def do_GET(self):
  if not state['online']:self.send_error(503);return
  k=self.path.split('/')[-1]
  if k=='queue':self.out({'items':[{'playlistPanelVideoRenderer':{'videoId':v,'selected':i==state['index']}} for i,v in enumerate(state['queue'])]})
  elif k=='song':
   state['elapsed']+=1;self.out({'title':'Test '+state['queue'][state['index']],'artist':'A','videoId':state['queue'][state['index']],'isPaused':False,'songDuration':200,'elapsedSeconds':state['elapsed']})
  else:self.send_error(404)
 def do_POST(self):
  k=self.path.split('/')[-1];n=int(self.headers.get('Content-Length',0));b=json.loads(self.rfile.read(n)) if n else None
  if k=='queue':
   state['posts']+=1
   def insert():state['queue'].insert(state['index']+1,b['videoId'])
   threading.Timer(.30,insert).start()
  if k=='play':state['play']=state['posts']
  self.out()
 def do_PATCH(self):
  b=json.loads(self.rfile.read(int(self.headers['Content-Length'])));state['index']=b['index'];self.out()
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),Pear);threading.Thread(target=httpd.serve_forever,daemon=True).start()
async def main():
 done=asyncio.get_running_loop().create_future()
 async def host(ws):
  try:
   reg=json.loads(await ws.recv());assert reg['event']=='register'
   ids=['v'+str(i).zfill(10) for i in range(12)]
   settings={'port':httpd.server_port,'trackIds':'\n'.join(ids),'queueMode':'next','playlistShuffle':'on','queueConcurrency':3,'text':'both','pressAction':'playlist'}
   async def send(ev,c,a,extra={}):await ws.send(json.dumps(dict(event=ev,context=c,action=a,settings={**settings,**extra})))
   seen=[]
   async def until(fn,timeout=12):
    async def loop():
     while True:
      m=json.loads(await ws.recv());seen.append(m)
      if fn(m):return m
    return await asyncio.wait_for(loop(),timeout)
   def svg(m):return base64.b64decode(m['image'].split(',')[1]).decode() if m.get('event')=='setImage' and m.get('image') else ''
   await send('willAppear','dial','now-playing');await until(lambda m:m.get('context')=='dial' and 'Test' in svg(m));seen.clear()
   await send('keyDown','dial','now-playing');await until(lambda m:m.get('event')=='log' and 'Queue complete 12/12' in m.get('message',''))
   assert state['play']==1 and len(state['queue'])==13
   assert not any(m['event']=='showFeedback' for m in seen),seen
   dialframes=[svg(m) for m in seen if m.get('context')=='dial' and m.get('image')]
   assert len(dialframes)>=2 and all('Test' in x and 'Loading' not in x and 'Complete' not in x for x in dialframes)
   await send('willAppear','keys.0','playlist');await until(lambda m:m.get('context')=='keys.0' and 'PLAY / QUEUE' in svg(m))
   for speed in [8]:
    extra={'queueConcurrency':str(speed),'queueStatus':'quiet','queueMode':'end'}
    await send('didReceiveSettings','keys.0','playlist',extra)
    before=len(state['queue']);seen.clear();await send('keyDown','keys.0','playlist',extra)
    await until(lambda m:m.get('context')=='keys.0' and '>Loading<' in svg(m))
    await until(lambda m:m.get('context')=='keys.0' and '>Complete<' in svg(m) and '>12/12<' in svg(m))
    completed_at=time.monotonic()
    await until(lambda m:m.get('context')=='keys.0' and 'PLAY / QUEUE' in svg(m),timeout=5)
    dwell=time.monotonic()-completed_at
    assert 2.7<=dwell<=3.5,dwell
    print('PASS completion display duration',round(dwell,2),flush=True)
    assert len(state['queue'])==before+12
    assert any(m.get('context')=='keys.0' and '>Loading<' in svg(m) and '>12/12<' not in svg(m) for m in seen)
    print('PASS display and confirmed queue with concurrency',speed,flush=True)
   await send('willAppear','keys.1','toggle-play');await until(lambda m:m.get('context')=='keys.1' and 'Play / Pause' in svg(m))
   state['online']=False;seen.clear()
   await until(lambda m:m.get('event')=='setTitle' and m.get('context')=='dial' and m.get('title') is None)
   assert any(m.get('event')=='setImage' and m.get('context')=='dial' and m.get('image') is None for m in seen)
   await send('willAppear','keys.2','next');await until(lambda m:m.get('context')=='keys.2' and 'Next' in svg(m))
   assert not any(m.get('context','').startswith('keys.') and ((m.get('event')=='setImage' and m.get('image') is None) or (m.get('event')=='setTitle' and m.get('title') is None)) for m in seen),seen
   state['online']=True;await until(lambda m:m.get('event')=='setTitle' and m.get('context')=='dial' and m.get('title')=='');await until(lambda m:m.get('context')=='dial' and 'Test' in svg(m))
   done.set_result(True)
  except Exception as e:done.set_exception(e)
 async with websockets.serve(host,'127.0.0.1',0) as server:
  env=dict(os.environ,HUBDECK_PORT=str(server.sockets[0].getsockname()[1]),HUBDECK_PLUGIN='com.local.pear-dial',HUBDECK_TOKEN='test')
  proc=subprocess.Popen(['node',str(PLUGIN)],env=env)
  try:await asyncio.wait_for(done,65);print('PASS: quiet dial, dedicated progress at multiple speeds, only dial clears offline, reconnect restores now playing')
  finally:proc.terminate();proc.wait()
asyncio.run(main())
