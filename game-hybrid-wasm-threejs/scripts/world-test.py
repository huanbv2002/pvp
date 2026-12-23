import tempfile,os,json,subprocess,sys
from pathlib import Path
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
tmp=tempfile.TemporaryDirectory()
os.environ['HYBRID_DB']=str(Path(tmp.name)/'profiles.db')
from server.app import app
from server.world import profiles,stats

def post(path,**kw):
    r=c.post('/api/'+path,json=kw,headers=auth)
    assert r.status_code==200,r.text
    return r.json()
def op(op,**args):return post('action',op=op,**args)
def receive(ws,k):
    a=ws.receive_json()
    assert a['type']==k,a
    return a

with TestClient(app) as c:
    auth={}
    a,b=[post('guest')['token'] for _ in range(2)]
    auth={'Authorization':'Bearer '+a}
    t=op('begin',mode='campaign',index=1)['result']
    r=json.loads(subprocess.check_output(['node','server/verify.mjs'],input=json.dumps(dict(spec=t['spec'],generate=12,inputs=[])).encode()))
    won=post('finish',id=t['id'],inputs=r['pads'])
    print('Verified',won['report'],won['result'])
    assert won['result']['stars']==3 and won['profile']['gems']==38
    assert c.post('/api/finish',json=dict(id=t['id'],inputs=r['pads']),headers=auth).status_code==400
    assert op('sweep',index=1)['profile']['energy']==19
    op('level');op('star');op('equip',index=0);op('enhance',index=0)
    with profiles(a) as (p,):
        assert stats(p,'YUG','campaign')['atk_mult']>1 and stats(p,'YUG','ranked')['atk_mult']==1
    duel=json.loads(subprocess.check_output(['node','scripts/duel-inputs.mjs']))
    masks=duel["inputs"]
    for mode in ['room','quick','ranked']:
        with c.websocket_connect('/ws') as x,c.websocket_connect('/ws') as y:
            x.send_json(dict(token=a,mode=mode,hero='YUG'))
            code=receive(x,'lobby')['room']
            if mode=='room':assert len(code)==6
            y.send_json(dict(token=b,mode=mode,room=code,hero='ALI'))
            for w in [x,y]:
                msg=receive(w,'lobby')
                assert len(msg['cards'])==2 and (mode=='room' or msg['deadline']>0)
            x.send_json(dict(type='ready'))
            for w in [x,y]:receive(w,'lobby')
            y.send_json(dict(type='ready'))
            for w in [x,y]:
                assert receive(w,'load')['delay']==3
                w.send_json(dict(type='loaded'))
            for w in [x,y]:receive(w,'go')
            n=300 if mode!='ranked' else len(masks)
            for j in range(n):
                for k,w in enumerate([x,y]):
                    pad=masks[j][k] if mode=='ranked' else 0
                    w.send_json(dict(type='input',frame=j+3,pad=pad))
                for w in [x,y]:assert receive(w,'input')['frame']==j+3
            for k,w in enumerate([x,y]):
                w.send_json(dict(type='end',frame=n,checksum=(duel['checksum'] if mode=='ranked' or k==0 else '87654321'),winner=0))
            for w in [x,y]:
                if mode=='ranked':assert receive(w,'result')['winner']==0
                else:assert 'Checksum' in receive(w,'closed')['reason']
        print('OK',mode)
    with profiles(a,b) as ps:
        assert ps[0]['heroes']['YUG']['elo']==1016 and ps[1]['heroes']['ALI']['elo']==984
        assert ps[1]['heroes']['YUG']['elo']==1000
print('PASS')

