import json,math,re,datetime as dt
from decimal import Decimal as D, ROUND_HALF_UP
opts=json.load(open('opts.json')); sc=json.load(open('scenarios.json'))
HOL={'2027-02-21':D('1.25'),'2027-01-24':D('1.25')}
def s(day):
    f=D('1')
    if day.weekday() in (4,5): f=max(f,D('1.15'))
    if day.isoformat() in HOL: f=max(f,HOL[day.isoformat()])
    return f
idmap={'a3933bfe-c594-5826-ac28-f889ab588737':'cox','8f055a34-606c-5f51-a471-9695b9a6a285':'ban','ea432771-6cdb-542b-88f7-48815c949a43':'saj','8ab96856-f97c-5110-b814-52bde65ec695':'sun','e43b9b11-c310-536b-afec-72e9586387eb':'syl'}
r10=lambda x:int((D(x)/10).quantize(D('1'),ROUND_HALF_UP)*10)
bad=0;checked=0
for name,v in sc.items():
    if v['code']!=200: continue
    j=v['resp']; t=j['trip']; dest=idmap[j['destination']['id']]
    n=t['party']; d=t['days']; m=t['nights']; start=dt.date.fromisoformat(t['start_date'])
    items={it['item_key']:it for g in opts[dest]['groups'] for it in g['items']}
    tot={'low':D(0),'expected':D(0),'high':D(0)}; sh=D(0); ind=D(0); cw=D(0)
    for l in j['lines']:
        it=items[l['item_key']]; rec=[x for x in it['tiers'] if x['tier']==t['tier']][0]
        unit=l['unit']; nm=it['name']['en']; cap=re.search(r'\((\d+) people\)',nm); cap=int(cap.group(1)) if cap else (3 if l['item_key']=='arrival-transfer' else None)
        if unit in('per_person','per_entry'): q=n; per=D(1)
        elif unit=='per_meal': q=n; per=sum(s(start+dt.timedelta(i)) for i in range(d))*t['meals_per_day']
        elif unit=='per_room': q=math.ceil(n/cap); per=sum((s(start+dt.timedelta(i)) for i in range(m)),D(0))
        elif unit=='per_vehicle': q=math.ceil(n/cap); per=sum(s(start+dt.timedelta(i)) for i in range(t['vehicle_days']))
        elif unit=='per_group': q=math.ceil(n/cap) if cap else 1; per=D(l['periods'])  # basis from record
        elif unit=='per_trip': q=1; per=D(1)
        else: q=l['quantity']; per=D(l['periods'])
        for k in tot:
            want=D(rec['display'][k])*q*per; got=D(l['cost'][k])
            # display unit prices are rounded to 10; allow tolerance of 10*q*per
            if abs(want-got)>D(10)*q*per+1: bad+=1; print('MISMATCH',name,l['item_key'],k,'want',want,'got',got,'q',q,l['quantity'],'per',per,l['periods'])
            tot[k]+=got
        if l['quantity']!=q or D(l['periods'])!=per: bad+=1; print('QP',name,l['item_key'],q,l['quantity'],per,l['periods'])
        (sh if l['shared'] else ind); 
        if l['shared']: sh+=D(l['cost']['expected'])
        else: ind+=D(l['cost']['expected'])
        cw+=D(l['cost']['expected'])*D(l['confidence'])
        checked+=1
    for k in tot:
        if tot[k]!=D(j['total'][k]) or r10(tot[k])!=j['display_total'][k] or r10(tot[k]/n)!=j['display_per_person'][k]: bad+=1; print('TOTAL',name,k,tot[k],j['total'][k])
    if sh!=D(j['shared_expected']) or ind!=D(j['individual_expected']): bad+=1; print('SPLIT',name)
    sc_=(cw/tot['expected']) if tot['expected'] else D(0)
    if abs(sc_-D(j['confidence']['score']))>D('0.0005'): bad+=1; print('CONF',name,sc_,j['confidence']['score'])
    lab='High' if sc_>=D('0.8') else 'Medium' if sc_>=D('0.5') else 'Low'
    if j['no_data'] and lab=='High': lab='Medium'
    if lab!=j['confidence']['label']: bad+=1; print('LABEL',name,lab,j['confidence']['label'])
print('lines checked',checked,'problems',bad)
