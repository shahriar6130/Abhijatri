#!/bin/zsh
# Lighthouse mobile (default simulated Slow 4G + CPU x4), N runs per page; JSON summaries only. Usage: lh23.sh <base-url> <label> <runs> <path>...
. $SCRATCH/env2.sh
base=$1; label=$2; runs=$3; shift 3; out=$QA/performance/lighthouse; mkdir -p $out
CHROME=$(node -e "console.log(require('$PW/frontend/node_modules/playwright').chromium.executablePath())")
for pg in "$@"; do slug=$(echo "$pg" | tr -c 'a-zA-Z0-9\n' '_' | cut -c1-40); for i in $(seq 1 $runs); do
  $S/tools/node_modules/.bin/lighthouse "$base$pg" --quiet --chrome-path="$CHROME" --chrome-flags="--headless=new --no-sandbox" --only-categories=performance,accessibility,best-practices --output=json --output-path=$S/lh_tmp.json >/dev/null 2>&1
  python3 - "$S/lh_tmp.json" "$out/${label}${slug}_run$i.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1])); a=d['audits']
s={"url":d['finalDisplayedUrl'],"fetchTime":d['fetchTime'],"lighthouse":d['lighthouseVersion'],"settings":{"formFactor":d['configSettings']['formFactor'],"throttling":d['configSettings']['throttlingMethod']},
 "scores":{k:round(v['score']*100) if v['score'] is not None else None for k,v in d['categories'].items()},
 "metrics":{k:round(a[k]['numericValue']) for k in ['first-contentful-paint','largest-contentful-paint','total-blocking-time','speed-index','interactive'] if k in a},"cls":round(a['cumulative-layout-shift']['numericValue'],4),
 "failed_a11y":[k for k,v in a.items() if v.get('score')==0 and k in {r['id'] for r in d['categories']['accessibility']['auditRefs']}]}
json.dump(s,open(sys.argv[2],'w'),indent=1); print(s['url'][-50:],s['scores'],s['metrics'].get('largest-contentful-paint'),s['cls'])
PY
done; done
rm -f $S/lh_tmp.json
