# -*- coding: utf-8 -*-
import json, os, math, sys
ROOT = sys.argv[1]
P = os.path.join(ROOT, 'project')
S = os.path.join(P, 'slides')

# ---------------- LEONES ----------------
MANE_PTS = [(50,29),(47.6,38),(41,44.6),(32,47),(23,44.6),(16.4,38),(14,29),(16.4,20),(23,13.4),(32,11),(41,13.4),(47.6,20)]

def star4(cx, cy, r, fill):
    k = r*0.28
    return (f'<path fill="{fill}" d="M{cx} {cy-r} Q{cx+k} {cy-k} {cx+r} {cy} Q{cx+k} {cy+k} {cx} {cy+r} '
            f'Q{cx-k} {cy+k} {cx-r} {cy} Q{cx-k} {cy-k} {cx} {cy-r} Z"/>')

def star5(cx, cy, r, fill):
    pts = []
    for i in range(10):
        a = -math.pi/2 + i*math.pi/5
        rr = r if i % 2 == 0 else r*0.45
        pts.append(f'{cx+rr*math.cos(a):.1f},{cy+rr*math.sin(a):.1f}')
    return f'<polygon fill="{fill}" points="{" ".join(pts)}"/>'

def lion_head(m1, m2, face, det, mood='neutral', ears=True, eyes=True):
    o = []
    for i, (x, y) in enumerate(MANE_PTS):
        o.append(f'<circle fill="{m1 if i%2==0 else m2}" cx="{x}" cy="{y}" r="9"/>')
    if ears:
        o.append(f'<circle fill="{m1}" cx="21" cy="16" r="6"/><circle fill="{m1}" cx="43" cy="16" r="6"/>')
        o.append(f'<circle fill="{det}" cx="21" cy="16" r="2.6" opacity="0.45"/><circle fill="{det}" cx="43" cy="16" r="2.6" opacity="0.45"/>')
    return ''.join(o), face, det, mood, eyes

def face_part(face, det, mood, eyes=True):
    o = [f'<circle fill="{face}" cx="32" cy="30" r="15.5"/>']
    if eyes:
        o.append(f'<circle fill="{det}" cx="26" cy="28" r="2.7"/><circle fill="{det}" cx="38" cy="28" r="2.7"/>')
        o.append('<circle fill="#FFFFFF" cx="27" cy="27" r="0.9"/><circle fill="#FFFFFF" cx="39" cy="27" r="0.9"/>')
    o.append(f'<path fill="{det}" d="M32 39 l-4.2 -4.2 q4.2 -2.4 8.4 0 z"/>')
    if mood == 'feliz':
        o.append(f'<path fill="{det}" opacity="0.92" d="M23.5 42.5 q8.5 8 17 0 q-1.5 6.5 -8.5 6.5 q-7 0 -8.5 -6.5 z"/>')
    elif mood == 'decidido':
        o.append(f'<path fill="{det}" opacity="0.92" d="M24.5 42.5 q7.5 6 15 0 q-1.5 5 -7.5 5 q-6 0 -7.5 -5 z"/>')
        o.append(f'<path stroke="{det}" fill="none" stroke-width="1.8" stroke-linecap="round" d="M21.5 22 l7.5 2.6 M42.5 22 l-7.5 2.6"/>')
    else:
        o.append(f'<path stroke="{det}" fill="none" stroke-width="1.8" stroke-linecap="round" d="M32 39 v3.2 M32 42.2 q-4 3.4 -8 1 M32 42.2 q4 3.4 8 1"/>')
    o.append('<circle fill="#FF9DB0" opacity="0.35" cx="22.5" cy="35" r="2.6"/><circle fill="#FF9DB0" opacity="0.35" cx="41.5" cy="35" r="2.6"/>')
    return ''.join(o)

WHITE = ('#FFFFFF', '#E6EDF7', '#EAF1FF', '#3F5C7C')  # mane1, mane2, face, detail (Realzza)

def crown(fill, stroke, gem=None):
    s = (f'<path fill="{fill}" stroke="{stroke}" stroke-width="1.4" stroke-linejoin="round" '
         f'd="M17 6 L19 -8 L26 -1 L32 -12 L38 -1 L45 -8 L47 6 Q32 2 17 6 Z"/>')
    s += f'<circle fill="{stroke}" cx="19" cy="-8" r="1.8"/><circle fill="{stroke}" cx="45" cy="-8" r="1.8"/>'
    if gem:
        s += (f'<polygon fill="{gem[0]}" stroke="{gem[1]}" stroke-width="1.2" stroke-linejoin="round" '
              'points="27.5,-12 36.5,-12 39.5,-8 32,0 24.5,-8"/>')
        s += f'<path stroke="{gem[1]}" stroke-width="0.9" fill="none" d="M24.5 -8 H39.5 M29.5 -12 L32 0 L34.5 -12"/>'
    else:
        s += f'<circle fill="#D94F4F" cx="32" cy="-12" r="2.2"/><circle fill="#2F7BD6" cx="32" cy="2.2" r="1.7"/>'
    return s

def helmet(col, dark, stripe='#FFFFFF', bolt=False):
    s = f'<path fill="{col}" stroke="{dark}" stroke-width="1.6" stroke-linejoin="round" d="M4 34 Q2 -4 32 -4 Q62 -4 60 34 L52 34 Q50 22 32 22 Q14 22 12 34 Z"/>'
    s += f'<path fill="none" stroke="{dark}" stroke-width="3" stroke-linecap="round" d="M13 30 Q15 21 32 21 Q49 21 51 30"/>'
    s += f'<path fill="none" stroke="{stripe}" stroke-width="3.2" stroke-linecap="round" d="M15 5 Q32 -4 49 5"/>'
    if bolt:
        s += '<path fill="#FFD23F" stroke="#8F1F1F" stroke-width="0.8" d="M34 -2 L27 7 L32 7 L29 13 L37 4 L32 4 Z"/>'
    s += f'<rect x="0" y="29" width="10" height="9" rx="3" fill="{dark}"/><rect x="54" y="29" width="10" height="9" rx="3" fill="{dark}"/>'
    return s

def speed_lines(col, n=3):
    ys = [18, 30, 42][:n]
    return ''.join(f'<path stroke="{col}" stroke-width="2.6" stroke-linecap="round" d="M{-24+i*3} {y} H{-6+i*2}"/>' for i, y in enumerate(ys))

def flames():
    return ('<path fill="#FF8A1F" d="M8 52 Q-14 50 -24 34 Q-12 38 -8 30 Q-20 22 -18 6 Q-8 18 0 16 Q-4 4 6 -4 Q8 10 14 14 Z"/>'
            '<path fill="#FFD23F" d="M10 46 Q-6 44 -13 34 Q-4 36 -2 29 Q-10 22 -9 12 Q-3 21 4 20 Q2 11 8 6 Q9 16 14 19 Z"/>')

def medal_chin(m, d, ribbon='#1A5FAD'):
    return (f'<path fill="{ribbon}" d="M24 50 L30 64 L34 64 L28 50 Z M40 50 L34 64 L30 64 L36 50 Z"/>'
            f'<circle fill="{m}" stroke="{d}" stroke-width="1.6" cx="32" cy="66" r="7.5"/>' + star5(32, 66, 4.6, d))

def goggles(col):
    return (f'<path stroke="#3F5C7C" stroke-width="2.4" fill="none" d="M14 27 H18 M46 27 H50"/>'
            f'<circle cx="26" cy="28" r="5.6" fill="#D7F1FF" stroke="{col}" stroke-width="2.6"/>'
            f'<circle cx="38" cy="28" r="5.6" fill="#D7F1FF" stroke="{col}" stroke-width="2.6"/>'
            f'<path stroke="{col}" stroke-width="2.4" fill="none" d="M31.4 28 H32.6"/>'
            '<circle fill="#3F5C7C" cx="26" cy="28.5" r="2.3"/><circle fill="#3F5C7C" cx="38" cy="28.5" r="2.3"/>'
            '<path stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round" d="M23 25.5 l2 -1.5 M35 25.5 l2 -1.5"/>')

def handlebar(col, dark):
    return (f'<path fill="{col}" stroke="{dark}" stroke-width="1.4" stroke-linejoin="round" d="M19 57 Q32 51 45 57 L43 72 Q32 77 21 72 Z"/>'
            f'<circle cx="32" cy="64" r="6.4" fill="#FFF3B0" stroke="{dark}" stroke-width="1.6"/>'
            '<circle cx="30" cy="62" r="2" fill="#FFFFFF"/>'
            '<path fill="none" stroke="#3F5C7C" stroke-width="3.2" stroke-linecap="round" d="M2 50 Q10 58 21 57 M43 57 Q54 58 62 50"/>'
            f'<rect x="-3" y="45" width="9" height="7" rx="3" fill="{dark}" transform="rotate(30 1.5 48.5)"/>'
            f'<rect x="58" y="45" width="9" height="7" rx="3" fill="{dark}" transform="rotate(-30 62.5 48.5)"/>')

def goggles_up(col):
    return ('<path stroke="#5B3A1E" stroke-width="2.6" fill="none" stroke-linecap="round" d="M7 20 Q32 8 57 20"/>'
            f'<circle cx="25.5" cy="15.5" r="5.4" fill="#D7F1FF" stroke="{col}" stroke-width="2.4"/>'
            f'<circle cx="38.5" cy="15.5" r="5.4" fill="#D7F1FF" stroke="{col}" stroke-width="2.4"/>'
            f'<path stroke="{col}" stroke-width="2.2" fill="none" d="M30.8 15.5 H33.2"/>'
            '<path stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round" d="M23 13.5 l2 -1.5 M36 13.5 l2 -1.5"/>')

def laurel(c, d):
    o = []
    for i in range(6):
        for s in (-1, 1):
            a = math.radians(-90 + s * (14 + i * 13)); x, y = 32 + 24*math.cos(a), 30 + 24*math.sin(a)
            o.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="6" ry="2.7" fill="{c if i%2 else "#F4F7FB"}" stroke="{d}" stroke-width="1" transform="rotate({math.degrees(a)+90+s*28:.0f} {x:.1f} {y:.1f})"/>')
    return ''.join(o)

def lion_svg(kind, size=300, label=''):
    """viewBox 0 0 120 120; cabeza base desplazada (28,32)."""
    back, mid, front = '', '', ''
    if kind == 'bronce':
        mane = lion_head('#E0AC84', '#C98A5C', '#FFF0E4', '#5A3218', 'neutral')
        front = medal_chin('#D08A55', '#7A4520')
    elif kind == 'plata':
        mane = lion_head('#D5DCE4', '#B4BFCB', '#F4F7FB', '#3F5C7C', 'neutral')
        front = laurel('#C9D2DC', '#6E7C8C') + medal_chin('#C9D2DC', '#6E7C8C')
        back = star4(-8, 6, 5, '#B4BFCB') + star4(72, 52, 4, '#B4BFCB')
    elif kind == 'oro':
        mane = lion_head('#F6C54E', '#E7A93A', '#FFF1CF', '#5B3A0E', 'feliz')
        front = crown('#F6C54E', '#B9801A')
        back = star4(-10, 10, 5.5, '#F6C54E') + star4(74, 8, 4.5, '#F6C54E') + star4(72, 54, 4, '#E7A93A')
    elif kind == 'diamante':
        mane = lion_head('#9FE3F8', '#62C6EC', '#EEFAFF', '#1F4E79', 'feliz')
        front = crown('#CFF3FF', '#2A8FB8', gem=('#FFFFFF', '#2A8FB8'))
        back = (star4(-12, 4, 6.5, '#62C6EC') + star4(76, 4, 5, '#9FE3F8') + star4(-6, 50, 4, '#9FE3F8')
                + star4(74, 50, 6, '#62C6EC'))
    elif kind == 'arranque':
        mane = lion_head(*WHITE, 'neutral')
        mid = helmet('#2BB3A0', '#1B7F72')
    elif kind == 'aceleracion':
        mane = lion_head(*WHITE, 'feliz')
        back = speed_lines('#F08A24')
        mid = '<path fill="#F08A24" d="M18 52 Q32 60 46 52 L44 58 Q32 64 20 58 Z"/>'  # pañuelo
        front = goggles('#F08A24')
    elif kind == 'turbo':
        mane = lion_head(*WHITE, 'decidido')
        back = flames() + speed_lines('#D93A3A')
        mid = helmet('#D93A3A', '#8F1F1F', stripe='#FFD23F', bolt=True)
    elif kind == 'nitro':
        mane = lion_head(*WHITE, 'decidido')
        back = flames().replace('#FF8A1F', '#7B2FF2').replace('#FFD23F', '#39D5FF') + speed_lines('#7B2FF2')
        mid = helmet('#7B2FF2', '#43108F', stripe='#39D5FF', bolt=True)
    maneg, face, det, mood, eyes = mane
    if kind in ('arranque', 'turbo', 'nitro'):
        head = maneg + face_part(face, det, mood) + mid
    else:
        head = maneg + mid + face_part(face, det, mood, eyes=(kind != 'aceleracion'))
    if kind == 'aceleracion':
        head = maneg + face_part(face, det, mood) + goggles_up('#E07A12')
        front = ('<path fill="#F08A24" d="M17 50 Q32 58 47 50 L45 57 Q32 63 19 57 Z"/>'
                 '<path fill="#F08A24" d="M19 54 Q4 50 -10 58 Q0 60 -4 66 Q8 62 21 58 Z"/>')
    if kind in ('arranque', 'aceleracion', 'turbo', 'nitro'):
        front += handlebar({'arranque': '#2BB3A0', 'aceleracion': '#F08A24', 'turbo': '#D93A3A', 'nitro': '#7B2FF2'}[kind],
                           {'arranque': '#12665A', 'aceleracion': '#9C520A', 'turbo': '#7F1A1A', 'nitro': '#43108F'}[kind])
    svg = (f'<svg aria-label="{label}" width="{size}" height="{size}" viewBox="4 6 108 108" xmlns="http://www.w3.org/2000/svg">'
           f'<g transform="translate(28 32)">{back}{head}{front}</g></svg>')
    return svg

# ---------------- INSIGNIAS ----------------
def mini_lion(kind):
    """cabeza pequeña para el centro de la insignia (sin estrellas de fondo)"""
    if kind in ('bronce', 'plata', 'oro', 'diamante'):
        cols = {'bronce': ('#FFFFFF', '#FBE9DC', '#FFF6EF', '#5A3218'), 'plata': ('#FFFFFF', '#E6EDF7', '#F4F7FB', '#3F5C7C'),
                'oro': ('#FFFFFF', '#FFF3D6', '#FFF8E6', '#5B3A0E'),
                'diamante': ('#FFFFFF', '#E3F7FF', '#F2FBFF', '#1F4E79')}[kind]
        mane = lion_head(*cols, 'feliz' if kind not in ('plata', 'bronce') else 'neutral')
        return mane[0] + face_part(mane[1], mane[2], mane[3])
    mane = lion_head(*WHITE, 'feliz')
    if kind == 'arranque':
        return mane[0] + face_part(mane[1], mane[2], 'neutral') + helmet('#FFFFFF', '#CFE3E0', stripe='#2BB3A0')
    if kind == 'aceleracion':
        return mane[0] + face_part(mane[1], mane[2], 'feliz') + goggles_up('#E07A12')
    if kind == 'nitro':
        return mane[0] + face_part(mane[1], mane[2], 'decidido') + helmet('#FFFFFF', '#D9C7FB', stripe='#7B2FF2', bolt=True)
    return mane[0] + face_part(mane[1], mane[2], 'decidido') + helmet('#FFFFFF', '#F2C9C9', stripe='#D93A3A', bolt=True)

BADGE = {
    'bronce': ('#DDA274', '#B8733F', '#7A4520', 1),
    'plata': ('#C9D2DC', '#8E9BAA', '#6E7C8C', 2),
    'oro': ('#F6C54E', '#D79A22', '#9C6A10', 3),
    'diamante': ('#9FE3F8', '#3FAAD6', '#1F6E96', 4),
    'arranque': ('#3CC4B0', '#1B9483', '#12665A', 1),
    'aceleracion': ('#F6A04A', '#E07A12', '#9C520A', 2),
    'turbo': ('#E85656', '#C42D2D', '#7F1A1A', 3),
    'nitro': ('#9A5BFA', '#6A22DB', '#3D0F85', 4),
}

def badge_svg(kind, size=220, label=''):
    c1, c2, c3, n = BADGE[kind]
    o = []
    if kind in ('bronce', 'plata', 'oro', 'diamante'):
        # cintas
        o.append(f'<path fill="#1A5FAD" d="M62 130 L44 196 L66 184 L78 200 L92 140 Z"/>')
        o.append(f'<path fill="#14497F" d="M138 130 L156 196 L134 184 L122 200 L108 140 Z"/>')
        # borde dentado
        for i in range(24):
            a = i * 2 * math.pi / 24
            o.append(f'<circle fill="{c2}" cx="{100+76*math.cos(a):.1f}" cy="{96+76*math.sin(a):.1f}" r="9"/>')
        o.append(f'<circle fill="{c2}" cx="100" cy="96" r="76"/>')
        o.append(f'<circle fill="{c1}" cx="100" cy="96" r="66"/>')
        o.append(f'<circle fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2" cx="100" cy="96" r="58"/>')
        o.append(f'<g transform="translate(58.4 66) scale(1.3)">{mini_lion(kind)}</g>')
        xs = {1: [100], 2: [88, 112], 3: [76, 100, 124], 4: [70, 90, 110, 130]}[n]
        for x in xs:
            o.append(star5(x, 48 + abs(x - 100) * (.16 if n == 4 else 0), 8, '#FFFFFF'))
    else:
        o.append(f'<path fill="{c3}" d="M100 8 L180 34 V98 Q180 164 100 196 Q20 164 20 98 V34 Z"/>')
        o.append(f'<path fill="{c2}" d="M100 18 L170 41 V98 Q170 156 100 185 Q30 156 30 98 V41 Z"/>')
        o.append(f'<path fill="{c1}" d="M100 28 L160 48 V98 Q160 148 100 174 Q40 148 40 98 V48 Z"/>')
        # rueda detrás del león
        o.append(f'<circle fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="7" cx="100" cy="92" r="46"/>')
        for i in range(8):
            a = i * math.pi / 4
            o.append(f'<path stroke="#FFFFFF" stroke-opacity="0.25" stroke-width="3" d="M100 92 L{100+44*math.cos(a):.1f} {92+44*math.sin(a):.1f}"/>')
        o.append(f'<g transform="translate(61.6 52) scale(1.2)">{mini_lion(kind)}</g>')
        for i in range(n):
            y = 140 + i * 11 - (n - 1) * 5
            o.append(f'<path fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" d="M84 {y} L100 {y+8} L116 {y}"/>')
    return (f'<svg aria-label="{label}" width="{size}" height="{size}" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">'
            + ''.join(o) + '</svg>')

R = {'leon-corona-bronce-anim': '311ff1477ad0424ccb30ce87c48638fb', 'leon-moto-nitro-anim': '667f31e113616e965703ca4bc61197a1',
     'casco-aceleracion': '9d122ff0253c8275b8e02689a46548ad', 'casco-arranque': '17b84f4e089dd98e5a455d74e7c84374',
     'casco-turbo': 'd11af008b9fcded90605378eb894c366', 'leon-base': '21832e3538f40a44b36cafdd31144e4d',
     'leon-casco-aceleracion-anim': '8297901b41d623862dff8f1189e8e0c1', 'leon-casco-aceleracion': '11d4a6c89a20b738578ac2d191cf602d',
     'leon-casco-turbo-anim': 'd2e468add391fc356faf191e500e5146', 'leon-casco-turbo': '270863ab0872ec6ab4b04ebb5f71cfd4',
     'leon-corona-diamante-anim': 'c9bf9f642784cf5b750df1d25c1a9c0d', 'leon-corona-diamante': 'e269ab3beda6c4a576fb2d14f9ae7a6d',
     'leon-corona-oro-anim': '8b308f71a0fd452975f772c3eae41b58', 'leon-corona-oro': '85c7c1363cc0169d677e877263fb02b6',
     'leon-corona-plata-anim': 'c5b9ff4b4777c7acaa02d1df7483c98a', 'leon-corona-plata': 'f83baa1ac9a16adf8bcb3769e6c1b7ba',
     'leon-mano-arranque-anim': 'd690ae4a8162945edd743156f14420bf', 'leon-mano-arranque': 'db68fc610869a2543414fd94586a5f50',
     'leon-moto-aceleracion-anim': '1995b09c5abadf15a30c913b650fc76f', 'leon-moto-aceleracion': '3ce56a279c61a8ad32ba789836525c43',
     'leon-moto-arranque-anim': '5a306dafb221c2a6bc046ecc41c2a714', 'leon-moto-arranque': 'bb23b40b6d75a43d712dda9ca8867561',
     'leon-moto-turbo-anim': '5b9fba05ab5607b338d65214e0147510', 'leon-moto-turbo': '157344d9957eeacbe28383ee90bdfb6f'}
NOMBRE = {'bronce': 'Bronce', 'nitro': 'Nitro', 'plata': 'Plata', 'oro': 'Oro', 'diamante': 'Diamante', 'arranque': 'Arranque', 'aceleracion': 'Aceleración', 'turbo': 'Turbo'}
def ri(k, cls, alt, w, h):
    return f'<img class="{cls}" src="/_blob/{R[k]}" alt="{alt}" width="{w}" height="{h}">'

# ---------------- DECK ----------------
FOOT = '<p class="foot">Ruge Realzza · Temporada 1: Verano Salvaje</p>'
MODELO_F = '<p class="foot">Ejemplos con datos ficticios · Foco 12 · Ruge Realzza</p>'

def sec(id_, cls, body, notes=''):
    a = f'<aside>{notes}</aside>' if notes else ''
    return f'<section id="{id_}" class="{cls}">\n{body}\n{a}</section>\n'

slides = {}

slides['cover'] = sec('cover', 'dark cover ruge', f'''<div class="cover-txt">
<p class="eyebrow">Temporada 1 · Verano Salvaje</p>
<h1>Ruge Realzza</h1>
<p class="lead">Este verano, que se escuche tu rugido</p>
<p class="sub">Las categorías de vendedores de Chiclayo, Piura y Lima</p>
<p class="meta">Inicia el 2 de enero de 2027</p>
</div>
<div class="portada">{ri('leon-corona-diamante-anim', 'pl', 'León Realzza con corona de diamantes', 461, 820)}</div>''',
 'El 1 de enero es feriado: por eso la temporada inicia el sábado 2. Presentación para vendedores y jefes de tienda.')

slides['foco12'] = sec('foco12', 'dark', '''<p class="eyebrow">Lo principal · Foco 12</p>
<h2>Foco 12: así se mide tu mes</h2>
<div class="f12">
<div class="n a"><p class="v">12</p><h3>motos al mes</h3><p>La meta mínima: llegar es estar EN FOCO.</p></div>
<div class="n"><p class="v">90<small>%</small></p><h3>de gestión</h3><p>Llamadas, agendamientos, Market Place, KOMMO y 2 publicaciones diarias.</p></div>
<div class="n"><p class="v">1–5</p><h3>nota semanal</h3><p>Tu jefe te evalúa cada semana en 5 puntos.</p></div>
</div>
<div class="ritmo3"><div class="r"><b>3</b><span>motos por semana llevan a 12 en el mes</span></div><div class="r"><b>1</b><span>moto cada dos días laborables</span></div><div class="r"><b>90%</b><span>de gestión llena tu embudo para lograrlo</span></div></div>''', 'Foco 12 es la base de todo: los mismos tres números que mide Evaluación de vendedores. Sobre esa base se ganan las categorías de Ruge Realzza.')

slides['foco-estados'] = sec('foco-estados', 'light', '''<p class="eyebrow">Foco 12 · Motos</p>
<h2>12 motos al mes te ponen EN FOCO</h2>
<div class="focos">
<div class="fr"><p class="who">Vendedor A · 14 motos</p><div class="tr"><i style="width:93%;background:#17845f"></i><span class="goal" style="left:80%"></span></div><p class="st"><span class="pill p-ok">EN FOCO</span></p></div>
<div class="fr"><p class="who">Vendedor B · 7 motos</p><div class="tr"><i style="width:47%;background:#d9822b"></i><span class="goal" style="left:80%"></span></div><p class="st"><span class="pill p-mid">FUERA DE FOCO · faltan 5</span></p></div>
<div class="fr"><p class="who">Vendedor C · 2 motos</p><div class="tr"><i style="width:13%;background:#b3261e"></i><span class="goal" style="left:80%"></span></div><p class="st"><span class="pill p-bad">ALERTA CRÍTICA</span></p></div>
</div>
<div class="facts tight">
<p>La línea roja punteada es la meta de 12. Cuentan todas las motos a tu nombre, al cierre del mes.</p>
<p><b>3 motos por semana</b> llevan a 12 en el mes. El sistema te muestra la brecha, tu proyección y el ritmo que necesitas.</p>
</div>''' + MODELO_F, 'Ejemplos para explicar los estados; no son personas reales.')

slides['foco-abre'] = sec('foco-abre', 'light', '''<p class="eyebrow">De Foco 12 a Ruge Realzza</p>
<h2>Foco 12 es la base; las categorías son el premio</h2>
<div class="puerta">
<div class="pz base"><p class="tag">La base · Foco 12</p><h3>Lo que se mide cada mes</h3>
<ul><li>Meta de 12 motos: EN FOCO</li><li>Gestión diaria de 90% o más</li><li>Nota semanal de tu jefe</li></ul></div>
<div class="flecha">→</div>
<div class="pz cat"><p class="tag">El premio · Ruge Realzza</p><h3>Categorías y bonos</h3>
<ul><li>Ventas: Bronce a Diamante (Chiclayo)</li><li>Motos: Arranque a Nitro</li><li>Bono de S/ 100 a S/ 500 por categoría</li></ul></div>
</div>
<p class="note">Con la misma gestión y la misma nota de Foco 12 se abren tus categorías: <b>sin gestión de 90% no hay categoría</b>.</p>''' + FOOT,
 'La gestión y la nota que pide cada categoría son las mismas de Foco 12. Por eso Foco 12 es lo principal: es la puerta de entrada.')

slides['objetivo'] = sec('objetivo', 'light', '''<p class="eyebrow">Por qué</p>
<h2>Reconocer a quien vende, gestiona y se prepara</h2>
<div class="cards three">
<div class="card"><p class="num">1</p><h3>Reconocer el resultado</h3><p>Lo que vendes en el mes, en soles y en motos.</p></div>
<div class="card"><p class="num">2</p><h3>Premiar el método</h3><p>La gestión diaria y la evaluación de tu jefe de tienda también cuentan.</p></div>
<div class="card"><p class="num">3</p><h3>Dar una meta clara</h3><p>Cada mes sabes cuánto te falta para el siguiente nivel.</p></div>
</div>''' + FOOT, 'La categoría no es solo vender: también pesa cómo se trabaja el día a día.')

slides['temporadas'] = sec('temporadas', 'light', '''<p class="eyebrow">Todo el año</p>
<h2>Un rugido distinto en cada temporada</h2>
<div class="temps">
<div class="temp t1"><p class="tm">Enero a marzo</p><h3>Verano Salvaje</h3><p class="tl">«Este verano, que se escuche tu rugido»</p><p class="ta">Empezamos aquí</p></div>
<div class="temp t2"><p class="tm">Abril a junio</p><h3>Rugido de Otoño</h3><p class="tl">«Nadie baja el ritmo»</p></div>
<div class="temp t3"><p class="tm">Julio a septiembre</p><h3>Invierno a Toda Marcha</h3><p class="tl">«El frío no frena a la manada»</p></div>
<div class="temp t4"><p class="tm">Octubre a diciembre</p><h3>Cierre de Reyes</h3><p class="tl">«Termina el año con corona»</p></div>
</div>
<p class="note">Cambia la temporada, no las reglas: tu categoría se gana cada mes.</p>''' + FOOT, 'Los cortes se revisan en abril, justo al empezar la segunda temporada.')

slides['dos'] = sec('dos', 'light', '''<p class="eyebrow">Dos categorías</p>
<h2>Dos categorías independientes, cada mes</h2>
<div class="cards two">
<div class="card big ventas"><p class="tag">Ventas</p><h3>Monto neto del mes</h3><p class="levels">Bronce · Plata · Oro · Diamante</p></div>
<div class="card big motos"><p class="tag">Motos</p><h3>Unidades vendidas en el mes</h3><p class="levels">Arranque · Aceleración · Turbo · Nitro</p></div>
</div>
<p class="note">En Chiclayo puedes ser Oro en ventas y Turbo en motos el mismo mes. En Piura y Lima, solo motos.</p>''' + FOOT,
 'Son dos carriles separados: uno no depende del otro.')

slides['condiciones'] = sec('condiciones', 'light', '''<p class="eyebrow">Cómo se gana</p>
<h2>Tres condiciones, las tres a la vez</h2>
<div class="cards three">
<div class="card"><p class="num">1</p><h3>Resultado del mes</h3><p>Monto neto vendido (ventas) o motos vendidas (motos).</p></div>
<div class="card"><p class="num">2</p><h3>Nota de evaluación</h3><p>Promedio de tus notas semanales: 5 variables que califica tu jefe, del 1 al 5.</p></div>
<div class="card"><p class="num">3</p><h3>Gestión de 90% o más</h3><p>Promedio de tus 5 metas diarias, incluidas las 2 publicaciones en Market Place.</p></div>
</div>
<p class="note">Si una condición se queda corta, tu categoría baja o no se da: lo vemos en «Tu categoría la marca el requisito más bajo».</p>''' + FOOT)

slides['tiendas'] = sec('tiendas', 'light', f'''<p class="eyebrow">Por tienda</p>
<h2>Qué categorías tiene cada tienda</h2>
<div class="cards three">
<div class="card tienda"><h3>Realzza Chiclayo</h3><div class="tb">{badge_svg('oro', 190, 'Insignia de ventas')}{badge_svg('turbo', 190, 'Insignia de motos')}</div><p class="si">Ventas y motos</p><p>Puedes ganar las dos, una o ninguna.</p></div>
<div class="card tienda"><h3>Realzza Piura</h3><div class="tb">{badge_svg('turbo', 190, 'Insignia de motos')}</div><p class="si">Solo motos</p><p>Cuatro niveles: de Arranque a Nitro.</p></div>
<div class="card tienda"><h3>Realzza Lima</h3><div class="tb">{badge_svg('turbo', 190, 'Insignia de motos')}</div><p class="si">Solo motos</p><p>Cuatro niveles: de Arranque a Nitro.</p></div>
</div>
<p class="note">Los cortes de motos, la nota y la gestión son iguales en las 3 tiendas.</p>''' + FOOT, 'La categoría de ventas aplica solo en Chiclayo.')

def level_table(rows, head):
    tr = ''.join(f'<tr><td><span class="dot" style="background:{c}"></span>{n}</td><td><b>{r}</b></td><td>{nota}</td><td><b>{bono}</b></td></tr>'
                 for n, c, r, nota, bono in rows)
    return f'<table class="lvl"><tr><th>Nivel</th><th>{head}</th><th>Nota mínima</th><th>Bono</th></tr>{tr}</table>'

slides['niveles-ventas'] = sec('niveles-ventas', 'light', f'''<p class="eyebrow">Categoría Ventas · Realzza Chiclayo</p>
<h2>Niveles de ventas</h2>
<div class="split">
{level_table([('Bronce', '#B8733F', 'Desde S/ 49,999', '3.0', 'S/ 100'), ('Plata', '#8E9BAA', 'Desde S/ 70,000', '3.5', 'S/ 200'), ('Oro', '#E7A93A', 'Desde S/ 100,000', '4.0', 'S/ 300'), ('Diamante', '#3FAAD6', 'S/ 130,000 a más', '4.5', 'S/ 500')], 'Monto neto del mes')}
<div class="side">
<p><b>Monto neto</b> = ventas del mes − notas de crédito − incautaciones.</p>
<p>Las ventas sin derivación no suman al vendedor.</p>
<p><b>Gestión de 90% o más</b> en todos los niveles.</p>
</div>
</div>''' + FOOT, 'Diamante es el nivel más alto de ventas: S/ 130,000 a más, nota 4.5 y bono de S/ 500.')

slides['niveles-motos'] = sec('niveles-motos', 'light', f'''<p class="eyebrow">Categoría Motos · Chiclayo, Piura y Lima</p>
<h2>Niveles de motos</h2>
<div class="split">
{level_table([('Arranque', '#1B9483', 'De 5 a 7', '3.0', 'S/ 100'), ('Aceleración', '#E07A12', 'De 8 a 10', '3.5', 'S/ 200'), ('Turbo', '#C42D2D', 'De 11 a 14', '4.0', 'S/ 300'), ('Nitro', '#6A22DB', '15 a más', '4.5', 'S/ 500')], 'Motos del mes')}
<div class="side">
<p>Cuenta toda moto vendida, para el <b>vendedor que figura en la venta</b>, al cierre del mes.</p>
<p>Una moto anulada solo resta si se anula en el mismo mes.</p>
<p><b>Gestión de 90% o más</b> en todos los niveles.</p>
</div>
</div>''' + FOOT, 'Nitro es el nivel más alto de motos: 15 a más, nota 4.5 y bono de S/ 500.')

slides['nota'] = sec('nota', 'light', '''<p class="eyebrow">Condición 2</p>
<h2>La nota: se evalúa cada semana</h2>
<div class="cards five tight">
<div class="card sm"><h3>Conocimiento del producto</h3></div>
<div class="card sm"><h3>Manejo de financia&shy;miento</h3></div>
<div class="card sm"><h3>Técnica de cierre</h3></div>
<div class="card sm"><h3>Manejo de objeciones</h3></div>
<div class="card sm"><h3>Productividad del embudo</h3></div>
</div>
<div class="weeks">
<div class="wk"><p class="wl">Semana 1</p><p class="wn">3.4</p></div>
<div class="wk"><p class="wl">Semana 2</p><p class="wn">3.8</p></div>
<div class="wk"><p class="wl">Semana 3</p><p class="wn">3.6</p></div>
<div class="wk"><p class="wl">Semana 4</p><p class="wn">4.0</p></div>
<div class="wk total"><p class="wl">Nota del mes</p><p class="wn">3.7</p></div>
</div>
<div class="facts tight">
<p>El jefe puede evaluar a diario o cuando lo vea necesario; cada semana se promedia.</p>
<p><b>Nota del mes</b> = promedio de las notas semanales. Toda semana debe quedar evaluada.</p>
<p><b>Comentario obligatorio</b> si una variable tiene nota 1, 2 o 5.</p>
</div>''' + FOOT, 'Ejemplo: semanas 3.4, 3.8, 3.6 y 4.0 dan 3.7 en el mes, que alcanza Plata o Aceleración, pero no Oro ni Turbo (piden 4.0).')

slides['gestion'] = sec('gestion', 'light', '''<p class="eyebrow">Condición 3</p>
<h2>La gestión: 5 metas diarias, máximo 100% cada una</h2>
<div class="kpis k5">
<div class="kpi"><p class="big">30</p><p>llamadas</p></div>
<div class="kpi"><p class="big">5</p><p>agendamientos</p></div>
<div class="kpi"><p class="big">5</p><p>Market Place</p></div>
<div class="kpi"><p class="big">2</p><p>KOMMO</p></div>
<div class="kpi nuevo"><p class="kn">Nuevo</p><p class="big">2</p><p>publicaciones en Market Place</p></div>
</div>
<div class="facts">
<p>Cada meta del día cuenta hasta 100%: pasarte en una no compensa otra.</p>
<p><b>Ejemplo:</b> 24 llamadas = 80%; 7 agendamientos = 100% (no 140%).</p>
<p>Se promedian las metas del día y luego los días del mes. Para calificar se necesita <b>90% o más</b>.</p>
<p class="muted">Las mismas metas en Chiclayo, Piura y Lima. Quien no maneja KOMMO se mide con las otras 4.</p>
</div>''' + FOOT, 'Desde el 2 de enero se suma una quinta meta: 2 publicaciones diarias en Market Place, con su captura validada por el jefe de tienda.')

slides['publicaciones'] = sec('publicaciones', 'light', '''<p class="eyebrow">Nuevo · Gestión</p>
<h2>2 publicaciones diarias en Market Place</h2>
<div class="cards three pubs">
<div class="card"><p class="num">1</p><h3>Publica y toma la captura</h3><p>En la captura deben verse la <b>fecha y la hora</b> de la publicación.</p></div>
<div class="card"><p class="num">2</p><h3>Súbela en Mi Panel</h3><p>El mismo día, antes de las 9 p. m. Dos capturas, una por publicación.</p></div>
<div class="card"><p class="num">3</p><h3>Tu jefe la valida</h3><p>En el Panel del supervisor, ese mismo día: válida o no válida, con el motivo.</p></div>
</div>
<div class="pubx">
<div class="pubc no"><p class="tag">No es válida si</p>
<p>No se ve la fecha u hora</p><p>La fecha no es de hoy</p><p>No es una publicación de Market Place</p><p>Es repetida o de otra persona</p><p>No se lee o está borrosa</p></div>
<div class="pubc si"><p class="tag">Si tu jefe revisa tarde</p>
<p>Mientras no la revise, queda <b>pendiente</b> y aún no suma.</p>
<p>Cuando la valida, sale como <b>atención tardía</b>, pero <b>igual te cuenta</b> en el día que publicaste.</p></div>
</div>''' + FOOT, 'Las publicaciones son diarias y siguen el horario de cada vendedor: en su día de descanso no se piden.')

slides['publicaciones-impacto'] = sec('publicaciones-impacto', 'light', '''<p class="eyebrow">Nuevo · Cómo afecta tu categoría</p>
<h2>Sin publicaciones no llegas al 90%</h2>
<table class="cases pubt">
<tr><th>Un día con las otras 4 metas al 100%</th><th>Publicaciones válidas</th><th>Gestión del día</th></tr>
<tr><td>30 llamadas · 5 agend. · 5 Market Place · 2 KOMMO</td><td><b>2 de 2</b></td><td><span class="listo">100%</span></td></tr>
<tr><td>30 llamadas · 5 agend. · 5 Market Place · 2 KOMMO</td><td><b>1 de 2</b></td><td><b>90%</b></td></tr>
<tr><td>30 llamadas · 5 agend. · 5 Market Place · 2 KOMMO</td><td><b>0</b></td><td><span class="pend">80%</span></td></tr>
</table>
<div class="facts tight">
<p>Las publicaciones valen lo mismo que cualquier otra meta: <b>1 de las 5</b> del día.</p>
<p>Si no publicas en todo el mes, tu gestión no pasa de <b>80%</b>: <b>no hay categoría</b>, vendas lo que vendas.</p>
<p>Solo suman las <b>validadas</b>. Una captura no válida no cuenta.</p>
</div>''' + FOOT, 'Es la llave: aunque venda S/ 130,000 o 15 motos, sin la gestión de 90% no hay categoría ni bono de categoría.')

slides['regla'] = sec('regla', 'light', '''<p class="eyebrow">Cómo se define tu categoría</p>
<h2>Tu categoría la marca el requisito más bajo</h2>
<div class="cards four">
<div class="card step4"><p class="tag">Paso 1 · La llave</p><h3>Gestión 90% o más</h3><p>Si no llegas, no hay categoría ese mes, vendas lo que vendas.</p></div>
<div class="card step4"><p class="tag">Paso 2</p><h3>Nivel por resultado</h3><p>El nivel que alcanza tu monto neto o tus motos.</p></div>
<div class="card step4"><p class="tag">Paso 3</p><h3>Nivel por nota</h3><p>3.0 → Bronce / Arranque<br>3.5 → Plata / Aceleración<br>4.0 → Oro / Turbo<br>4.5 → Diamante / Nitro</p></div>
<div class="card step4 result"><p class="tag">Resultado</p><h3>El menor de los dos</h3><p>Vender más no sube la categoría si la nota no acompaña.</p></div>
</div>
<p class="note">No basta con el número de ventas o de motos: cuentan también tu gestión y la evaluación de tu jefe.</p>''' + FOOT,
 'Primero se revisa la gestión: es la llave de entrada. Luego se ve hasta qué nivel llega el resultado y hasta qué nivel llega la nota. La categoría es el menor de esos dos.')

slides['si-falta'] = sec('si-falta', 'light', '''<p class="eyebrow">Ejemplos · una categoría</p>
<h2>Por qué se llega o no a un nivel</h2>
<table class="cases ex">
<tr><th>Resultado del mes</th><th>Nota</th><th>Gestión</th><th>Categoría y por qué</th></tr>
<tr><td>S/ 75,000 → alcanza Plata</td><td>4.1</td><td>93%</td><td><b>Plata</b><br><span class="why">Su nota daría Oro, pero su monto no llega a S/ 100,000.</span></td></tr>
<tr><td>S/ 75,000 → alcanza Plata</td><td>3.2</td><td>92%</td><td><b>Bronce</b><br><span class="why">Plata pide nota 3.5; su 3.2 solo cubre la de Bronce (3.0).</span></td></tr>
<tr><td>15 motos → alcanza Nitro</td><td>4.2</td><td>95%</td><td><b>Turbo</b><br><span class="why">Nitro pide nota 4.5; su 4.2 cubre la de Turbo (4.0).</span></td></tr>
<tr><td>S/ 75,000 → alcanza Plata</td><td>3.8</td><td>85%</td><td><b>Sin categoría</b> y plan de mejora<br><span class="why">Todo nivel pide gestión de 90% o más.</span></td></tr>
</table>
<p class="note">Con nota menor a 3.0 tampoco hay categoría. Si falta evaluar una semana, queda <b>Pendiente</b>.</p>''' + FOOT,
 'El caso típico: vende 75 mil, que es monto de Plata, pero su nota es 3.2. Plata pide 3.5, así que su categoría del mes es Bronce.')

slides['ambas'] = sec('ambas', 'light', '''<p class="eyebrow">Ejemplos · ventas y motos · Chiclayo</p>
<h2>Puedes tener las dos, una o ninguna</h2>
<div class="exgrid">
<div class="excard"><p class="exdata">S/ 72,000 · 9 motos · nota 3.6 · gestión 94%</p><p class="exres"><b>Plata</b> en ventas + <b>Aceleración</b> en motos</p><p class="why">Las dos: su nota 3.6 cubre el 3.5 que piden Plata y Aceleración.</p></div>
<div class="excard"><p class="exdata">S/ 135,000 · 3 motos · nota 4.6 · gestión 91%</p><p class="exres"><b>Diamante</b> en ventas · motos sin categoría</p><p class="why">Solo ventas: en motos no llega a las 5 que pide Arranque.</p></div>
<div class="excard"><p class="exdata">S/ 40,000 · 12 motos · nota 3.8 · gestión 92%</p><p class="exres">Ventas sin categoría · <b>Aceleración</b> en motos</p><p class="why">Solo motos: no llega a S/ 49,999 de Bronce. Y no es Turbo: Turbo pide nota 4.0.</p></div>
<div class="excard"><p class="exdata">S/ 80,000 · 8 motos · nota 3.9 · gestión 86%</p><p class="exres">Sin categoría en ventas ni en motos</p><p class="why">Ninguna: con gestión bajo 90% no se abre ninguna categoría.</p></div>
</div>
<p class="note">La nota y la gestión son las mismas para las dos categorías; lo que cambia es el resultado: soles o motos.</p>''' + FOOT,
 'Cada vendedor tiene una sola nota y una sola gestión al mes, que se usan para ventas y para motos.')

slides['reglas'] = sec('reglas', 'light', '''<p class="eyebrow">Reglas</p>
<h2>Reglas del juego</h2>
<div class="rules">
<p><b>Monto neto:</b> sin notas de crédito ni incautaciones; las ventas sin derivación no suman.</p>
<p><b>Motos:</b> para el vendedor de la venta, al cierre del mes.</p>
<p><b>Mes cerrado:</b> no cambia después del cierre.</p>
<p><b>Reconocimiento:</b> apenas alcanzas un nivel. Insignia y diploma, al cierre.</p>
<p><b>Cortes:</b> motos, igual en las 3 tiendas; ventas, solo Chiclayo. Se revisan en abril.</p>
<p><b>Evaluación semanal:</b> la nota del mes es el promedio de las semanas.</p>
<p><b>Publicaciones MP:</b> 2 al día con captura; solo suman las validadas.</p>
<p><b>Revisión:</b> puedes pedir que gerencia revise tu caso.</p>
</div>''' + FOOT)

slides['vista'] = sec('vista', 'light', '''<p class="eyebrow">Seguimiento</p>
<h2>Lo verás en el sistema, todos los días</h2>
<div class="cards two">
<div class="card panel"><p class="tag">Vendedor · Mi Panel</p>
<p class="row">Tu categoría de hoy y cuánto falta para la siguiente</p>
<p class="row">Tu nota, tu gestión y el requisito que te frena</p>
<p class="row">Tus 2 publicaciones del día: subes la captura ahí mismo</p>
<p class="row">Tus insignias y diplomas ganados</p>
<p class="row">Un reconocimiento apenas alcanzas un nivel</p></div>
<div class="card panel"><p class="tag">Jefe de tienda · Categorías Realzza</p>
<p class="row">Ranking del mes por tienda</p>
<p class="row">Vendedores con evaluación pendiente</p>
<p class="row">Publicaciones por validar del día</p>
<p class="row">Quién está cerca del siguiente nivel</p></div>
</div>''' + FOOT, 'Las láminas que siguen muestran cómo se vería Mi Panel. Son modelos con datos de ejemplo: aún no está en el sistema.')

def mp_head(sede, cats):
    return f'''<div class="mph"><p class="mpa">A</p><div class="mpt"><p class="mpn">¡Hola, asesor!</p><p class="mps">Realzza {sede} · Enero 2027</p></div><p class="mpc">{cats}</p></div>'''

def escalera(items, hoy):
    return '<div class="esc">' + ''.join(
        f'<div class="pel{" ok" if i < hoy else " sig" if i == hoy else ""}"><p class="pn">{n}</p><p class="pc">{c}</p><p class="pb">{b}</p></div>' for i, (n, c, b) in enumerate(items)) + '</div>'

def cat_card(img, tag, nivel, dato, pct, falta, col):
    return f'''<div class="mpk">{img}<div class="mpx"><p class="tag">{tag}</p><h3>Vas en {nivel}</h3><p class="dat">{dato}</p>
<div class="bar"><div class="fill" style="width:{pct}%;background:{col}"></div></div><p class="fal">{falta}</p></div></div>'''

def req(ok, t, v, d):
    return f'<div class="rq {"ok" if ok else "no"}"><p class="rv">{v}</p><div class="rd"><p class="rt">{t}</p><p class="rs">{d}</p></div></div>'

MODELO = '<p class="foot">Modelo con datos de ejemplo · Ruge Realzza · Temporada 1: Verano Salvaje</p>'

slides['panel-chiclayo'] = sec('panel-chiclayo', 'light panelbg', '''<p class="eyebrow">Mi Panel · Realzza Chiclayo</p>
<h2>En Chiclayo ves tus dos categorías</h2>
<div class="mpw">''' + mp_head('Chiclayo', 'Ventas + Motos') + '<div class="mpr">'
 + cat_card(ri('leon-corona-plata-anim', 'mini', 'León con corona Plata', 144, 256), 'Ventas', 'Plata', 'S/ 84,500 de S/ 100,000', 84.5, 'Te faltan <b>S/ 15,500</b> para Oro', '#1A5FAD')
 + cat_card(ri('leon-moto-arranque-anim', 'minim', 'León en moto Arranque', 250, 167), 'Motos', 'Arranque', '6 de 8 motos', 75, 'Te faltan <b>2 motos</b> para Aceleración', '#1B9483')
 + '</div><div class="mpr">' + req(True, 'Gestión', '93%', 'Cumple el 90% que se pide') + req(True, 'Nota del mes', '3.7', 'Cubre Plata y Aceleración')
 + req(False, 'Nota para Oro', '4.0', 'También debes subir tu nota') + '</div></div>' + MODELO,
 'El panel no solo dice cuánto falta vender: avisa también si la nota o la gestión frenan el siguiente nivel.')

slides['panel-piura-lima'] = sec('panel-piura-lima', 'light panelbg', '''<p class="eyebrow">Mi Panel · Realzza Piura y Realzza Lima</p>
<h2>En Piura y Lima ves solo motos</h2>
<div class="mpw">''' + mp_head('Piura', 'Motos') + '<div class="mpr"><div class="mpk ancha">'
 + ri('leon-moto-aceleracion-anim', 'motog', 'León en moto Aceleración', 330, 220) + '''<div class="mpx"><p class="tag">Motos</p><h3>Vas en Aceleración · 9 motos</h3>
<p class="fal">Te faltan <b>2 motos</b> para Turbo</p>''' + escalera([('Arranque', '5 a 7', 'S/ 100'), ('Aceleración', '8 a 10', 'S/ 200'), ('Turbo', '11 a 14', 'S/ 300'), ('Nitro', '15 a más', 'S/ 500')], 2) + '</div></div></div>'
 + '<div class="mpr">' + req(True, 'Gestión', '94%', 'Cumple el 90% que se pide') + req(True, 'Nota del mes', '4.1', 'Cubre hasta Turbo')
 + req(False, 'Motos para Turbo', '+2', 'Es lo único que te falta') + '</div></div>' + MODELO,
 'La tarjeta de ventas no aparece en Piura ni en Lima, ni vacía ni bloqueada: su panel muestra únicamente motos.')

slides['panel-ganar'] = sec('panel-ganar', 'light', '''<p class="eyebrow">Mi Panel · ¿Cómo gano?</p>
<h2>Tu panel te dice qué te falta para subir</h2>
<table class="gana">
<tr><th>Requisito</th><th>Hoy</th><th>Para Oro</th><th>Lo que te falta</th></tr>
<tr><td>Monto neto</td><td>S/ 84,500</td><td>S/ 100,000</td><td><span class="pend">S/ 15,500 más este mes</span></td></tr>
<tr><td>Nota del mes</td><td>3.7</td><td>4.0</td><td><span class="pend">Subir tu promedio 0.3</span></td></tr>
<tr><td>Gestión</td><td>93%</td><td>90%</td><td><span class="listo">✓ Cumplido: mantén tus metas diarias</span></td></tr>
</table>
<div class="cards two ganab"><div class="card"><p class="tag">Apenas alcanzas un nivel</p><p>Sale tu reconocimiento en Mi Panel, en ese momento.</p></div>
<div class="card"><p class="tag">Al cierre del mes</p><p>Se confirman tu categoría, insignia, diploma y bono.</p></div></div>''' + MODELO,
 'El mismo cuadro sirve para motos: cambia el monto por las motos del mes.')

def insignia_panel(k, n):
    v = ('Ganada ' + str(n) + (' vez' if n == 1 else ' veces')) if n else 'Por ganar'
    return f'<div class="lgi{"" if n else " bloq"}">{badge_svg(k, 150, "Insignia " + NOMBRE[k])}<p class="lgn">{NOMBRE[k]}</p><p class="lgv">{v}</p></div>'

def fila_insignias(t, fila):
    return f'<div class="lgf"><p class="tag">{t}</p><div class="lgb">' + ''.join(insignia_panel(k, n) for k, n in fila) + '</div></div>'

slides['mis-insignias'] = sec('mis-insignias', 'light', '''<p class="eyebrow">Mi Panel · Mis logros</p>
<h2>Tus insignias y diplomas quedan guardados</h2>
<div class="logros"><div class="lg1">''' + fila_insignias('Ventas', [('bronce', 1), ('plata', 1), ('oro', 0), ('diamante', 0)])
 + fila_insignias('Motos', [('arranque', 1), ('aceleracion', 2), ('turbo', 0), ('nitro', 0)])
 + '''</div><div class="lg2"><p class="tag">Mis diplomas</p>
<div class="dipl"><p class="dm">Marzo 2027</p><p>Plata en ventas</p></div>
<div class="dipl"><p class="dm">Marzo 2027</p><p>Aceleración en motos</p></div>
<div class="dipl"><p class="dm">Febrero 2027</p><p>Bronce en ventas</p></div>
<p class="muted">Cada diploma se abre y se descarga.</p></div></div>
<p class="foot">Modelo con datos de ejemplo · En Piura y Lima solo aparece la fila de motos</p>''',
 'Las insignias que faltan se ven en gris, para que se sepa qué sigue. Se guarda el historial de todos los meses.')

def confeti():
    cs = ['#E8B445', '#1A5FAD', '#39D5FF', '#E85656', '#FFFFFF', '#3CC4B0']; o = []
    for i in range(70):
        x, y = (i * 397) % 1920, (i * 211) % 1000
        o.append(f'<rect x="{x}" y="{y}" width="{10 + i % 3 * 4}" height="22" rx="3" fill="{cs[i % 6]}" opacity=".75" transform="rotate({i * 47 % 180} {x} {y})"/>')
    return '<svg class="conf" data-alt="decorative" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">' + ''.join(o) + '</svg>'

slides['reconocimiento'] = sec('reconocimiento', 'dark recon', confeti() + '<div class="pop">' + ri('leon-corona-oro-anim', 'popl', 'León Realzza con corona de Oro', 349, 620)
 + '''<div class="popt"><p class="eyebrow">Ruge Realzza · Verano Salvaje</p><h2>¡Felicidades! Llegaste a Oro en ventas</h2>
<p class="pl">Ya vendiste S/ 104,200 en enero.</p>
<div class="popb">''' + badge_svg('oro', 150, 'Insignia Oro') + '''<div class="popbt"><p class="pl"><b>Insignia Oro y bono de S/ 300</b></p><p class="pl">Se confirman al cierre, con tu nota y tu gestión.</p></div></div>
<div class="btns"><p class="bt1">Ver qué me falta</p><p class="bt2">Continuar</p></div></div></div>
<p class="foot">Modelo con datos de ejemplo. Aparece apenas alcanzas un nivel, y de nuevo cada vez que subes a otro.</p>''',
 'No hay que esperar al cierre: sale apenas el vendedor llega al monto o a las motos de un nivel. Al cierre, con la nota y la gestión, se confirman la insignia, el diploma y el bono. En motos sale el león con su casco y su moto.')

slides['diploma'] = sec('diploma', 'light dip', '''<div class="marco"><div class="marco2">
<p class="eyebrow">Ruge Realzza · Temporada Verano Salvaje</p>
<h2>Diploma de categoría</h2>
<p class="dl">Se otorga a</p><p class="dnom">Nombre del vendedor</p>
<p class="dl">por alcanzar la categoría <b>Turbo en motos</b> en enero de 2027, Realzza Lima, con 12 motos, nota 4.3 y gestión de 96%.</p>
<div class="dfir"><div class="fir"><p>Jefatura de tienda</p></div>''' + badge_svg('turbo', 270, 'Insignia Turbo') + '''<div class="fir"><p>Gerencia</p></div></div>
</div></div>
<p class="foot">Modelo con datos de ejemplo. Queda en Mi Panel, en «Mis logros», y se puede descargar.</p>''',
 'Hay un diploma por cada categoría ganada: quien logra ventas y motos recibe dos.')

slides['mascotas'] = sec('mascotas', 'accent', f'''<p class="eyebrow">Identidad</p>
<h2 class="statement">Cada categoría tiene su león</h2>
<p class="lead">Bocetos para reconocer cada nivel en Mi Panel, en el ranking y en el reconocimiento del mes.</p>
<div class="cover-art row6">{''.join(lion_svg(k, 196, 'León ' + n) for k, n in [('bronce','Bronce'),('plata','Plata'),('oro','Oro'),('diamante','Diamante'),('arranque','Arranque'),('aceleracion','Aceleración'),('turbo','Turbo'),('nitro','Nitro')])}</div>''')

def lion_cards(items):
    return '<div class="lions">' + ''.join(
        f'<div class="lion">{lion_svg(k, 310, "León " + n)}<h3>{n}</h3><p class="cut">{c}</p><p>{d}</p></div>'
        for k, n, c, d in items) + '</div>'

slides['leones-ventas'] = sec('leones-ventas', 'light', '<p class="eyebrow">Bocetos · Ventas</p>\n<h2>Leones de ventas</h2>\n' + lion_cards([
    ('bronce', 'Bronce', 'Desde S/ 49,999', 'Melena de bronce y su primera medalla.'),
    ('plata', 'Plata', 'Desde S/ 70,000', 'Melena plateada, laurel y medalla.'),
    ('oro', 'Oro', 'Desde S/ 100,000', 'Melena dorada y corona.'),
    ('diamante', 'Diamante', 'S/ 130,000 a más', 'Corona con diamante y destellos.')]) + FOOT,
 'Son bocetos: la idea es que el león del nivel aparezca junto al nombre del vendedor.')

slides['leones-motos'] = sec('leones-motos', 'light', '<p class="eyebrow">Bocetos · Motos</p>\n<h2>Leones de motos</h2>\n' + lion_cards([
    ('arranque', 'Arranque', 'De 5 a 7 motos', 'Casco puesto y en su moto, listo para salir.'),
    ('aceleracion', 'Aceleración', 'De 8 a 10 motos', 'Gafas de piloto, bufanda al viento.'),
    ('turbo', 'Turbo', 'De 11 a 14 motos', 'Casco con rayo, llamas y a toda velocidad.'),
    ('nitro', 'Nitro', '15 motos a más', 'Casco violeta y fuego azul: el nivel más alto.')]) + FOOT,
 'Los leones de motos usan el león blanco de Realzza con accesorios de piloto.')

def badge_group(title, items):
    return (f'<div class="bgroup"><p class="tag">{title}</p><div class="brow">' + ''.join(
        f'<div class="badge">{badge_svg(k, 184, "Insignia " + n)}<h3>{n}</h3><p>{s}</p></div>' for k, n, s in items) + '</div></div>')

ESC = {'nitro': 'ee0a59cf01ac803df513aa0a8bc82ada', 'arranque': '25622b397e020d832219f11a1e46ca37', 'aceleracion': '23120c24d7799a7ab408fa1e8a8bee2a',
       'turbo': '20e8380e1437408732f7d1006bd8c034', 'combo-oro-turbo': 'ba7ce70ebd8ea4d7b0d32b5ed9f519d6'}
def escena(m, v=None):
    """Secuencia completa horneada en un WebP animado (10 s en bucle): se ve en el editor y al presentar."""
    k = f'combo-{v}-{m}' if v else m
    alt = (f'León Realzza con corona {NOMBRE[v]}: recibe su casco {NOMBRE[m]}, se lo pone y sale en su moto' if v
           else f'León Realzza con su casco {NOMBRE[m]}: se lo pone y sale en su moto')
    return f'<img class="scene" src="/_blob/{ESC[k]}" alt="{alt}" width="540" height="540">'

slides['cub-ventas'] = sec('cub-ventas', 'light', '<p class="eyebrow">León Realzza · Ventas</p>\n<h2>Categoría de ventas: luce su corona</h2>\n<div class="cubs">' + ''.join(
    f'<div class="cubc">{ri(f"leon-corona-{k}-anim", "gifv", f"León Realzza con corona {NOMBRE[k]}", 304, 540)}<h3>{NOMBRE[k]}</h3><p>{d}</p></div>'
    for k, d in [('bronce', 'Corona de bronce.'), ('plata', 'Laurel de plata.'), ('oro', 'Corona de oro con piedras.'), ('diamante', 'Corona con diamantes.')]) + '</div>' + FOOT,
 'Imágenes y animaciones generadas con Gemini a partir del león del login.')

slides['cub-motos'] = sec('cub-motos', 'light', '<p class="eyebrow">León Realzza · Motos</p>\n<h2>Categoría de motos: se pone el casco y arranca</h2>\n<div class="scenes s4">' + ''.join(
    f'<div class="scc">{escena(k)}<h3>{NOMBRE[k]}</h3></div>' for k in ('arranque', 'aceleracion', 'turbo', 'nitro')) + '</div>' + FOOT,
 'Los cuatro niveles hacen lo mismo: muestra su casco en la mano, lo lanza y cae puesto, salta a su moto y sale andando. Se repite cada 10 segundos.')

slides['cub-combo'] = sec('cub-combo', 'light', '<p class="eyebrow">Dos categorías, un solo león</p>\n<h2>Si tiene las dos, hace las dos cosas</h2>\n<div class="combo">'
    + escena('turbo', 'oro') + '''<div class="slots">
<div class="slot"><p class="tag">1 · Ventas</p><p>Primero luce su corona: bronce, plata, oro o diamantes.</p></div>
<div class="slot"><p class="tag">2 · Motos</p><p>Luego se pone su casco y arranca en su moto.</p></div>
<div class="slot"><p class="tag">Con una sola categoría</p><p>Solo la corona, o solo el casco y la moto.</p></div>
<p class="note">En el ejemplo: <b>Oro</b> en ventas y <b>Turbo</b> en motos. Sin categoría, aparece el león de siempre.</p>
</div></div>''' + FOOT,
 'La animación cuenta las dos categorías en orden, así un solo león muestra ambas.')

def matriz():
    rows = '<div class="mrow mtop"><p class="mh"></p>' + ''.join(f'<p class="mcol">{NOMBRE[m]}</p>' for m in ('arranque', 'aceleracion', 'turbo', 'nitro')) + '</div>'
    for v in ('bronce', 'plata', 'oro', 'diamante'):
        rows += f'<div class="mrow"><p class="mh">{NOMBRE[v]}</p>'
        for m in ('arranque', 'aceleracion', 'turbo', 'nitro'):
            rows += (f'<div class="mcell2">{ri(f"leon-corona-{v}-anim", "mc-c", f"Corona {NOMBRE[v]}", 87, 130)}'
                     f'<p class="arrow">→</p>{ri(f"leon-moto-{m}-anim", "mc-m", f"Moto {NOMBRE[m]}", 195, 130)}</div>')
        rows += '</div>'
    return '<div class="matriz">' + rows + '</div>'

slides['cub-matriz'] = sec('cub-matriz', 'light', '<p class="eyebrow">Las 16 combinaciones · Chiclayo</p>\n<h2>Corona de ventas, luego su moto</h2>\n' + matriz() + FOOT,
 'Cada combinación muestra primero la corona de su nivel de ventas y luego la moto de su nivel de motos.')

slides['insignias'] = sec('insignias', 'light', '<p class="eyebrow">Insignias</p>\n<h2>Una insignia por categoría</h2>\n<div class="badges">' +
    badge_group('Ventas: medallas', [('bronce', 'Bronce', '1 estrella'), ('plata', 'Plata', '2 estrellas'), ('oro', 'Oro', '3 estrellas'), ('diamante', 'Diamante', '4 estrellas')]) +
    badge_group('Motos: escudos', [('arranque', 'Arranque', '1 galón'), ('aceleracion', 'Aceleración', '2 galones'), ('turbo', 'Turbo', '3 galones'), ('nitro', 'Nitro', '4 galones')]) +
    '</div>\n<p class="note">Las estrellas y los galones dicen el nivel aunque no se vea el color.</p>' + FOOT,
 'La insignia se puede mostrar en Mi Panel, en el ranking y en un certificado mensual.')

def panel_bonos(tag, sede, cls, filas):
    return (f'<div class="pbono {cls}"><div class="pbh"><h3>{tag}</h3><p>{sede}</p></div>' + ''.join(
        f'<div class="pbr"><div class="pbi">{ri(img, ic, "León Realzza " + NOMBRE[k], w, h)}</div><div class="pbt"><h3>{NOMBRE[k]}</h3><p>{d}</p></div><p class="pbm">S/ {m}</p></div>'
        for k, img, ic, w, h, d, m in filas) + '</div>')

slides['bonos-categorias'] = sec('bonos-categorias', 'light', '<p class="eyebrow">Categorías y bonos</p>\n<h2>Dos categorías, cada una con su bono</h2>\n<div class="pbonos">'
    + panel_bonos('Ventas', 'Chiclayo', 'v', [(k, f'leon-corona-{k}-anim', 'pbc', 124, 124, d, m) for k, d, m in [
        ('bronce', 'Desde S/ 49,999', 100), ('plata', 'Desde S/ 70,000', 200), ('oro', 'Desde S/ 100,000', 300), ('diamante', 'S/ 130,000 a más', 500)]])
    + panel_bonos('Motos', 'Chiclayo, Piura y Lima', 'm', [(k, f'leon-moto-{k}-anim', 'pbk', 186, 124, d, m) for k, d, m in [
        ('arranque', '5 a 7 motos', 100), ('aceleracion', '8 a 10 motos', 200), ('turbo', '11 a 14 motos', 300), ('nitro', '15 motos a más', 500)]])
    + '</div>' + FOOT,
 'Cada categoría paga su propio bono y los dos se suman. Para cobrarlo también hace falta gestión de 90% o más y la nota mínima del nivel.')

slides['beneficios'] = sec('beneficios', 'light', '''<p class="eyebrow">Bonos</p>
<h2>A mayor nivel, mayor bono</h2>
<div class="bonos">''' + ''.join(f'''<div class="bono"><p class="bn">Nivel {i + 1}</p><p class="bm">S/ {m}</p><div class="tb">{badge_svg(v, 150, 'Insignia ' + NOMBRE[v])}{badge_svg(k, 150, 'Insignia ' + NOMBRE[k])}</div><p class="bl"><b>{NOMBRE[v]}</b> en ventas<br><b>{NOMBRE[k]}</b> en motos</p></div>''' for i, (m, v, k) in enumerate([(100, 'bronce', 'arranque'), (200, 'plata', 'aceleracion'), (300, 'oro', 'turbo'), (500, 'diamante', 'nitro')])) + '''</div>
<p class="note"><b>Si ganas las dos categorías, cobras los dos bonos.</b> Oro en ventas y Turbo en motos: S/ 300 + S/ 300 = S/ 600. Se suman a los bonos que ya tienes por ventas.</p>''' + FOOT,
 'Quien gana una sola categoría cobra solo ese bono. En Piura y Lima aplica el bono de motos. Además del bono hay insignia, diploma y reconocimiento en Mi Panel. Siguen en evaluación la prioridad de descanso, el vale de combustible y la prioridad de leads.')

slides['cronograma'] = sec('cronograma', 'light', '''<p class="eyebrow">Cronograma</p>
<h2>De aquí al primer cierre</h2>
<div class="timeline">
<div class="step"><p class="when">Antes del 31 dic</p><p>Presentación al equipo y últimos ajustes</p></div>
<div class="step"><p class="when">Diciembre</p><p>Marcha blanca: se calcula sin efecto, para probar</p></div>
<div class="step hl"><p class="when">2 de enero</p><p>Arranca Verano Salvaje (el 1 es feriado)</p></div>
<div class="step"><p class="when">Enero</p><p>Avance diario en Mi Panel y en el módulo de jefes</p></div>
<div class="step"><p class="when">Inicio de febrero</p><p>Primer cierre y primeras categorías</p></div>
</div>''' + FOOT)

slides['pendientes'] = sec('pendientes', 'dark', '''<p class="eyebrow">Resumen</p>
<h2>Lo que ya está definido</h2>
<div class="rules dark-rules">
<p><b>Programa:</b> Ruge Realzza. Primera temporada: Verano Salvaje, de enero a marzo.</p>
<p><b>Niveles:</b> Bronce, Plata, Oro y Diamante en ventas; Arranque, Aceleración, Turbo y Nitro en motos.</p>
<p><b>Tiendas:</b> Chiclayo con ventas y motos; Piura y Lima solo con motos.</p>
<p><b>Requisitos:</b> gestión de 90% o más y nota mínima de 3.0, 3.5, 4.0 o 4.5 según el nivel.</p>
<p><b>Gestión:</b> 5 metas diarias, incluidas 2 publicaciones en Market Place validadas.</p>
<p><b>Bonos:</b> S/ 100, 200, 300 y 500. Ventas y motos se suman, además de los bonos actuales.</p>
<p><b>Inicio:</b> 2 de enero de 2027. Primer cierre a inicios de febrero.</p>
</div>''', 'Siguen en evaluación otros beneficios: prioridad de descanso, vale de combustible y prioridad de leads.')

slides['jefes-bono'] = sec('jefes-bono', 'light', '''<p class="eyebrow">Para jefes de tienda</p>
<h2>Tu bono por las motos de aliados de tu tienda</h2>
<div class="jtiers">
<div class="jt"><p class="q">Desde 10 motos</p><p class="m">S/ 20</p><p class="u">por moto</p></div>
<div class="jt"><p class="q">Desde 15 motos</p><p class="m">S/ 35</p><p class="u">por moto</p></div>
<div class="jt t3"><p class="q">Desde 20 motos</p><p class="m">S/ 50</p><p class="u">por moto</p></div>
</div>
<div class="aliados"><p class="tag">Cuentan</p><span class="al">Global Go</span><span class="al">Efectiva</span><span class="al">Alfin</span>
<p class="tag" style="margin-left:40px">No cuentan</p><span class="al no">Créditos propios</span></div>
<p class="note">Se cuentan las motos de aliados vendidas por toda la tienda en el mes; el tramo alcanzado paga <b>todas</b> las motos.</p>''' + FOOT,
 'Con menos de 10 motos de aliados en el mes no hay bono. Las motos se cuentan al cierre del mes, como para los vendedores.')

slides['jefes-ejemplos'] = sec('jefes-ejemplos', 'light', '''<p class="eyebrow">Para jefes de tienda · Ejemplos</p>
<h2>¿Cuánto gana el jefe de tienda?</h2>
<table class="cases jx">
<tr><th>Motos de aliados de la tienda en el mes</th><th>Tramo</th><th>Bono del jefe</th></tr>
<tr><td>8 motos</td><td>No llega a 10</td><td><b>S/ 0</b></td></tr>
<tr><td>12 motos</td><td>S/ 20 por moto</td><td><b>S/ 240</b></td></tr>
<tr><td>17 motos</td><td>S/ 35 por moto</td><td><b>S/ 595</b></td></tr>
<tr><td>22 motos</td><td>S/ 50 por moto</td><td><b>S/ 1,100</b></td></tr>
</table>
<p class="note">Una tienda con 20 motos de aliados y 6 de crédito propio cuenta 20: <b>S/ 1,000</b>.</p>''' + FOOT)

slides['cierre'] = sec('cierre', 'dark cover ruge', f'''<div class="cover-txt">
<p class="eyebrow">Ruge Realzza · Verano Salvaje</p>
<h1 class="largo">Este verano, que se escuche tu rugido</h1>
<p class="lead">¿Preguntas?</p>
</div>
<div class="portada">{ri('leon-moto-nitro-anim', 'pm', 'León Realzza en su moto Nitro', 800, 450)}</div>''')

order = ['cover', 'foco12', 'foco-estados', 'foco-abre', 'objetivo', 'temporadas', 'dos', 'tiendas', 'condiciones', 'niveles-ventas', 'niveles-motos', 'nota', 'gestion', 'publicaciones', 'publicaciones-impacto', 'regla', 'si-falta', 'ambas', 'reglas',
         'bonos-categorias', 'beneficios', 'vista', 'panel-chiclayo', 'panel-piura-lima', 'panel-ganar', 'reconocimiento', 'mis-insignias', 'diploma', 'mascotas', 'leones-ventas', 'leones-motos', 'cub-ventas', 'cub-motos', 'cub-combo', 'cub-matriz', 'insignias', 'cronograma', 'pendientes', 'jefes-bono', 'jefes-ejemplos', 'cierre']

for k, v in slides.items():
    with open(os.path.join(S, k + '.html'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(v)
    print(k, len(v.encode('utf-8')))

deck = {"v": 5, "createdOnFiles": {"v": 1, "at": "2026-12-17T16:30:15Z"}, "lists": "css",
        "format": {"v": 1, "shared": ["project/deck.css"]},
        "title": "Ruge Realzza · Temporada 1: Verano Salvaje", "order": order, "cover": "cover",
        "sections": {"s1": {"description": "Foco 12, la base, y por qué las categorías", "start": "cover"},
                     "s2": {"description": "Cómo se gana: condiciones, niveles, nota y gestión", "start": "condiciones"},
                     "s3": {"description": "Cómo se define la categoría, reglas y bonos", "start": "regla"},
                     "s6": {"description": "Mi Panel: avance, reconocimiento, insignias y diploma", "start": "vista"},
                     "s4": {"description": "Identidad: leones e insignias", "start": "mascotas"},
                     "s5": {"description": "Cronograma y resumen", "start": "cronograma"},
                     "s7": {"description": "Para jefes de tienda: bono por motos de aliados", "start": "jefes-bono"}},
        "faces": {"figtree": {"family": "Figtree", "href": "https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&display=swap"}},
        "designSystems": []}
with open(os.path.join(P, 'deck.json'), 'w', encoding='utf-8', newline='\n') as fh:
    json.dump(deck, fh, ensure_ascii=False, indent=1)

# SVG sueltos para el equipo de diseño
out = os.path.join(ROOT, 'svg')
os.makedirs(out, exist_ok=True)
for k in BADGE:
    open(os.path.join(out, f'leon-{k}.svg'), 'w', encoding='utf-8').write(lion_svg(k, 600, 'León ' + k))
    open(os.path.join(out, f'insignia-{k}.svg'), 'w', encoding='utf-8').write(badge_svg(k, 600, 'Insignia ' + k))
