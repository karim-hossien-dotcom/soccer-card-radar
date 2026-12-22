import glob, json, os, re, sys, unicodedata, urllib.parse
ORDER=['Premier League','LaLiga','Serie A','Bundesliga','Ligue 1','Liga Portugal','Eredivisie','Belgian Pro League','MLS','K League 1','EFL Championship','Serbian SuperLiga']
def norm(s): return re.sub(r'[^a-z ]','',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip()
def num(x,lo,hi): return x if isinstance(x,(int,float)) and not isinstance(x,bool) and lo<=x<=hi else None
def plain(s): return re.sub(r'\s*\(.*\)\s*$','',s or '') or None
def score(s):
    m=re.search(r'(\d+)\s*[-–:]\s*(\d+)',s or ''); return f'{m[1]}-{m[2]}' if m else None
def https(u): return u if isinstance(u,str) and u.startswith('https://') else None
def ebay(q): return 'https://www.ebay.com/sch/i.html?'+urllib.parse.urlencode({'_nkw':q,'_sacat':'0','_sop':'1','LH_Auction':'1'})
# usage: python3 build.py <stats dir> <YYYY-MM-DD> [out file]. Ranking files: <stats dir>/out-*.json = {league, country, classes:{rookie:[...], second:[...], third:[...]}}, each list ranked best first. No prices are written.
STATS,DAY=sys.argv[1],sys.argv[2]; OUT=sys.argv[3] if len(sys.argv)>3 else 'apps/dashboard/src/data/scout.json'
leagues=[];errs=[]
for f in sorted(glob.glob(os.path.join(STATS,'out-*.json'))):
    d=json.load(open(f)); out=[]
    for cls in ['rookie','second','third']:
        for i,p in enumerate((d.get('classes') or {}).get(cls,[])[:5]):
            name=p['player']; age=num(p.get('age'),14,60)
            if age is None or age>23: errs.append(f"{d['league']} {name} age {p.get('age')}")
            cards=[];seen=set()
            for c in (p.get('cards') or []):
                k=(c.get('set'),str(c.get('card_number')))
                if k in seen: continue
                seen.add(k); season=str(c.get('season') or '')
                if season and str(c.get('set')).startswith(season): season=''
                cards.append({'set':c.get('set'),'season':season,'card_number':str(c.get('card_number') or '')})
            s=p.get('stats') or {}
            games=[{'date':g.get('date'),'opponent':plain(g.get('opponent')),'score':score(g.get('score')),'rating':num(g.get('rating'),0,10),'minutes':num(g.get('minutes'),0,130),'goals':num(g.get('goals'),0,9),'assists':num(g.get('assists'),0,9),'highlight_url':https(g.get('highlight_url'))} for g in (p.get('games') or [])[:5]]
            row={'rank':i+1,'class':cls,'player':name,'age':age,'club':plain(p.get('club')),'city':plain(p.get('city')),'lat':num(p.get('lat'),-90,90),'lng':num(p.get('lng'),-180,180),'cards':cards,
                 'stats':{k:num(s.get(k),0,10 if k=='rating' else 9999) for k in ['apps','starts','goals','assists','rating']},'games':games,
                 'ebay':[{'label':'Auctions ending soonest','url':ebay(name+' rookie')},{'label':'Numbered parallels','url':ebay(name+' (/5,/10,/25,/50,/75,/99)')},{'label':'Short prints and case hits','url':ebay(name+' (SP,SSP,"case hit","short print")')},{'label':'Rookie autographs','url':ebay(name+' (auto,autograph) (RC,rookie)')}],
                 'source_url':https(p.get('source_url'))}
            out.append(row)
    leagues.append({'league':d['league'],'country':d.get('country'),'players':out})
leagues.sort(key=lambda l: ORDER.index(l['league']) if l['league'] in ORDER else 99)
if errs or not leagues or not any(l['players'] for l in leagues):
    print('NOT WRITTEN', errs or 'no players'); sys.exit(1)
json.dump({'updated':DAY,'leagues':leagues},open(OUT,'w'),ensure_ascii=False,indent=1); open(OUT,'a').write('\n')
import collections
for l in leagues: print(l['league'],dict(collections.Counter(p['class'] for p in l['players'])))
