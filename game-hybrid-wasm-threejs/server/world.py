import json, os, secrets, sqlite3, time
from pathlib import Path
from contextlib import contextmanager
from fastapi import HTTPException

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT.parent/'export-br2-eu'
DB=os.getenv('HYBRID_DB',str(ROOT/'server/game.db'))
MOVES=json.loads((ROOT/'web/move-lists.json').read_text('utf8'))
H=list(MOVES)
ST=[s['code'] for s in json.loads((DATA/'manifest.json').read_text('utf8'))['stages']]
LEVELS=[dict(id=i+1,chapter=i//7+1,number=i%7+1,enemy=H[(i+1)%11],stage=ST[i%13],
             goal='hp' if i%3==0 else 'drive' if i%3==2 else 'beast') for i in range(14)]
RANKS=['Đồng','Bạc','Vàng','Bạch Kim','Kim Cương','Cao Thủ']
def require(ok,msg='Thao tác không hợp lệ'):
    if not ok: raise HTTPException(400,msg)

def init():
    with sqlite3.connect(DB) as db:
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('CREATE TABLE IF NOT EXISTS profiles(token TEXT PRIMARY KEY,data TEXT NOT NULL)')

def guest():
    t=secrets.token_urlsafe(32)
    heroes={h:dict(open=i<3,level=1,stars=1,xp=0,shards=0,elo=1000,shield=0,streak=0,slots=[None]*3) for i,h in enumerate(H)}
    p=dict(name='Guest '+secrets.token_hex(2),coins=500,gems=30,hero='YUG',heroes=heroes,items=[],owned=[],
           skin='default',aura='default',title='Tân binh',border='default',stars={},energy=20,stamp=int(time.time()),wins=0,
           daily='',claimed=[],tower=None,ticket=None)
    with sqlite3.connect(DB) as db: db.execute('INSERT INTO profiles VALUES (?,?)',(t,json.dumps(p)))
    return t

@contextmanager
def profiles(*tokens):
    db=sqlite3.connect(DB,timeout=10)
    try:
        db.execute('BEGIN IMMEDIATE')
        players=[]
        for token in tokens:
            row=db.execute('SELECT data FROM profiles WHERE token=?',(token,)).fetchone()
            if not row: raise HTTPException(401,'Phiên khách không hợp lệ')
            p=json.loads(row[0])
            now=int(time.time())
            ticks=(now-p['stamp'])//300
            if ticks>0:
                p['energy']=min(20,p['energy']+ticks)
                p['stamp']+=ticks*300
            players.append(p)
        yield players
        for token,p in zip(tokens,players):
            db.execute('UPDATE profiles SET data=? WHERE token=?',(json.dumps(p),token))
        db.commit()
    finally: db.close()

def stats(p,h,mode='practice',index=1):
    m=dict.fromkeys(('hp_mult','atk_mult','def_mult','beast_gain_mult','wall_dmg_mult','hp_regen_red_mult','enemy_ai_tier','enemy_hp','chip','carry'),1.)
    m.update(enemy_force_beast=False,drain=0.)
    if mode not in ('campaign','tower','boss'):return m
    v=p['heroes'][h]
    l,s=v['level']-1,v['stars']-1
    m.update(hp_mult=1+.02*l+.06*s,atk_mult=1+.015*l+.05*s,def_mult=1+.008*l+.03*s)
    # Each fighter has a signature affinity, unlocked by increasing stars.
    m[['beast_gain_mult','hp_regen_red_mult','wall_dmg_mult','atk_mult','def_mult'][H.index(h)%5]]+=.06*s
    for i,item in enumerate(v['slots']):
        if item is None:continue
        c=p['items'][item]
        bonus=.08*c['rarity']+.025*(c['level']-1)
        m[['beast_gain_mult','wall_dmg_mult','hp_regen_red_mult'][i]]+=bonus
        if i==2:m['chip']=1/(1+bonus)
    if mode=='boss':m.update(enemy_hp=3.,enemy_ai_tier=1.85,enemy_force_beast=True)
    if mode=='campaign':m.update(enemy_hp=.65+.075*(index-1),enemy_ai_tier=.25+.1*(index-1))
    if mode=='tower':
        t=p['tower']
        m.update(enemy_hp=min(10,1+index*.08),enemy_ai_tier=min(1.9,.8+index*.05),carry=t['carry'])
        for k,n in enumerate(t['buffs']):
            m[['beast_gain_mult','drain','wall_dmg_mult'][k]]+=n*[.25,.08,.4][k]
        m['drain']=min(.5,m['drain'])
    return {k:round(min(12,v),6) if type(v)==float else v for k,v in m.items()}

def card(p,h):
    v=p['heroes'][h]
    return {**{k:p[k] for k in ['name','skin','aura','title','border']},'hero':h,'rank':RANKS[min(5,max(0,(v['elo']-1000)//150))],'elo':v['elo'],'streak':v['streak']}

def view(p):
    return {**{k:v for k,v in p.items() if k!='ticket'},'levels':LEVELS,
            'stats':{h:stats(p,h,'campaign') for h in H},'card':card(p,p['hero']),
            'dailyReady':p.get('dailyWin')==day() and p['daily']!=day()}

def day():return time.strftime('%Y-%m-%d',time.gmtime())

def pay(p,k,n):
    require(p[k]>=n,'Không đủ '+k)
    p[k]-=n

def grant(p,mode,i,hero,stars=0):
    raid=mode=='boss'
    first=mode=='campaign' and str(i) not in p['stars']
    coins=220 if raid else 50+i*5
    gems=15 if raid else 8 if first else 0
    shards=5 if raid else 3 if first else 0
    p['coins']+=coins;p['gems']+=gems
    v=p['heroes'][hero];v['xp']+=40;v['shards']+=shards
    if mode=='campaign':
        p['stars'][str(i)]=max(p['stars'].get(str(i),0),stars)
        if i<=8:p['heroes'][H[i+2]]['open']=True
    item=dict(kind=secrets.randbelow(3),rarity=2+secrets.randbelow(2) if raid else secrets.choice([1,1,1,2,3]),level=1)
    p['items'].append(item)
    return dict(coins=coins,gems=gems,shards=shards,xp=40,core=item,stars=stars)

def begin(p,mode,h,i):
    require(mode in ('campaign','boss','tower','trial'))
    require(p['heroes'][h]['open'])
    enemy,stage='RON','STA'
    if mode=='campaign':
        require(1<=i<=14 and (i==1 or str(i-1) in p['stars']),'Ải đang khóa')
        lev=LEVELS[i-1];enemy,stage=lev['enemy'],lev['stage']
    elif mode=='tower':
        if not p['tower']:p['tower']=dict(floor=1,hero=h,carry=1.,buffs=[0,0,0],choose=False)
        t=p['tower'];require(not t['choose'] and t['hero']==h,'Chọn bùa hoặc trở về tướng đang leo tháp')
        i=t['floor'];enemy=H[i%11];stage=ST[(i-1)%13]
    elif mode=='trial':
        require(0<=i<len(MOVES[h]['tested']))
        enemy,stage='ALI','ST0'
    else:i=1
    spec=dict(mode=mode,index=i,hero=h,enemy=enemy,stage=stage,mods=stats(p,h,mode,i))
    p['ticket']=dict(id=secrets.token_hex(16),spec=spec,time=time.time())
    return p['ticket']

def settle(p,spec,r):
    mode,h,i=spec['mode'],spec['hero'],spec['index']
    if mode=='trial':
        key=f'{h}:{i}'
        require(r['trial'],'Chưa hoàn thành chuỗi')
        reward=0 if key in p['claimed'] else 5
        if reward:p['claimed'].append(key)
        p['gems']+=reward
        return dict(gems=reward)
    require(r['done'],'Trận chưa kết thúc')
    if not r['won']:
        if mode=='tower':p['tower']=None
        return {}
    p['wins']+=1;p['dailyWin']=day()
    stars=0
    if mode=='campaign':
        goal=LEVELS[i-1]['goal']
        stars=1+int(r['hp']>.5)+int(dict(hp=r['combo']>=2,drive=r['drive'],beast=r['ever'])[goal])
    if mode=='tower':
        t=p['tower'];t['floor']+=1;t['carry']=max(.001,r['hp']);t['choose']=True
    return grant(p,mode,i,h,stars)

SHOP={'skin':['crimson','ice'],'aura':['gold','red'],'border':['gold','red'],'title':['Đấu sĩ','Thú vương']}
def action(p,a):
    op=a.get('op');h=a.get('hero',p['hero']);i=a.get('index',0)
    require(type(i)==int and isinstance(h,str) and h in H)
    v=p['heroes'][h]
    if op=='name':
        name=a.get('name');require(isinstance(name,str) and 1<=len(name.strip())<=20 and name.isprintable())
        p['name']=name.strip()
    elif op=='unlock':
        require(not v['open'])
        k='gems' if a.get('gems') else 'coins';pay(p,k,40 if k=='gems' else 800);v['open']=True
    elif op=='select':require(v['open']);p['hero']=h
    elif op=='begin':return begin(p,a.get('mode'),h,i)
    elif op=='sweep':
        require(v['open'] and p['stars'].get(str(i))==3)
        pay(p,'energy',1);return grant(p,'campaign',i,h,3)
    elif op=='level':
        require(v['open'] and v['level']<50)
        pay(v,'xp',20*v['level']);pay(p,'coins',50*v['level']);v['level']+=1
    elif op=='star':
        require(v['open'] and v['stars']<5)
        if a.get('gems'):pay(p,'gems',20*v['stars'])
        else:pay(v,'shards',3*v['stars'])
        v['stars']+=1
    elif op in ('equip','enhance'):
        require(v['open'] and 0<=i<len(p['items']))
        c=p['items'][i]
        if op=='enhance':
            require(c['level']<10);pay(p,'coins',60*c['level']);c['level']+=1
        else:
            k=c['kind'];old=v['slots'][k]
            for other in p['heroes'].values():
                if other['slots'][k]==i:other['slots'][k]=None
            v['slots'][k]=None if old==i else i
    elif op=='buff':
        t=p['tower'];require(t and t['choose'] and 0<=i<3)
        t['buffs'][i]+=1;t['choose']=False
    elif op=='abandon':p['tower']=None;p['ticket']=None
    elif op=='daily':
        require(p.get('dailyWin')==day() and p['daily']!=day());p['daily']=day();p['gems']+=5
    elif op=='achievement':
        require(p['wins']>=3 and 'wins' not in p['claimed']);p['claimed'].append('wins');p['gems']+=15
    elif op=='wear':
        k=a.get('kind');require(k in SHOP and i in (-1,0,1))
        if i<0:p[k]='Tân binh' if k=='title' else 'default'
        else:
            key=k+str(i)
            if key not in p['owned']:pay(p,'coins',250);p['owned'].append(key)
            p[k]=SHOP[k][i]
    else:require(False)
    return {}

