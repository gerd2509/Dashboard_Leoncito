# -*- coding: utf-8 -*-
"""Quita el fondo verde a imágenes y GIF -> WebP (fijos) y WebP animados con transparencia.
GIF: se decodifica aquí (LZW) a BMP por cuadro; el navegador (Edge headless, canvas síncrono) hace el chroma y
codifica cada cuadro a WebP; aquí se arma el WebP animado (RIFF/ANMF).
Uso: python keyer2.py <origen> <salida>"""
import base64, json, os, re, subprocess, sys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames')
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'

# ---------- GIF ----------
def lzw(data, min_size, npix):
    clear, end = 1 << min_size, (1 << min_size) + 1
    out = bytearray(); size = min_size + 1
    table = [bytes([i]) for i in range(clear)] + [b'', b'']
    prev = None; buf = 0; nb = 0; pos = 0; L = len(data)
    while True:
        while nb < size and pos < L:
            buf |= data[pos] << nb; nb += 8; pos += 1
        if nb < size: break
        code = buf & ((1 << size) - 1); buf >>= size; nb -= size
        if code == clear:
            table = table[:clear + 2]; size = min_size + 1; prev = None; continue
        if code == end: break
        if code < len(table):
            entry = table[code]
            if prev is not None: table.append(prev + entry[:1])
        else:
            entry = prev + prev[:1]; table.append(entry)
        out += entry; prev = entry
        if len(table) == (1 << size) and size < 12: size += 1
        if len(out) >= npix: break
    return bytes(out[:npix])

def gif_frames(path):
    b = open(path, 'rb').read()
    W, H = int.from_bytes(b[6:8], 'little'), int.from_bytes(b[8:10], 'little')
    flags = b[10]; i = 13; gct = None
    if flags & 0x80:
        n = 3 * (2 ** ((flags & 7) + 1)); gct = np.frombuffer(b[i:i+n], np.uint8).reshape(-1, 3); i += n
    canvas = np.zeros((H, W, 3), np.uint8); canvas[:] = (0, 255, 0)
    frames = []; delay = 100; trans = None; disposal = 0
    while i < len(b):
        t = b[i]
        if t == 0x21:
            label = b[i+1]; i += 2
            if label == 0xF9:
                blk = b[i+1:i+1+b[i]]
                disposal = (blk[0] >> 2) & 7
                delay = int.from_bytes(blk[1:3], 'little') * 10
                trans = blk[3] if blk[0] & 1 else None
            while b[i] != 0: i += b[i] + 1
            i += 1
        elif t == 0x2C:
            x, y, w, h = (int.from_bytes(b[i+k:i+k+2], 'little') for k in (1, 3, 5, 7))
            f = b[i+9]; i += 10; ct = gct
            if f & 0x80:
                n = 3 * (2 ** ((f & 7) + 1)); ct = np.frombuffer(b[i:i+n], np.uint8).reshape(-1, 3); i += n
            mcs = b[i]; i += 1; data = bytearray()
            while b[i] != 0: data += b[i+1:i+1+b[i]]; i += b[i] + 1
            i += 1
            idx = np.frombuffer(lzw(bytes(data), mcs, w * h), np.uint8)
            if len(idx) < w * h: idx = np.pad(idx, (0, w * h - len(idx)))
            idx = idx.reshape(h, w)
            if f & 0x40:  # entrelazado
                rows = list(range(0, h, 8)) + list(range(4, h, 8)) + list(range(2, h, 4)) + list(range(1, h, 2))
                tmp = np.empty_like(idx); tmp[rows] = idx; idx = tmp
            prev = canvas.copy()
            region = canvas[y:y+h, x:x+w]; rgb = ct[idx]
            if trans is not None: region[idx != trans] = rgb[idx != trans]
            else: region[:] = rgb
            frames.append((canvas.copy(), delay))
            if disposal == 2: canvas[y:y+h, x:x+w] = (0, 255, 0)
            elif disposal == 3: canvas = prev
            trans = None; delay = 100; disposal = 0
        elif t == 0x3B: break
        else: i += 1
    return frames

def bmp(path, rgb):
    h, w, _ = rgb.shape; row = (w * 3 + 3) & ~3
    data = bytearray()
    for r in rgb[::-1]:
        line = r[:, ::-1].tobytes()  # RGB -> BGR
        data += line + b'\0' * (row - w * 3)
    hdr = b'BM' + (54 + len(data)).to_bytes(4, 'little') + b'\0\0\0\0' + (54).to_bytes(4, 'little')
    dib = (40).to_bytes(4, 'little') + w.to_bytes(4, 'little') + h.to_bytes(4, 'little', signed=True) \
          + (1).to_bytes(2, 'little') + (24).to_bytes(2, 'little') + b'\0' * 4 + len(data).to_bytes(4, 'little') + b'\0' * 16
    open(path, 'wb').write(hdr + dib + data)

# ---------- navegador ----------
JS = r'''
const T1 = 28, T2 = 70;
function proc(im, maxW, q) {
  const s = Math.min(1, maxW / im.naturalWidth), w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(im, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], g = p[i+1], b = p[i+2], m = Math.max(r, b), k = g - m;
    let a = 1; if (k > T2) a = 0; else if (k > T1) a = 1 - (k - T1) / (T2 - T1);
    if (g > m) p[i+1] = m + (g - m) * 0.15;
    p[i+3] = Math.round(a * 255);
  }
  x.putImageData(d, 0, 0);
  return {w, h, data: c.toDataURL('image/webp', q).split(',')[1]};
}
const imgs = [...document.querySelectorAll('img')]; let left = imgs.length;
function done() {
  const out = {};
  for (const im of imgs) { try { out[im.dataset.k] = proc(im, +im.dataset.w, +im.dataset.q); } catch (e) { out[im.dataset.k] = {error: String(e)}; } }
  document.getElementById('out').textContent = JSON.stringify(out);
}
imgs.forEach(im => { if (im.complete) { if (--left === 0) done(); } else im.onload = im.onerror = () => { if (--left === 0) done(); }; });
'''

def browser(jobs):
    tags = ''.join(f'<img data-k="{k}" data-w="{w}" data-q="{q}" src="{u}">' for k, u, w, q in jobs)
    page = os.path.join(HERE, 'keyer2.html')
    open(page, 'w', encoding='utf-8').write(f'<html><body><pre id="out">pendiente</pre>{tags}<script>{JS}</script></body></html>')
    r = subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=120000',
                        '--dump-dom', 'file:///' + page.replace('\\', '/')], capture_output=True, timeout=900)
    m = re.search(rb'<pre id="out">(.*?)</pre>', r.stdout, re.S)
    return json.loads(m.group(1).decode('utf-8'))

def fileurl(p): return 'file:///' + p.replace('\\', '/').replace(' ', '%20')

# ---------- WebP animado ----------
def chunks(webp):
    i, out = 12, []
    while i < len(webp):
        cc, size = webp[i:i+4], int.from_bytes(webp[i+4:i+8], 'little')
        out.append((cc, webp[i+8:i+8+size])); i += 8 + size + (size & 1)
    return out
def chunk(cc, d): return cc + len(d).to_bytes(4, 'little') + d + (b'\0' if len(d) & 1 else b'')
def animated(frames):
    w, h = frames[0][0]['w'], frames[0][0]['h']
    body = chunk(b'VP8X', bytes([0x12, 0, 0, 0]) + (w-1).to_bytes(3, 'little') + (h-1).to_bytes(3, 'little'))
    body += chunk(b'ANIM', b'\0\0\0\0\0\0')
    for f, ms in frames:
        ms = ms if 20 <= ms <= 500 else 100
        data = b''.join(chunk(c, d) for c, d in chunks(base64.b64decode(f['data'])) if c in (b'ALPH', b'VP8 ', b'VP8L'))
        body += chunk(b'ANMF', b'\0' * 6 + (f['w']-1).to_bytes(3, 'little') + (f['h']-1).to_bytes(3, 'little') + ms.to_bytes(3, 'little') + b'\x02' + data)
    return b'RIFF' + (len(body) + 4).to_bytes(4, 'little') + b'WEBP' + body

files = sorted(f for f in os.listdir(SRC) if f.lower().endswith(('.jpeg', '.jpg', '.png', '.gif')))
for f in files:
    name = re.sub(r'(_gift)?\.(jpe?g|png|gif)$', '', f, flags=re.I)
    p = os.path.join(SRC, f)
    if f.lower().endswith('.gif'):
        fr = gif_frames(p); jobs = []
        for k, (rgb, ms) in enumerate(fr):
            bp = os.path.join(TMP, f'{name}_{k:03d}.bmp'); bmp(bp, rgb); jobs.append((str(k), fileurl(bp), 2000, 0.85))
        res = browser(jobs)
        frames = [(res[str(k)], fr[k][1]) for k in range(len(fr))]
        bad = [k for k, (r, _) in enumerate(frames) if 'error' in r]
        if bad: print('ERROR', f, bad[:3]); continue
        data = animated(frames); out = name + '-anim.webp'
        print(f'{out}: {len(fr)} cuadros {frames[0][0]["w"]}x{frames[0][0]["h"]} {len(data)//1024} KB')
    else:
        res = browser([('s', fileurl(p), 1400, 0.9)])['s']
        if 'error' in res: print('ERROR', f, res['error']); continue
        data = base64.b64decode(res['data']); out = name + '.webp'
        print(f'{out}: {res["w"]}x{res["h"]} {len(data)//1024} KB')
    open(os.path.join(OUT, out), 'wb').write(data)
