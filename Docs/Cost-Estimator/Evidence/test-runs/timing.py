import json,urllib.request,time,statistics
B="https://abhijatri-backend.up.railway.app/api/v1/planner"
body=json.dumps(dict(destination_id='a3933bfe-c594-5826-ac28-f889ab588737',start_date='2027-01-07',days=3,party=4,tier='standard',choices=dict(intercity_transport='bus-dhaka',accommodation='hotel-room',local_transport='cng-day'))).encode()
e=[];o=[]
for i in range(20):
    t=time.time(); urllib.request.urlopen(urllib.request.Request(B+"/estimates",data=body,headers={'Content-Type':'application/json'}),timeout=30).read(); e.append((time.time()-t)*1000)
    t=time.time(); urllib.request.urlopen(B+"/destinations/a3933bfe-c594-5826-ac28-f889ab588737/options",timeout=30).read(); o.append((time.time()-t)*1000)
    time.sleep(2.2)
q=lambda a,p: sorted(a)[min(len(a)-1,int(round(p*(len(a)-1))))]
for n,a in (('estimate',e),('options',o)):
    print(n, 'n=',len(a),'min',round(min(a)),'p50',round(statistics.median(a)),'p95',round(q(a,.95)),'max',round(max(a)))
