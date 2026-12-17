# -*- coding: utf-8 -*-
"""Capas de accesorios para el cachorro Realzza del login (lienzo 531x835 dentro de un escenario 711x960,
desplazado 90,110). Cada accesorio es un PNG transparente del tamaño del escenario:
  head-*  -> se anima con la cabeza (coronas)
  arm-*   -> se anima con el brazo (cascos en la palma)
  back-*  -> detrás de todo (destellos / viento / llamas / polvo)
"""
import math, os
D = os.path.dirname(os.path.abspath(__file__))
OX, OY, W, H = 90, 110, 711, 960

def grad_lin(id_, stops, x1=0, y1=0, x2=0, y2=1):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o, c, a in stops)
    return f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'

def grad_rad(id_, stops, cx=.5, cy=.5, r=.5, fx=None, fy=None):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o, c, a in stops)
    f = f' fx="{fx}" fy="{fy}"' if fx is not None else ''
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"{f}>{s}</radialGradient>'

def op(stops):  # añade opacidad 1
    return [(o, c, 1) for o, c in stops]

GOLD = op([(0, '#FFF6C2'), (.28, '#F9D25A'), (.55, '#E0A21C'), (.8, '#A86A08'), (1, '#F2C14E')])
SILVER = op([(0, '#FFFFFF'), (.3, '#E6ECF2'), (.6, '#AEB9C6'), (.85, '#6E7C8C'), (1, '#D5DCE4')])
PLAT = op([(0, '#FFFFFF'), (.3, '#EEF4FA'), (.6, '#BFCAD6'), (.85, '#8593A3'), (1, '#E2E8EE')])

COMMON = (
    '<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#2a1d0a" flood-opacity=".38"/></filter>'
    '<filter id="sh2" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-4" dy="9" stdDeviation="7" flood-color="#0b1320" flood-opacity=".42"/></filter>'
    '<filter id="blur2"><feGaussianBlur stdDeviation="2"/></filter>'
    '<filter id="blur6" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>'
    '<filter id="blur14" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>'
    + grad_lin('sheen', [(0, '#FFFFFF', 0), (.45, '#FFFFFF', .55), (.55, '#FFFFFF', .7), (1, '#FFFFFF', 0)], 0, 0, 1, 0)
)

def gem(cx, cy, rx, ry, c1, c2, c3):
    gid = f'gm{cx}{cy}'.replace('.', '')
    return (grad_rad(gid, op([(0, c1), (.45, c2), (1, c3)]), .38, .35, .7)
            + f'<ellipse cx="{cx}" cy="{cy}" rx="{rx+2.5}" ry="{ry+2.5}" fill="#7A4C05"/>'
            + f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="url(#{gid})"/>'
            + f'<ellipse cx="{cx-rx*.35}" cy="{cy-ry*.4}" rx="{rx*.35}" ry="{ry*.25}" fill="#FFFFFF" opacity=".85"/>')

def diamond(cx, cy, s, stroke='#2A8FB8'):
    """diamante facetado, s = semiancho"""
    t = s * .55; ty = cy - s * .55; my = cy - s * .15; by = cy + s * .95
    pts = lambda *p: ' '.join(f'{x:.1f},{y:.1f}' for x, y in p)
    f = [
        (pts((cx - t, ty), (cx + t, ty), (cx + s * .62, my), (cx - s * .62, my)), '#F4FFFF'),
        (pts((cx - t, ty), (cx - s, my), (cx - s * .62, my)), '#BDEFFF'),
        (pts((cx + t, ty), (cx + s, my), (cx + s * .62, my)), '#8FDDF7'),
        (pts((cx - s, my), (cx, by), (cx - s * .62, my)), '#6CC6EC'),
        (pts((cx - s * .62, my), (cx, by), (cx + s * .62, my)), '#DDF8FF'),
        (pts((cx + s * .62, my), (cx, by), (cx + s, my)), '#4FB2DE'),
    ]
    out = ''.join(f'<polygon points="{p}" fill="{c}" stroke="{stroke}" stroke-width="1.4" stroke-linejoin="round"/>' for p, c in f)
    out += f'<polygon points="{pts((cx - t*.6, ty + 2), (cx - t*.1, ty + 2), (cx - t*.5, my - 2))}" fill="#FFFFFF" opacity=".8"/>'
    return out

def glint(cx, cy, r, col='#FFFFFF', glow='#FFFFFF', go=.7):
    k = r * .16
    return (f'<circle cx="{cx}" cy="{cy}" r="{r*.55}" fill="{glow}" opacity="{go}" filter="url(#blur6)"/>'
            f'<path fill="{col}" d="M{cx} {cy-r} Q{cx+k} {cy-k} {cx+r} {cy} Q{cx+k} {cy+k} {cx} {cy+r} '
            f'Q{cx-k} {cy+k} {cx-r} {cy} Q{cx-k} {cy-k} {cx} {cy-r} Z"/>')

# ---------------- CORONAS (cabeza) ----------------
TIPS_X = [132, 176, 220, 264, 308]
def arc_y(x):  # borde superior frontal de la banda
    t = (x - 110) / 220
    return 62 + 60 * t * (1 - t)

def crown(metal_id, metal, cap_stops, kind):
    defs = grad_lin(metal_id, metal) + grad_rad('cap', op(cap_stops), .5, .3, .8)
    tip_h = [52, 58, 70, 58, 52]
    pts = ['M110 62']
    valleys = [154, 198, 242, 286]
    for i, x in enumerate(TIPS_X):
        ty = arc_y(x) - tip_h[i]
        # lados ligeramente cóncavos
        pts.append(f'Q{x-12} {arc_y(x)-tip_h[i]*.45} {x} {ty:.1f}')
        nx = valleys[i] if i < 4 else 330
        pts.append(f'Q{x+12} {arc_y(x)-tip_h[i]*.45} {nx} {arc_y(nx):.1f}')
    spikes = ' '.join(pts) + ' Q220 92 110 62 Z'
    g = [defs]
    g.append('<g filter="url(#sh)">')
    # gorro de terciopelo detrás de las puntas
    g.append('<path fill="url(#cap)" d="M120 64 C130 6 310 6 320 64 Q220 50 120 64 Z"/>')
    g.append('<path fill="none" stroke="#000" stroke-opacity=".18" stroke-width="3" d="M150 40 C180 26 260 26 290 40"/>')
    # aro trasero (se ve entre puntas)
    g.append(f'<path fill="none" stroke="url(#{metal_id})" stroke-width="9" opacity=".75" d="M112 64 Q220 34 328 64"/>')
    # puntas
    g.append(f'<path fill="url(#{metal_id})" stroke="#000" stroke-opacity=".35" stroke-width="2.2" stroke-linejoin="round" d="{spikes}"/>')
    g.append(f'<path fill="url(#sheen)" opacity=".55" d="{spikes}"/>')
    # banda frontal
    band = 'M110 62 Q220 92 330 62 L326 100 Q220 132 114 100 Z'
    g.append(f'<path fill="url(#{metal_id})" stroke="#000" stroke-opacity=".35" stroke-width="2.2" d="{band}"/>')
    g.append('<path fill="none" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="2.5" d="M114 68 Q220 98 326 68"/>')
    g.append('<path fill="none" stroke="#000" stroke-opacity=".25" stroke-width="2.5" d="M116 95 Q220 126 324 95"/>')
    # bolitas / gemas en puntas
    for i, x in enumerate(TIPS_X):
        ty = arc_y(x) - tip_h[i]
        if kind == 'diamante' and i == 2:
            continue
        gid = f'tb{i}'
        g.append(grad_rad(gid, op([(0, '#FFFFFF'), (.4, metal[1][1]), (1, metal[3][1])]), .35, .3, .7))
        g.append(f'<circle cx="{x}" cy="{ty:.1f}" r="8.5" fill="url(#{gid})" stroke="#000" stroke-opacity=".3" stroke-width="1.5"/>')
    # gemas en la banda
    if kind == 'oro':
        g.append(gem(220, 104, 13, 11, '#FFB3B3', '#D41A2C', '#5E0010'))
        g.append(gem(166, 98, 10, 9, '#B8D8FF', '#1F5FD6', '#0A2560'))
        g.append(gem(274, 98, 10, 9, '#B8D8FF', '#1F5FD6', '#0A2560'))
        g.append(gem(128, 86, 7, 6.5, '#B8FFD8', '#14A35A', '#05401F'))
        g.append(gem(312, 86, 7, 6.5, '#B8FFD8', '#14A35A', '#05401F'))
    else:  # diamante
        for x, y, s in [(220, 100, 13), (168, 95, 9), (272, 95, 9), (130, 84, 7), (310, 84, 7)]:
            g.append(diamond(x, y - s * .2, s))
        g.append(diamond(220, -14, 34))
    g.append('</g>')
    if kind == 'diamante':
        g.append(glint(262, -26, 18) + glint(176, 0, 11) + glint(330, 40, 10))
    else:
        g.append(glint(252, 0, 13, '#FFFFFF', '#FFE9A0'))
    return f'<g transform="translate(0 -24) rotate(6 220 60)">{"".join(g)}</g>'

def laurel():
    defs = grad_lin('leaf', SILVER, 0, 0, 1, 1)
    cx, cy, rx, ry = 225, 98, 172, 72
    g = [defs, '<g filter="url(#sh)">']
    stem = []
    for side, a0, a1 in [(-1, 192, 262), (1, 348, 278)]:
        n = 9
        pts = []
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a)))
        d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)
        stem.append(f'<path d="{d}" fill="none" stroke="#7B8898" stroke-width="5" stroke-linecap="round"/>')
        for i in range(1, n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            x, y = cx + rx * math.cos(a), cy + ry * math.sin(a)
            tang = math.degrees(math.atan2(ry * math.cos(a), -rx * math.sin(a))) * (1 if side < 0 else -1)
            for k, off in [(0, 1), (1, -1)]:
                ang = (math.degrees(a) + 90 * side * (1 if side < 0 else -1))
                rot = math.degrees(math.atan2(ry * math.cos(a), -rx * math.sin(a)))
                rot = rot + (180 if side > 0 else 0) + off * 32
                lx = x + off * 9 * math.cos(a)
                ly = y + off * 9 * math.sin(a)
                g.append(f'<ellipse cx="{lx:.1f}" cy="{ly:.1f}" rx="22" ry="8.5" transform="rotate({rot:.1f} {lx:.1f} {ly:.1f})" '
                         f'fill="url(#leaf)" stroke="#5E6B7A" stroke-width="1.6"/>')
                g.append(f'<path d="M{lx-14*math.cos(math.radians(rot)):.1f} {ly-14*math.sin(math.radians(rot)):.1f} L{lx+14*math.cos(math.radians(rot)):.1f} {ly+14*math.sin(math.radians(rot)):.1f}" stroke="#7B8898" stroke-width="1.2" opacity=".7"/>')
    g.insert(2, ''.join(stem))
    # broche central
    g.append(grad_rad('brooch', op([(0, '#FFFFFF'), (.5, '#C9D2DC'), (1, '#6E7C8C')]), .35, .3, .7))
    g.append('<circle cx="225" cy="27" r="15" fill="url(#brooch)" stroke="#5E6B7A" stroke-width="2"/>')
    g.append('</g>')
    g.append(glint(300, 8, 14) + glint(120, 40, 10))
    return f'<g transform="rotate(6 225 90)">{"".join(g)}</g>'

# ---------------- CASCOS (en la palma) ----------------
def helmet_turbo():
    defs = (grad_rad('shR', op([(0, '#FFB0A8'), (.3, '#EE4A40'), (.72, '#B01E1E'), (1, '#5E0A0A')]), .32, .25, .85)
            + grad_lin('vis', op([(0, '#3D5170'), (.5, '#18202E'), (1, '#0B0F17')]))
            + grad_lin('bolt', op([(0, '#FFF3A0'), (.5, '#FFD23F'), (1, '#E89A00')])))
    shell = 'M402 372 C398 312 438 276 492 276 C548 276 578 316 574 366 C572 398 560 420 540 430 L440 432 C418 424 404 402 402 372 Z'
    s = [defs, '<g filter="url(#sh2)">',
         f'<path d="{shell}" fill="url(#shR)" stroke="#4A0606" stroke-width="2"/>',
         # franja blanca con cuadros
         '<path d="M478 277 C522 279 554 300 568 332 L552 338 C540 310 514 292 476 289 Z" fill="#F5F7FA"/>']
    for i in range(7):
        t = i / 7
        x = 482 + 78 * t; y = 281 + 46 * t * t + 2
        if i % 2 == 0:
            s.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="9" height="7" fill="#14213D" transform="rotate({18+30*t:.0f} {x:.1f} {y:.1f})"/>')
    s += ['<path d="M408 342 C412 314 442 299 478 301 C506 303 520 320 518 344 C516 364 496 376 464 376 C430 376 408 366 408 342 Z" fill="#1a1a1a"/>',
          '<path d="M413 341 C417 318 444 306 476 308 C500 310 512 324 510 343 C508 360 492 369 464 369 C434 369 413 361 413 341 Z" fill="url(#vis)"/>',
          '<path d="M422 334 C440 316 478 310 500 320 C476 316 448 322 430 340 Z" fill="#FFFFFF" opacity=".38"/>',
          '<path d="M470 360 C486 358 498 352 504 344" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="3" fill="none"/>',
          '<path d="M548 318 L522 356 L538 356 L524 394 L562 346 L544 346 L558 318 Z" fill="url(#bolt)" stroke="#8F5A00" stroke-width="2" stroke-linejoin="round"/>',
          '<rect x="438" y="388" width="22" height="5" rx="2.5" fill="#3a0a0a"/><rect x="438" y="398" width="22" height="5" rx="2.5" fill="#3a0a0a"/>',
          '<path d="M440 432 C470 442 520 442 540 430 L538 420 C516 430 470 432 442 424 Z" fill="#1d1d1d"/>',
          '<ellipse cx="452" cy="292" rx="28" ry="11" transform="rotate(-24 452 292)" fill="#FFFFFF" opacity=".6" filter="url(#blur2)"/>',
          '<circle cx="530" cy="300" r="4" fill="#FFFFFF" opacity=".8"/>',
          '</g>']
    return ''.join(s)

def helmet_jet():
    defs = (grad_rad('shT', op([(0, '#B9FFF1'), (.3, '#36C7B2'), (.72, '#168573'), (1, '#0A453C')]), .32, .25, .85)
            + grad_rad('inner', op([(0, '#5A616C'), (.6, '#2B3038'), (1, '#16191E')]), .45, .4, .7))
    shell = 'M404 380 C400 316 440 278 492 278 C546 278 574 318 570 372 C568 400 556 420 538 428 L470 432 C436 430 406 412 404 380 Z'
    return ''.join([defs, '<g filter="url(#sh2)">',
        f'<path d="{shell}" fill="url(#shT)" stroke="#063A32" stroke-width="2"/>',
        '<path d="M486 279 C522 282 550 300 562 330 L548 336 C536 308 512 292 482 289 Z" fill="#F5F7FA"/>',
        '<path d="M494 281 C528 286 552 304 562 330" stroke="#14213D" stroke-width="2.5" fill="none" opacity=".5"/>',
        # abertura frontal (casco abierto) con acolchado
        '<path d="M408 378 C410 346 436 328 466 330 C494 332 512 354 510 384 C508 410 488 428 460 428 C430 428 408 406 408 378 Z" fill="#40464F"/>',
        '<path d="M416 378 C418 352 440 338 465 340 C489 342 502 360 501 384 C499 405 483 420 460 420 C436 420 416 402 416 378 Z" fill="url(#inner)"/>',
        '<path d="M425 372 C432 356 450 348 470 350" stroke="#7A818C" stroke-width="3" fill="none" opacity=".6"/>',
        # visera transparente levantada
        '<path d="M410 336 C412 300 446 282 486 284 C512 286 528 298 534 312 C514 302 486 298 458 306 C436 312 418 324 410 336 Z" fill="#E8FBFF" fill-opacity=".38" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="2"/>',
        '<circle cx="520" cy="338" r="7" fill="#C9D2DC" stroke="#6E7C8C" stroke-width="2"/>',
        # barbiquejo
        '<path d="M500 428 C498 452 478 460 462 452" stroke="#1d1d1d" stroke-width="5" fill="none" stroke-linecap="round"/>',
        '<rect x="454" y="446" width="14" height="10" rx="2" fill="#C9D2DC" stroke="#6E7C8C" stroke-width="1.5"/>',
        '<ellipse cx="454" cy="294" rx="26" ry="10" transform="rotate(-24 454 294)" fill="#FFFFFF" opacity=".6" filter="url(#blur2)"/>',
        '</g>'])

def helmet_cross():
    defs = (grad_rad('shO', op([(0, '#FFE2B0'), (.3, '#FA9A2A'), (.72, '#D2620A'), (1, '#7A3300')]), .32, .25, .85)
            + grad_lin('lens', op([(0, '#FFD36B'), (.35, '#FF7A3D'), (.7, '#8A4DF2'), (1, '#2BB3E0')]), 0, 0, 1, 1))
    shell = 'M406 360 C402 304 444 274 496 274 C550 274 578 314 574 364 C572 396 558 420 538 430 L470 432 C446 434 420 428 404 412 C396 400 398 384 406 360 Z'
    return ''.join([defs, '<g filter="url(#sh2)">',
        f'<path d="{shell}" fill="url(#shO)" stroke="#5A2400" stroke-width="2"/>',
        # gráficos laterales
        '<path d="M518 298 C546 310 564 336 566 366 L552 368 C548 342 534 320 512 308 Z" fill="#14213D"/>',
        '<path d="M530 380 C548 380 560 372 566 360 L566 384 C556 396 540 400 526 398 Z" fill="#F5F7FA"/>',
        # mentonera saliente
        '<path d="M404 412 C390 404 384 388 390 374 L420 382 C422 398 432 410 448 418 Z" fill="#B5530A" stroke="#5A2400" stroke-width="2"/>',
        '<rect x="398" y="388" width="18" height="4" rx="2" fill="#3a1600"/><rect x="402" y="397" width="18" height="4" rx="2" fill="#3a1600"/>',
        # visera (peak)
        '<path d="M400 316 C392 296 408 278 440 272 L526 272 C500 280 472 296 454 318 C440 324 416 326 400 316 Z" fill="#F7931E" stroke="#5A2400" stroke-width="2"/>',
        '<path d="M404 314 C420 318 440 316 452 312" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="2.5" fill="none"/>',
        # abertura + gafas
        '<path d="M412 336 C416 318 440 308 470 310 C496 312 510 324 510 342 C510 358 496 366 470 366 C440 366 414 358 412 336 Z" fill="#1d2128"/>',
        '<path d="M410 344 C450 356 520 354 572 336" stroke="#111" stroke-width="13" fill="none"/>',
        '<path d="M416 338 C420 324 442 316 468 318 C492 320 504 330 504 344 C504 356 490 362 468 362 C442 362 418 354 416 338 Z" fill="url(#lens)" stroke="#111" stroke-width="6"/>',
        '<path d="M426 334 C440 324 462 322 480 326" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="3" fill="none"/>',
        '<ellipse cx="470" cy="286" rx="24" ry="8" transform="rotate(-12 470 286)" fill="#FFFFFF" opacity=".55" filter="url(#blur2)"/>',
        '</g>'])

# ---------------- FONDOS ----------------
def back_ventas(kind):
    if kind == 'plata':
        return glint(-20, 90, 26, '#FFFFFF', '#DDE6F0') + glint(470, 60, 20, '#FFFFFF', '#DDE6F0') + glint(-40, 330, 14, '#FFFFFF', '#DDE6F0')
    if kind == 'oro':
        return (grad_rad('halo', [(0, '#FFE08A', .75), (.55, '#FFC83D', .3), (1, '#FFC83D', 0)]) +
                '<circle cx="225" cy="190" r="270" fill="url(#halo)"/>' +
                glint(-30, 80, 30, '#FFFFFF', '#FFD76A', .9) + glint(480, 50, 24, '#FFFFFF', '#FFD76A', .9)
                + glint(500, 250, 14, '#FFFFFF', '#FFD76A') + glint(-50, 340, 16, '#FFFFFF', '#FFD76A'))
    if kind == 'diamante':
        return (grad_rad('halo', [(0, '#BFF1FF', .8), (.55, '#62C6EC', .3), (1, '#62C6EC', 0)]) +
                '<circle cx="225" cy="190" r="290" fill="url(#halo)"/>' +
                glint(-30, 70, 34, '#FFFFFF', '#7FD8F5', .9) + glint(490, 40, 28, '#FFFFFF', '#7FD8F5', .9)
                + glint(520, 230, 18, '#FFFFFF', '#7FD8F5') + glint(-60, 300, 20, '#FFFFFF', '#7FD8F5')
                + glint(40, -30, 14, '#FFFFFF', '#7FD8F5') + glint(400, -20, 12, '#FFFFFF', '#7FD8F5'))
    return ''

def flame(x0, w, h, base, c, blur=None):
    d = (f'M{x0-w/2:.0f} {base} C{x0-w/2:.0f} {base-h*.45:.0f} {x0-w*.05:.0f} {base-h*.55:.0f} {x0+w*.12:.0f} {base-h:.0f} '
         f'C{x0+w*.05:.0f} {base-h*.62:.0f} {x0+w/2:.0f} {base-h*.5:.0f} {x0+w/2:.0f} {base} Z')
    f = f' filter="url(#{blur})"' if blur else ''
    return f'<path d="{d}" fill="{c}"{f}/>'

def back_motos(kind):
    if kind == 'turbo':
        defs = (grad_lin('fl', [(0, '#D42A00', 0), (.25, '#E63A00', .85), (.55, '#FF7A00', 1), (.82, '#FFC12E', 1), (1, '#FFF6A0', 1)])
                + grad_lin('fl2', [(0, '#FF9A00', 0), (.4, '#FFC12E', 1), (1, '#FFFBD0', 1)]))
        s = [defs]
        base = 800
        tongues = [(-10, 90, 250), (50, 100, 320), (110, 80, 230), (390, 80, 220), (450, 100, 300), (505, 80, 230)]
        s.append('<g opacity=".55">' + ''.join(flame(x, w * 1.2, h * 1.05, base + 10, '#FF6A00', 'blur14') for x, w, h in tongues) + '</g>')
        s.append(''.join(flame(x, w, h, base, 'url(#fl)', 'blur2') for x, w, h in tongues))
        s.append(''.join(flame(x + 6, w * .55, h * .6, base, 'url(#fl2)', 'blur2') for x, w, h in tongues))
        for x, y in [(-60, 380), (20, 260), (520, 300), (470, 250)]:
            s.append(f'<circle cx="{x}" cy="{y}" r="5" fill="#FFD23F" filter="url(#blur2)"/>')
        return ''.join(s)
    if kind == 'aceleracion':
        defs = grad_lin('wind', [(0, '#FFFFFF', 0), (.7, '#FFE2C2', .85), (1, '#FFFFFF', 1)], 0, 0, 1, 0)
        s = [defs]
        for x1, x2, y, w in [(-90, 70, 300, 7), (-70, 40, 345, 4), (-100, 30, 420, 9), (-80, 60, 470, 5), (-95, 20, 560, 8), (-70, 50, 610, 4), (-90, 0, 700, 6)]:
            s.append(f'<path d="M{x1} {y} H{x2}" stroke="url(#wind)" stroke-width="{w}" stroke-linecap="round" filter="url(#blur2)"/>')
            s.append(f'<path d="M{x1+20} {y+3} H{x2-10}" stroke="#F08A24" stroke-opacity=".95" stroke-width="{max(3, w/2):.0f}" stroke-linecap="round"/>')
        return ''.join(s)
    if kind == 'arranque':
        defs = grad_rad('smoke', [(0, '#E9EEF3', .95), (.6, '#C3CCD6', .6), (1, '#C3CCD6', 0)])
        return defs + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#smoke)" filter="url(#blur6)"/>'
                              for x, y, r in [(-10, 770, 60), (50, 790, 52), (-70, 735, 46), (-50, 680, 32), (-100, 660, 22), (100, 800, 42)])
    return ''

LAYERS = {
    'head-plata': laurel(),
    'head-oro': crown('mt', GOLD, [(0, '#E0405A'), (.6, '#9C0E28'), (1, '#4A0412')], 'oro'),
    'head-diamante': crown('mt', PLAT, [(0, '#3E78D8'), (.6, '#163E8C'), (1, '#081A40')], 'diamante'),
    'arm-arranque': '<g transform="translate(510 440) scale(1.2) translate(-485 -432)">' + helmet_jet() + '</g>',
    'arm-aceleracion': '<g transform="translate(510 440) scale(1.2) translate(-485 -432)">' + helmet_cross() + '</g>',
    'arm-turbo': '<g transform="translate(510 440) scale(1.2) translate(-485 -432)">' + helmet_turbo() + '</g>',
    'back-plata': back_ventas('plata'),
    'back-oro': back_ventas('oro'),
    'back-diamante': back_ventas('diamante'),
    'back-arranque': back_motos('arranque'),
    'back-aceleracion': back_motos('aceleracion'),
    'back-turbo': back_motos('turbo'),
}

os.makedirs(os.path.join(D, 'layers'), exist_ok=True)
for name, body in LAYERS.items():
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
           f'<defs>{COMMON}</defs><g transform="translate({OX} {OY})">{body}</g></svg>')
    open(os.path.join(D, 'layers', name + '.html'), 'w', encoding='utf-8').write(
        f'<html><body style="margin:0;background:transparent">{svg}</body></html>')
print(len(LAYERS), 'capas')
