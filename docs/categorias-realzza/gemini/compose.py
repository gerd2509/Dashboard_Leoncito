# -*- coding: utf-8 -*-
"""Hornea cada escena de motos (casco -> moto) en UN WebP animado (10 s, 10 fps).
Uso: python -I compose.py <rz_dir> <escena> [...]   escena: arranque | aceleracion | turbo | combo-<venta>-<moto>"""
import base64, json, os, re, subprocess, sys, math

RZ = sys.argv[1]
FR, OUT = os.path.join(RZ, 'frames'), os.path.join(RZ, 'out')
SC = os.path.join(RZ, 'scenes'); os.makedirs(SC, exist_ok=True)
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
SIZE, FPS, DUR = 540, 10, 10.0
BG = '#F5F7FA'

def url(p): return 'file:///' + p.replace('\\', '/').replace(' ', '%20')
def lerp(a, b, u): return a + (b - a) * max(0.0, min(1.0, u))
def ease(u): u = max(0.0, min(1.0, u)); return u * u * (3 - 2 * u)
def seg(t, t0, t1): return ease((t - t0) / (t1 - t0)) if t1 > t0 else 1.0

GIF = (124, 10, 292, 520); BASE = (85, 10, 370, 520); MOTO = (0, 236, 540, 304)

def ops_at(t, m, v):
    """Lista de capas para el instante t (s). Cada capa: k(imagen), f(cuadro o -1), rect, a, tx, ty, r, s."""
    o = []; casco = m in ('aceleracion', 'turbo') or v
    fi = int(t * FPS) % 30
    def L(k, f, rect, a=1.0, tx=0, ty=0, r=0, s=1.0):
        if a > 0.01: o.append(dict(k=k, f=f, x=rect[0], y=rect[1], w=rect[2], h=rect[3], a=a, tx=tx, ty=ty, r=r, s=s))
    def fade_in(t0, d=0.3): return min(1.0, max(0.0, (t - t0) / d))
    def fade_out(t0, d=0.3): return 1.0 - min(1.0, max(0.0, (t - t0) / d))
    if casco:
        # 1) león inicial (corona animada en combo, león base con casco en la palma si no)
        a0 = fade_out(3.2, 0.2) if t < 9.0 else fade_in(9.0, 0.4)
        if v: L(f'leon-corona-{v}', fi, GIF, a0)
        else: L('leon-base', -1, BASE, a0)
        # 2) casco: en la palma (o entra volando en combo) -> vuela a la cabeza
        if v:
            if 2.2 <= t < 3.35:
                u = seg(t, 2.3, 3.3)
                L(f'casco-{m}', -1, (540, 60, 110, 110), fade_in(2.2, 0.15), tx=lerp(0, -325, u), ty=lerp(0, 54, u), r=-360 * u, s=lerp(1, 1.2, u))
        elif t < 3.35 or t >= 9.0:
            bob = -8 * math.sin(math.pi * min(1, max(0, (t - 1.2) / 1.2))) if 1.2 <= t < 2.4 else 0
            u = seg(t, 2.4, 3.3) if t < 9.0 else 0
            L(f'casco-{m}', -1, (325, 190, 110, 110), 1.0 if t < 9.0 else fade_in(9.0, 0.4),
              tx=lerp(0, -136, u), ty=bob + lerp(0, -135, u), r=-360 * u, s=lerp(1, 1.25, u))
        # 3) destello
        if 3.1 <= t < 4.0:
            u = (t - 3.1) / 0.9
            L('poof', -1, (134, 0, 220, 220), min(1, u * 3) * (1 - u), s=lerp(0.3, 1.6, u))
        # 4) león con el casco puesto (GIF) -> salta
        if 3.2 <= t < 6.2:
            u = seg(t, 5.5, 6.1)
            L(f'leon-casco-{m}', fi, GIF, fade_in(3.2, 0.2) * (1 - u), ty=-0.22 * 520 * math.sin(math.pi * min(1, u)) , s=lerp(1, 0.92, u))
        t_in = 5.7
    else:
        # Arranque: muestra el casco (GIF) -> león base con el casco -> casco a la cabeza -> moto
        if t < 2.4: L('leon-mano-arranque', fi, GIF, 1.0)
        elif t < 3.4:
            L('leon-base', -1, BASE, fade_out(3.2, 0.2))
            u = seg(t, 2.5, 3.3)
            L(f'casco-{m}', -1, (325, 190, 110, 110), 1.0, tx=lerp(0, -136, u), ty=lerp(0, -135, u), r=-360 * u, s=lerp(1, 1.25, u))
        elif t >= 9.0: L('leon-mano-arranque', fi, GIF, fade_in(9.0, 0.4))
        if 3.1 <= t < 4.0:
            u = (t - 3.1) / 0.9
            L('poof', -1, (134, 0, 220, 220), min(1, u * 3) * (1 - u), s=lerp(0.3, 1.6, u))
        t_in = 3.4
    # 5) moto: entra desde la izquierda, se queda andando, sale por la derecha
    if t_in <= t < 9.3:
        if t < t_in + 0.7: x = lerp(-1.1, 0, seg(t, t_in, t_in + 0.7)) * 540; a = fade_in(t_in, 0.2)
        elif t < 8.5: x = 0; a = 1
        else: x = lerp(0, 1.3, seg(t, 8.5, 9.3)) * 540; a = 1
        bump = -6 * math.sin(math.pi * min(1, max(0, (t - t_in - 0.7) / 0.4))) if t_in + 0.7 <= t < t_in + 1.1 else 0
        L(f'leon-moto-{m}', fi, MOTO, a, tx=x, ty=bump)
    return o

JS = r'''
const T1 = 28, T2 = 70, S = %SIZE%, BG = '%BG%';
const plan = JSON.parse(document.getElementById('plan').textContent);
function key(im) {
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], g = p[i+1], b = p[i+2], m = Math.max(r, b), k = g - m;
    let a = 1; if (k > T2) a = 0; else if (k > T1) a = 1 - (k - T1) / (T2 - T1);
    if (g > m) p[i+1] = m + (g - m) * 0.15;
    p[i+3] = Math.round(a * 255);
  }
  x.putImageData(d, 0, 0); return c;
}
function run() {
  const src = {};
  for (const im of document.querySelectorAll('img')) src[im.dataset.k] = im.dataset.key === '1' ? key(im) : im;
  const c = document.createElement('canvas'); c.width = S; c.height = S; const x = c.getContext('2d');
  const out = [];
  for (const ops of plan) {
    x.globalAlpha = 1; x.fillStyle = BG; x.fillRect(0, 0, S, S);
    for (const o of ops) {
      x.save(); x.globalAlpha = o.a;
      const cx = o.x + o.w / 2 + o.tx, cy = o.y + o.h / 2 + o.ty;
      x.translate(cx, cy); x.rotate(o.r * Math.PI / 180); x.scale(o.s, o.s);
      if (o.k === 'poof') {
        const g = x.createRadialGradient(0, 0, 0, 0, 0, o.w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,246,214,.75)'); g.addColorStop(.7, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, o.w / 2, 0, 7); x.fill();
      } else {
        const im = src[o.f >= 0 ? o.k + '_' + String(o.f).padStart(3, '0') : o.k];
        const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
        const sc = Math.min(o.w / iw, o.h / ih), w = iw * sc, h = ih * sc;
        x.imageSmoothingQuality = 'high'; x.drawImage(im, -w / 2, -h / 2, w, h);
      }
      x.restore();
    }
    out.push(c.toDataURL('image/webp', 0.8).split(',')[1]);
  }
  document.getElementById('out').textContent = JSON.stringify(out);
}
const imgs = [...document.querySelectorAll('img')]; let left = imgs.length;
imgs.forEach(im => { if (im.complete) { if (--left === 0) run(); } else im.onload = im.onerror = () => { if (--left === 0) run(); }; });
'''

sys.path.insert(0, RZ)
def chunks(webp):
    i, out = 12, []
    while i < len(webp):
        cc, size = webp[i:i+4], int.from_bytes(webp[i+4:i+8], 'little')
        out.append((cc, webp[i+8:i+8+size])); i += 8 + size + (size & 1)
    return out
def chunk(cc, d): return cc + len(d).to_bytes(4, 'little') + d + (b'\0' if len(d) & 1 else b'')
def animated(frames, ms):
    body = chunk(b'VP8X', bytes([0x12, 0, 0, 0]) + (SIZE-1).to_bytes(3, 'little') + (SIZE-1).to_bytes(3, 'little'))
    body += chunk(b'ANIM', b'\xff\xff\xff\xff\0\0')
    for f in frames:
        data = b''.join(chunk(c, d) for c, d in chunks(base64.b64decode(f)) if c in (b'ALPH', b'VP8 ', b'VP8L'))
        body += chunk(b'ANMF', b'\0' * 6 + (SIZE-1).to_bytes(3, 'little') + (SIZE-1).to_bytes(3, 'little') + ms.to_bytes(3, 'little') + b'\x02' + data)
    return b'RIFF' + (len(body) + 4).to_bytes(4, 'little') + b'WEBP' + body

for name in sys.argv[2:]:
    if name.startswith('combo-'): _, v, m = name.split('-')
    else: v, m = None, name
    plan = [ops_at(i / FPS, m, v) for i in range(int(DUR * FPS))]
    keys = {(o['k'], o['f']) for ops in plan for o in ops if o['k'] != 'poof'}
    tags = ''
    for k, f in sorted(keys):
        if f >= 0:
            kk = f'{k}_{f:03d}'; tags += f'<img data-k="{kk}" data-key="1" src="{url(os.path.join(FR, kk + ".bmp"))}">'
        else:
            p = os.path.join(OUT, k + ('.png' if k == 'leon-base' else '.webp'))
            tags += f'<img data-k="{k}" data-key="0" src="{url(p)}">'
    page = os.path.join(SC, f'_{name}.html')
    open(page, 'w', encoding='utf-8').write('<html><body><pre id="out">pendiente</pre><script type="application/json" id="plan">'
        + json.dumps(plan) + '</script>' + tags + '<script>' + JS.replace('%SIZE%', str(SIZE)).replace('%BG%', BG) + '</script></body></html>')
    r = subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=300000',
                        '--dump-dom', url(page)], capture_output=True, timeout=900)
    mm = re.search(rb'<pre id="out">(.*?)</pre>', r.stdout, re.S)
    frames = json.loads(mm.group(1).decode('utf-8'))
    data = animated(frames, int(1000 / FPS))
    open(os.path.join(SC, f'escena-{name}.webp'), 'wb').write(data)
    # cuadros sueltos para revisar
    for i in (5, 20, 30, 33, 45, 70, 92):
        open(os.path.join(SC, f'_{name}_{i:03d}.webp'), 'wb').write(base64.b64decode(frames[i]))
    print(name, len(frames), 'cuadros', round(len(data) / 1e6, 2), 'MB')
