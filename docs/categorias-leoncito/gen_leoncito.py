# -*- coding: utf-8 -*-
"""Presentación «Categorías por motos · Leoncito» (solo motos; la gestión queda en stand-by).
Reutiliza los dibujos (insignias) de ../categorias-realzza/presentacion/gen_deck.py y su deck.css.
Uso: python gen_leoncito.py <raíz>  → escribe <raíz>/project/{deck.json,deck.css,slides/*.html}"""
import json, os, sys, math
AQUI = os.path.dirname(os.path.abspath(__file__))
RZ = os.path.join(AQUI, '..', 'categorias-realzza', 'presentacion')
ROOT = sys.argv[1]
P = os.path.join(ROOT, 'project'); S = os.path.join(P, 'slides')
os.makedirs(S, exist_ok=True)

# Solo los dibujos (todo lo que está antes de las láminas de Realzza).
src = open(os.path.join(RZ, 'gen_deck.py'), encoding='utf-8').read()
g = {'math': math, 'sys': sys, 'os': os, 'json': json}
exec(src[:src.index('# ---------------- DECK ----------------')].replace('ROOT = sys.argv[1]', 'ROOT = "."'), g)
badge_svg, NOMBRE = g['badge_svg'], g['NOMBRE']

FOOT = '<p class="foot">Leoncito · Categorías por motos · Propuesta</p>'
MODELO = '<p class="foot">Modelo con datos de ejemplo · Leoncito · Categorías por motos</p>'
NIV = [('arranque', '#1B9483', 'De 5 a 7', 100), ('aceleracion', '#E07A12', 'De 8 a 10', 200),
       ('turbo', '#C42D2D', 'De 11 a 14', 300), ('nitro', '#6A22DB', '15 a más', 500)]

def sec(id_, cls, body, notes=''):
    a = f'<aside>{notes}</aside>' if notes else ''
    return f'<section id="{id_}" class="{cls}">\n{body}\n{a}</section>\n'

slides = {}
slides['cover'] = sec('cover', 'dark cover leo', f'''<div class="cover-txt">
<p class="eyebrow">Leoncito · Vendedores de sede</p>
<h1>Categorías por motos</h1>
<p class="lead">Cada moto te acerca al siguiente nivel</p>
<p class="sub">Arranque · Aceleración · Turbo · Nitro</p>
<p class="meta">Inicia el 2 de enero de 2027</p>
</div>
<div class="cover-art leo-badges">{badge_svg('nitro', 380, 'Insignia Nitro')}</div>''',
 'Propuesta para las sedes Leoncito. Inicia el sábado 2 de enero de 2027, igual que Realzza (el 1 es feriado). Solo la categoría por motos; la parte de gestión queda en espera.')

slides['objetivo'] = sec('objetivo', 'light', '''<p class="eyebrow">Por qué</p>
<h2>Reconocer a quien vende motos</h2>
<div class="cards three">
<div class="card"><p class="num">1</p><h3>Una meta clara</h3><p>Cada mes sabes cuántas motos te faltan para el siguiente nivel.</p></div>
<div class="card"><p class="num">2</p><h3>Reconocimiento</h3><p>Insignia, diploma y bono según el nivel que alcanzas.</p></div>
<div class="card"><p class="num">3</p><h3>Mes a mes</h3><p>La categoría se gana cada mes: siempre hay una nueva oportunidad.</p></div>
</div>''' + FOOT)

tr = ''.join(f'<tr><td><span class="dot" style="background:{c}"></span>{NOMBRE[k]}</td><td><b>{r}</b></td><td><b>S/ {b}</b></td></tr>' for k, c, r, b in NIV)
slides['niveles'] = sec('niveles', 'light', f'''<p class="eyebrow">Categoría Motos · Sedes Leoncito</p>
<h2>Cuatro niveles por motos vendidas en el mes</h2>
<div class="split">
<table class="lvl leo"><tr><th>Nivel</th><th>Motos del mes</th><th>Bono</th></tr>{tr}</table>
<div class="side">
<p>Una sola categoría: <b>motos</b>. No hay categoría por monto de ventas.</p>
<p>Se gana con el número de motos del mes.</p>
<p class="muted">Cortes y bonos propuestos, los mismos de Realzza: por confirmar para Leoncito.</p>
</div>
</div>''' + FOOT, 'Por ahora la categoría depende solo de las motos. Si más adelante se suma la gestión, se agregaría como llave, igual que en Realzza.')

slides['insignias'] = sec('insignias', 'light', '<p class="eyebrow">Insignias</p>\n<h2>Una insignia por nivel</h2>\n<div class="lbadges">' + ''.join(
    f'<div class="lbad">{badge_svg(k, 300, "Insignia " + NOMBRE[k])}<h3>{NOMBRE[k]}</h3><p>{r} motos</p></div>' for k, c, r, b in NIV) + '</div>' + FOOT,
 'Las insignias quedan guardadas mes a mes en Mi Panel; las que faltan se ven en gris.')

slides['conteo'] = sec('conteo', 'light', '''<p class="eyebrow">Cómo se cuentan</p>
<h2>Qué motos suman a tu categoría</h2>
<div class="rules">
<p><b>Toda moto vendida</b> del mes, de cualquier entidad (Leoncito, Global Go y aliados).</p>
<p><b>Vendedor de la venta:</b> la moto cuenta para quien figura como vendedor.</p>
<p><b>Al cierre del mes:</b> se toma lo vendido del 1 al último día.</p>
<p><b>Anulada en el mismo mes:</b> no cuenta.</p>
<p><b>Anulada en otro mes:</b> no cambia un mes ya cerrado.</p>
<p><b>Refacturación:</b> no se cuenta otra vez.</p>
</div>''' + FOOT, 'Es la misma forma de contar motos que ya usa el sistema para los incentivos de motos.')

def ej(m, nivel, why):
    return f'<div class="excard"><p class="exdata">{m} motos en el mes</p><p class="exres">{nivel}</p><p class="why">{why}</p></div>'
slides['ejemplos'] = sec('ejemplos', 'light', '<p class="eyebrow">Ejemplos</p>\n<h2>¿En qué nivel quedo?</h2>\n<div class="exgrid">'
    + ej(6, '<b>Arranque</b> · bono S/ 100', 'Pasa las 5 motos de Arranque; le faltan 2 para Aceleración.')
    + ej(9, '<b>Aceleración</b> · bono S/ 200', 'Está entre 8 y 10 motos.')
    + ej(14, '<b>Turbo</b> · bono S/ 300', 'Con 1 moto más habría llegado a Nitro.')
    + ej(4, 'Sin categoría', 'Le falta 1 moto para llegar a Arranque.')
    + '</div><p class="note">Con 15 motos o más, <b>Nitro</b>: el nivel más alto, bono de S/ 500.</p>' + FOOT)

def esc(hoy):
    return '<div class="esc">' + ''.join(
        f'<div class="pel{" ok" if i < hoy else " sig" if i == hoy else ""}"><p class="pn">{NOMBRE[k]}</p><p class="pc">{r}</p><p class="pb">S/ {b}</p></div>'
        for i, (k, c, r, b) in enumerate(NIV)) + '</div>'
slides['panel'] = sec('panel', 'light panelbg', '''<p class="eyebrow">Mi Panel · Vendedor de sede</p>
<h2>Tu avance, todos los días</h2>
<div class="mpw"><div class="mph"><p class="mpa">A</p><div class="mpt"><p class="mpn">¡Hola, asesor!</p><p class="mps">Sede Leoncito · Mes en curso</p></div><p class="mpc">Motos</p></div>
<div class="mpr"><div class="mpk ancha">''' + badge_svg('aceleracion', 220, 'Insignia Aceleración') + '''<div class="mpx"><p class="tag">Motos</p><h3>Vas en Aceleración · 9 motos</h3>
<p class="fal">Te faltan <b>2 motos</b> para Turbo</p>''' + esc(2) + '''</div></div></div></div>''' + MODELO,
 'Modelo con datos de ejemplo: aún no está en el sistema.')

slides['standby'] = sec('standby', 'light', '''<p class="eyebrow">En espera</p>
<h2>Lo que aún no se define para Leoncito</h2>
<div class="cards two">
<div class="card sb"><p class="tag">Gestión</p><h3>¿Se medirá la gestión diaria?</h3><p>En Realzza la gestión de 90% es la llave para tener categoría. En Leoncito queda <b>en stand-by</b>.</p></div>
<div class="card sb"><p class="tag">Evaluación</p><h3>¿Habrá nota del jefe?</h3><p>En Realzza el jefe de tienda evalúa cada semana. En Leoncito también queda <b>en stand-by</b>.</p></div>
</div>
<p class="note">Mientras tanto, la categoría depende <b>solo de las motos vendidas</b>.</p>''' + FOOT,
 'Si se decide sumar gestión o nota, la categoría pasaría a ser el menor entre el nivel por motos y el nivel por esos requisitos, como en Realzza.')

slides['siguientes'] = sec('siguientes', 'dark', '''<p class="eyebrow">Para definir</p>
<h2>Próximos pasos</h2>
<div class="rules dark-rules">
<p><b>Cortes y bonos:</b> confirmar si se usan los de Realzza (5, 8, 11 y 15 motos; S/ 100 a 500).</p>
<p><b>Inicio:</b> 2 de enero de 2027, igual que Realzza. Primer cierre a inicios de febrero.</p>
<p><b>Gestión y evaluación:</b> decidir si se suman más adelante.</p>
<p><b>Sedes:</b> confirmar que aplica a todas las sedes Leoncito.</p>
</div>''')

slides['jefes-bono'] = sec('jefes-bono', 'light', '''<p class="eyebrow">Para jefes de tienda</p>
<h2>Tu bono por las motos de aliados de tu sede</h2>
<div class="jtiers">
<div class="jt"><p class="q">Desde 10 motos</p><p class="m">S/ 20</p><p class="u">por moto</p></div>
<div class="jt"><p class="q">Desde 15 motos</p><p class="m">S/ 35</p><p class="u">por moto</p></div>
<div class="jt t3"><p class="q">Desde 20 motos</p><p class="m">S/ 50</p><p class="u">por moto</p></div>
</div>
<div class="aliados"><p class="tag">Cuentan</p><span class="al">Global Go</span><span class="al">Efectiva</span><span class="al">Alfin</span>
<p class="tag" style="margin-left:40px">No cuentan</p><span class="al no">Créditos propios</span></div>
<p class="note">Se cuentan las motos de aliados vendidas por toda la sede en el mes; el tramo alcanzado paga <b>todas</b> las motos.</p>''' + FOOT,
 'Con menos de 10 motos de aliados en el mes no hay bono. Las motos se cuentan al cierre del mes, como para los vendedores.')

slides['jefes-ejemplos'] = sec('jefes-ejemplos', 'light', '''<p class="eyebrow">Para jefes de tienda · Ejemplos</p>
<h2>¿Cuánto gana el jefe de tienda?</h2>
<table class="cases jx">
<tr><th>Motos de aliados de la sede en el mes</th><th>Tramo</th><th>Bono del jefe</th></tr>
<tr><td>8 motos</td><td>No llega a 10</td><td><b>S/ 0</b></td></tr>
<tr><td>12 motos</td><td>S/ 20 por moto</td><td><b>S/ 240</b></td></tr>
<tr><td>17 motos</td><td>S/ 35 por moto</td><td><b>S/ 595</b></td></tr>
<tr><td>22 motos</td><td>S/ 50 por moto</td><td><b>S/ 1,100</b></td></tr>
</table>
<p class="note">Una sede con 20 motos de aliados y 6 de crédito propio cuenta 20: <b>S/ 1,000</b>.</p>''' + FOOT)

slides['cierre'] = sec('cierre', 'dark cover leo', f'''<div class="cover-txt">
<p class="eyebrow">Leoncito · Categorías por motos</p>
<h1 class="largo">Cada moto cuenta</h1>
<p class="lead">¿Preguntas?</p>
</div>
<div class="cover-art leo-badges">{badge_svg('turbo', 340, 'Insignia Turbo')}</div>''')

order = ['cover', 'objetivo', 'niveles', 'insignias', 'conteo', 'ejemplos', 'panel', 'standby', 'siguientes', 'jefes-bono', 'jefes-ejemplos', 'cierre']
for k, v in slides.items():
    with open(os.path.join(S, k + '.html'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(v)

css = open(os.path.join(RZ, 'deck.css'), encoding='utf-8').read() + '''
/* ---- Leoncito: naranja de la marca ---- */
:root { --leo: #F07420; }
.eyebrow { color: var(--leo); }
.dark .eyebrow, .cover .meta { color: var(--leo); }
.num { color: var(--leo); }
.leo-badges { width: auto; }
table.lvl.leo { width: 980px; }
.lbadges { display: flex; gap: 40px; justify-content: space-between; }
.lbad { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 12px; background: #FFFFFF; border: 2px solid var(--line); border-radius: 24px; padding: 36px 20px; }
.lbad p { font-size: 30px; }
.card.sb { border-top: 10px solid var(--leo); }
'''
with open(os.path.join(P, 'deck.css'), 'w', encoding='utf-8', newline='\n') as fh:
    fh.write(css)
deck = {"v": 5, "createdOnFiles": {"v": 1, "at": "2026-12-31T21:37:51Z"}, "lists": "css", "format": {"v": 1, "shared": ["project/deck.css"]},
        "title": "Leoncito · Categorías por motos", "order": order, "cover": "cover",
        "sections": {"s1": {"description": "Qué es y niveles", "start": "cover"},
                     "s2": {"description": "Cómo se cuenta, ejemplos y Mi Panel", "start": "conteo"},
                     "s3": {"description": "En espera y próximos pasos", "start": "standby"},
                     "s4": {"description": "Para jefes de tienda: bono por motos de aliados", "start": "jefes-bono"}},
        "faces": {"figtree": {"family": "Figtree", "href": "https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&display=swap"}},
        "designSystems": []}
with open(os.path.join(P, 'deck.json'), 'w', encoding='utf-8', newline='\n') as fh:
    json.dump(deck, fh, ensure_ascii=False, indent=1)
print('ok', len(order), 'láminas')
