import json,urllib.request,time,sys
B="https://abhijatri-backend.up.railway.app/api/v1/planner"
D={'cox':'a3933bfe-c594-5826-ac28-f889ab588737','ban':'8f055a34-606c-5f51-a471-9695b9a6a285','saj':'ea432771-6cdb-542b-88f7-48815c949a43','sun':'8ab96856-f97c-5110-b814-52bde65ec695','syl':'e43b9b11-c310-536b-afec-72e9586387eb'}
def est(dest, raw=None, **kw):
    body = raw if raw is not None else dict(destination_id=D.get(dest,dest), **kw)
    data=json.dumps(body).encode()
    req=urllib.request.Request(B+"/estimates",data=data,headers={'Content-Type':'application/json'},method='POST')
    t=time.time()
    try:
        r=urllib.request.urlopen(req,timeout=30); code=r.status; j=json.load(r)
    except urllib.error.HTTPError as e:
        code=e.code; txt=e.read().decode()
        try: j=json.loads(txt)
        except: j={'raw':txt[:300]}
    return code, round((time.time()-t)*1000), j
C=lambda **k:k
cases = {
 'S01 cox std 4p Thu 3d (UI repeat)': ('cox', C(start_date='2027-01-07',days=3,party=4,tier='standard',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room',local_transport='cng-day',activities=['himchari-entry']))),
 'S02 cox eco 1p 1d 0n minimum': ('cox', C(start_date='2027-01-05',days=1,party=1,tier='economy')),
 'S03 cox premium cng (no premium record)': ('cox', C(start_date='2027-01-05',days=2,party=4,tier='premium',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room',local_transport='cng-day'))),
 'S04 syl std 2p (no meals price)': ('syl', C(start_date='2027-01-12',days=2,party=2,tier='standard',choices=dict(intercity_transport='train-dhaka',accommodation='hotel-room'))),
 'S05 syl premium bus+hotel (none)': ('syl', C(start_date='2027-01-12',days=2,party=2,tier='premium',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room'))),
 'S06 ban std 5p jeep (stale)': ('ban', C(start_date='2027-01-12',days=3,party=5,tier='standard',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room',local_transport='chander-gari',activities=['nilgiri-entry']))),
 'S07 saj premium 6p': ('saj', C(start_date='2027-01-12',days=2,party=6,tier='premium',choices=dict(intercity_transport='bus-dhaka-khagrachhari',accommodation='cottage',local_transport='chander-gari'))),
 'S08 sun std 2p 1 day boat pkg': ('sun', C(start_date='2027-01-12',days=1,party=2,tier='standard',choices=dict(intercity_transport='bus-dhaka-khulna',accommodation='boat-package'))),
 'S09 sun std 2p 6 days boat pkg': ('sun', C(start_date='2027-01-12',days=6,party=2,tier='standard',choices=dict(intercity_transport='bus-dhaka-khulna',accommodation='boat-package'))),
 'S10 cox std 30p 14d max': ('cox', C(start_date='2027-01-05',days=14,party=30,tier='standard',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room',local_transport='cng-day'))),
 'S11 party 31': ('cox', C(start_date='2027-01-05',days=2,party=31,tier='standard')),
 'S12 days 15': ('cox', C(start_date='2027-01-05',days=15,party=2,tier='standard')),
 'S13 days 0': ('cox', C(start_date='2027-01-05',days=0,party=2,tier='standard')),
 'S14 nights > days': ('cox', C(start_date='2027-01-05',days=2,nights=3,party=2,tier='standard')),
 'S15 start in past': ('cox', C(start_date='2026-12-01',days=2,party=2,tier='standard')),
 'S16 start 800 days ahead': ('cox', C(start_date='2029-03-01',days=2,party=2,tier='standard')),
 'S17 traveller types mismatch': ('cox', C(start_date='2027-01-05',days=2,party=3,tier='standard',traveller_types=dict(adults=1,students=1,children=0))),
 'S18 unknown item key': ('cox', C(start_date='2027-01-05',days=2,party=2,tier='standard',choices=dict(intercity_transport='rocket'))),
 'S19 unknown destination': ('00000000-0000-4000-8000-000000000000', C(start_date='2027-01-05',days=2,party=2,tier='standard')),
 'S20 meals 0': ('cox', C(start_date='2027-01-05',days=2,party=2,tier='standard',meals_per_day=0)),
 'S21 vehicle_days > days': ('cox', C(start_date='2027-01-05',days=2,party=2,tier='standard',vehicle_days=5,choices=dict(local_transport='cng-day'))),
 'S22 holiday 21 Feb 2027 (Sun)': ('cox', C(start_date='2027-02-21',days=2,party=2,tier='standard',choices=dict(accommodation='hotel-room'))),
 'S23 odd party 7 cng+hotel': ('cox', C(start_date='2027-01-05',days=2,party=7,tier='economy',choices=dict(accommodation='hotel-room',local_transport='cng-day'))),
 'S24 string party': ('cox', C(start_date='2027-01-05',days=2,party='4',tier='standard')),
 'S25 extra field': ('cox', C(start_date='2027-01-05',days=2,party=2,tier='standard',budget=10000)),
 'S26 empty body': (None, {}),
 'S27 activity from other dest': ('cox', C(start_date='2027-01-05',days=2,party=2,tier='standard',choices=dict(activities=['nilgiri-entry']))),
 'S28 accommodation but 0 nights': ('cox', C(start_date='2027-01-05',days=1,party=2,tier='standard',choices=dict(accommodation='hotel-room'))),
}
res={}
for name,(d,kw) in cases.items():
    if d is None: code,ms,j=est(None,raw=kw)
    else: code,ms,j=est(d,**kw)
    res[name]=dict(code=code,ms=ms,resp=j)
    if code==200:
        s=f"T={j['display_total']} pp={j['display_per_person']} conf={j['confidence']['label']}({j['confidence']['score']}) no_data={[x.get('item_key') for x in j['no_data']]} warn={[w.get('code') if isinstance(w,dict) else w for w in j['warnings']]} lines={[(l['item_key'],l['quantity'],l['periods'],l['display']['expected'],l['stale']) for l in j['lines']]}"
    else:
        e=j.get('error',j); s=f"{e.get('code')} {e.get('message')} {[ (f.get('field'),f.get('message')) for f in e.get('field_errors',[])] if isinstance(e,dict) and 'field_errors' in e else ''}"
    print(f"{name} -> {code} {ms}ms :: {s}"); sys.stdout.flush()
    time.sleep(2.2)
json.dump(res,open('scenarios.json','w'),ensure_ascii=False,indent=1)
