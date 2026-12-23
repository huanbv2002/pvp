import asyncio, json, secrets, string, struct, subprocess, time, os
from contextlib import asynccontextmanager
from fastapi import FastAPI,Header,WebSocket,WebSocketDisconnect,HTTPException
from fastapi.responses import FileResponse,Response
from fastapi.staticfiles import StaticFiles
from .world import (ROOT,DATA,H,ST,MOVES,SHOP,init,guest,profiles,view,action,require,settle,card,day)

@asynccontextmanager
async def lifespan(app):
    init()
    yield

app=FastAPI(lifespan=lifespan)

@app.post('/api/guest')
def create():
    token=guest()
    return {'token':token}

@app.get('/api/ping')
def ping():return {'ok':True}

@app.get('/api/profile')
def profile(authorization:str=Header('')):
    with profiles(authorization.removeprefix('Bearer ')) as (p,):
        return {**view(p),'shop':SHOP}

@app.post('/api/action')
def execute(a:dict,authorization:str=Header('')):
    with profiles(authorization.removeprefix('Bearer ')) as (p,):
        result=action(p,a)
        return dict(profile={**view(p),'shop':SHOP},result=result)

def verify(spec,inputs):
    try:
        out=subprocess.run(['node',str(ROOT/'server/verify.mjs')],input=json.dumps(dict(spec=spec,inputs=inputs)),text=True,
            capture_output=True,timeout=40,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        return json.loads(out.stdout)
    except (ValueError,subprocess.SubprocessError) as e:
        raise HTTPException(422,'Không xác minh được trận đấu') from e

@app.post('/api/finish')
def finish(a:dict,authorization:str=Header('')):
    token=authorization.removeprefix('Bearer ')
    pads=a.get('inputs')
    require(isinstance(pads,list) and 0<len(pads)<=18000 and all(type(v)==int and 0<=v<=65535 for v in pads))
    with profiles(token) as (p,):
        t=p['ticket']
        require(t and t['id']==a.get('id') and time.time()-t['time']<3600,'Trận đã hết hạn')
    r=verify(t['spec'],pads)
    with profiles(token) as (p,):
        require(p['ticket']==t,'Kết quả đã ghi nhận')
        result=settle(p,t['spec'],r)
        p['ticket']=None
        return dict(result=result,profile={**view(p),'shop':SHOP},report=r)

@app.get('/manifest.json')
def manifest():return FileResponse(DATA/'manifest.json')

@app.get('/bundle')
def bundle(kind:str,chars:str='',stage:str=''):
    if kind=='core':paths=[DATA/'manifest.json',*(DATA/'engine').rglob('*')]
    else:
        cs=chars.split(',')
        require(kind=='scene' and len(cs)==2 and all(c in H for c in cs) and stage in ST)
        paths=[DATA/'characters'/f'{c}_1P_{f}.glb' for c in dict.fromkeys(cs) for f in ('human','beast')]
        paths.extend(sorted((DATA/'stages').glob(stage+'*.glb')))
    paths=[f for f in paths if f.is_file()]
    parts=[struct.pack('<I',len(paths))]
    for f in paths:
        name=f.relative_to(DATA).as_posix().encode()
        parts.extend([struct.pack('<II',len(name),f.stat().st_size),name,f.read_bytes()])
    return Response(b''.join(parts),media_type='application/octet-stream')

queues={};rooms={};active={}
class Duel:
    def __init__(self,mode,code=''):
        self.mode=mode;self.code=code;self.users=[];self.ready=set();self.loaded=set()
        self.dead=False;self.playing=False;self.frames=[[],[]];self.ends={};self.timer=None

    async def both(self,msg):
        for u in list(self.users):
            try:await u['ws'].send_json(msg)
            except (RuntimeError,WebSocketDisconnect):pass

    async def close(self,reason):
        if self.dead:return
        self.dead=True
        if self.timer and self.timer!=asyncio.current_task():self.timer.cancel()
        if rooms.get(self.code) is self:rooms.pop(self.code)
        if queues.get(self.mode) is self:queues.pop(self.mode)
        await self.both(dict(type='closed',reason=reason))
        for u in self.users:
            if active.get(u['token']) is u['ws']:active.pop(u['token'])
            try:await u['ws'].close()
            except (RuntimeError,WebSocketDisconnect):pass

    async def timeout(self,seconds):
        await asyncio.sleep(seconds)
        await self.close('Đã hết thời gian chờ')

    def expire(self,seconds):
        if self.timer:self.timer.cancel()
        self.timer=asyncio.create_task(self.timeout(seconds))

    async def status(self):
        for i,u in enumerate(self.users):
            await u['ws'].send_json(dict(type='lobby',side=i,mode=self.mode,room=self.code,ready=list(self.ready),
                                         cards=[a['card'] for a in self.users],deadline=getattr(self,'deadline',0)))

    async def message(self,i,m):
        k=m['type']
        if k=='ready' and len(self.users)==2 and not self.playing and len(self.ready)<2:
            if self.mode!='room' and time.time()>self.deadline:return await self.close('Hết giờ')
            self.ready.add(i)
            if len(self.ready)==2:
                self.expire(90)
                await self.both(dict(type='load',heroes=[u['card']['hero'] for u in self.users],stage='ST0',delay=3))
            else:await self.status()
        elif k=='loaded' and len(self.ready)==2 and not self.playing:
            self.loaded.add(i)
            if len(self.loaded)==2:
                self.playing=True;self.expire(900)
                await self.both(dict(type='go'))
        elif k=='input' and self.playing and i not in self.ends:
            frame,pad=m['frame'],m['pad']
            if (type(frame)!=int or frame!=len(self.frames[i])+3 or frame>54000 or
                frame>len(self.frames[1-i])+100 or type(pad)!=int or not 0<=pad<=65535):
                return await self.close('Sai thứ tự frame')
            self.frames[i].append(pad)
            await self.users[1-i]['ws'].send_json(dict(type='input',frame=frame,pad=pad))
        elif k=='end' and self.playing and i not in self.ends:
            require(m['winner'] in (0,1) and isinstance(m['checksum'],str) and 8<=len(m['checksum'])<=128)
            require(m['frame']==len(self.frames[i]) and m['frame']>=300)
            self.ends[i]=(m['frame'],m['winner'],m['checksum'])
            if len(self.ends)==1:self.expire(30);return
            if self.ends[0]!=self.ends[1]:return await self.close('Checksum lệch · không tính điểm')
            self.playing=False
            w=m['winner']
            # Replay the agreed masks independently before awarding either account.
            spec=dict(mode='online',hero=self.users[0]['card']['hero'],enemy=self.users[1]['card']['hero'],stage='ST0',mods={})
            masks=[[0,0]]*3+list(zip(*self.frames))[:-3]
            r=await asyncio.to_thread(verify,spec,masks)
            if self.dead:return
            if not r['done'] or r['winner']!=w or r['checksum']!=m['checksum']:return await self.close('Kết quả WASM không khớp')
            with profiles(*(u['token'] for u in self.users)) as ps:
                heroes=[ps[j]['heroes'][u['card']['hero']] for j,u in enumerate(self.users)]
                gain=round(32/(1+10**((heroes[w]['elo']-heroes[1-w]['elo'])/400)))
                for j,v in enumerate(heroes):
                    if self.mode=='ranked':
                        if j==w:
                            v['elo']+=gain;v['streak']+=1;v['shield']=min(3,v['shield']+1)
                        else:
                            v['streak']=0
                            if v['shield']>=3:v['shield']=0
                            else:v['elo']=max(0,v['elo']-gain)
                    if self.mode!='room':
                        ps[j]['coins']+=40 if j==w else 10
                        if j==w:ps[j]['wins']+=1;ps[j]['dailyWin']=day()
            await self.both(dict(type='result',winner=w,checksum=m['checksum']))
            await self.close('Đã xác minh')

@app.websocket('/ws')
async def socket(ws:WebSocket):
    await ws.accept();d=None;t=''
    try:
        a=await asyncio.wait_for(ws.receive_json(),12)
        t=a['token'];h=a['hero'];mode=a['mode']
        require(isinstance(t,str) and t not in active and mode in ('room','quick','ranked'))
        with profiles(t) as (p,):
            require(h in H and p['heroes'][h]['open'])
            info=card(p,h)
        if mode=='room':
            code=a.get('room','')
            if code:
                require(code in rooms and len(rooms[code].users)==1,'Phòng không tồn tại hoặc đã đầy')
                d=rooms[code]
            else:
                while True:
                    code=''.join(secrets.choice(string.ascii_uppercase+string.digits) for _ in range(6))
                    if code not in rooms:break
                d=rooms[code]=Duel(mode,code)
        else:
            d=queues.pop(mode,None)
            if not d:d=queues[mode]=Duel(mode)
        active[t]=ws;i=len(d.users)
        d.users.append(dict(token=t,card=info,ws=ws))
        if len(d.users)==2 and mode!='room':d.deadline=time.time()+12;d.expire(12)
        else:d.expire(300)
        await d.status()
        while not d.dead:
            m=await ws.receive_json()
            if d.dead:break
            await d.message(i,m)
    except (KeyError,TypeError,ValueError,HTTPException,asyncio.TimeoutError) as e:
        await ws.send_json(dict(type='closed',reason=getattr(e,'detail','Dữ liệu không hợp lệ')))
    except (WebSocketDisconnect,RuntimeError):pass
    finally:
        if d:await d.close('Đối thủ rời phòng')
        if isinstance(t,str) and active.get(t) is ws:active.pop(t)
        try:await ws.close()
        except (RuntimeError,WebSocketDisconnect):pass

@app.get('/')
def lobby(test:str|None=None):
    return FileResponse(ROOT/'web'/('index.html' if test is not None else 'lobby.html'))

app.mount('/data',StaticFiles(directory=DATA))
app.mount('/',StaticFiles(directory=ROOT/'web',html=True))

