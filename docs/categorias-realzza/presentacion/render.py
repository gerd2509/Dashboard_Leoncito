# -*- coding: utf-8 -*-
"""Dibuja cada lámina con Edge, avisa de desbordes y arma hojas de contacto. Uso: render.py <gen_deck.py> [láminas]"""
import os, sys, re, json, subprocess
from concurrent.futures import ThreadPoolExecutor
P = os.path.abspath('deckcat/project'); O = os.path.abspath('deckcat/prev'); L = os.path.abspath('rz')
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
src = open(sys.argv[1], encoding='utf-8').read()
ids = {b: a for a, b in re.findall(r"'([a-z-]+)': '([0-9a-f]{32})'", src)}
def uri(p): return 'file:///' + p.replace('\\', '/')
def loc(m):
    k = ids[m[1]]; f = f'{L}/out/{k}.webp'
    return uri(f if os.path.exists(f) else f'{L}/scenes/_{k}_070.webp')
JS = """<script>onload=()=>{const R=[],S=document.querySelector('section');S.querySelectorAll('*').forEach(e=>{if(e.parentElement.closest('svg'))return;const r=e.getBoundingClientRect();if(r.right>1921||r.bottom>1081||r.left<-1||(e.clientWidth>0&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!='inline'))R.push((e.className.baseVal||e.className||e.tagName)+':'+[r.left,r.top,r.right,r.bottom].map(Math.round))});
const f=S.querySelector('.foot'),t=f?f.getBoundingClientRect().top-8:1000;let m=0;[...S.children].forEach(e=>{if(e!==f&&!e.matches('.conf'))m=Math.max(m,e.getBoundingClientRect().bottom)});if(m>t)R.push('PISA '+Math.round(m)+'>'+Math.round(t));document.title=JSON.stringify(R)}</script>"""
HEAD = '<html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oswald:wght@400..700&family=DM+Sans:wght@400;600;700&display=swap"><link rel="stylesheet" href="../project/deck.css"><style>body{margin:0}section{width:1920px;height:1080px;box-sizing:border-box;position:relative;overflow:hidden}*{animation:none!important}</style></head><body>'
def one(s):
    h = open(f'{P}/slides/{s}.html', encoding='utf-8').read()
    h = re.sub(r'<aside>.*?</aside>', '', re.sub(r'/_blob/([0-9a-f]{32})', loc, h), flags=re.S)
    f = f'{O}/{s}.html'; open(f, 'w', encoding='utf-8').write(HEAD + h + JS + '</body></html>')
    B = [EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', f'--user-data-dir={O}/ud_{s}', '--window-size=1920,1080', '--virtual-time-budget=4000']
    d = subprocess.run(B + ['--dump-dom', uri(f)], capture_output=True).stdout.decode('utf-8', 'ignore')
    subprocess.run(B + [f'--screenshot={O}/{s}.png', uri(f)], capture_output=True)
    return s, (re.search(r'<title>(.*?)</title>', d) or [0, '?'])[1]
S = sys.argv[2:] or json.load(open(P + '/deck.json', encoding='utf-8'))['order']
with ThreadPoolExecutor(4) as ex:
    for x in ex.map(one, S): print(*x)
for q in range(0, len(S), 12):
    p = f'{O}/hoja{q//12}'
    open(p + '.html', 'w').write('<body style="margin:0;display:flex;flex-wrap:wrap;background:#888">' + ''.join(f'<img src="{s}.png" style="width:632px;margin:2px">' for s in S[q:q+12]))
    subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--window-size=1920,1450', f'--screenshot={p}.png', uri(p + '.html')], capture_output=True)
