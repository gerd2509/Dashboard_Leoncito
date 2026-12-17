// Mapa de consultas del proyecto: rutas del backend (api-unificada) + qué pantalla las llama,
// si filtran por fecha, si tienen caché y (si existe docs/mapa-tiempos.tsv) cuánto pesan/tardan.
// Uso:  node scripts/mapa-consultas.js   → regenera docs/MAPA-CONSULTAS.md
const fs = require('fs'), path = require('path');
const API = process.env.API_DIR || path.resolve(__dirname, '../../../api-servicios/api-unificada/services');
const FE = path.resolve(__dirname, '../src/app');
const pref = { 'sheets.js': '/sheets', 'ventas.js': '/ventas', 'gestion.js': '/gestion', 'aula.js': '/aula' };
const rutas = [];
for (const f of Object.keys(pref)) {
  const s = fs.readFileSync(path.join(API, f), 'utf8');
  const re = /\b(?:app|router)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g; let m; const hits = [];
  while ((m = re.exec(s))) hits.push({ i: m.index, metodo: m[1].toUpperCase(), ruta: m[3] });
  hits.forEach((h, k) => {
    const body = s.slice(h.i, k + 1 < hits.length ? hits[k + 1].i : s.length).slice(0, 20000);
    const q = [...new Set([...body.matchAll(/req\.query\.(\w+)/g)].map(x => x[1]))];
    rutas.push({ ...h, full: pref[f] + h.ruta, archivo: f, linea: s.slice(0, h.i).split('\n').length, query: q,
      fecha: q.some(x => /desde|hasta|anio|mes|fecha|dia|periodo|year|month/i.test(x)),
      cache: /cached\(|_cache|Cache\b|cache\.get|memo/i.test(body), sheet: /spreadsheets|getSheet|leerHoja|sheets\.values|GoogleSpreadsheet|leerSheet/i.test(body),
      limit: /\bLIMIT\b/i.test(body), sqlCount: (body.match(/pgPool\.query|client\.query|\.query\(/g) || []).length });
  });
}
// Frontend: servicios → método → endpoint
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const tsFiles = walk(FE).filter(f => f.endsWith('.ts') && !f.endsWith('.spec.ts'));
const llamadas = []; // {archivo, metodoTs, http, url}
for (const f of tsFiles) {
  const s = fs.readFileSync(f, 'utf8');
  const re = /http\.(get|post|put|patch|delete)\s*<?[^(]*?\(\s*`([^`]+)`/g; let m;
  while ((m = re.exec(s))) {
    const antes = s.slice(0, m.index);
    const mm = [...antes.matchAll(/\n\s{2}(?:async\s+)?(?:private\s+|public\s+)?(\w+)\s*\([^)]*\)[^{\n]*\{/g)].pop();
    let url = m[2].replace(/\$\{environment\.(\w+)\}/, (_, b) => ({ apiBase: '/sheets', ventasBase: '/ventas', gestionBase: '/gestion', aulaBase: '/aula' }[b] || '?' + b));
    url = url.replace(/\$\{this\.(\w+)\}/, (_, v) => {
      const d = s.match(new RegExp('\\b' + v + "\\s*(?::\\s*string)?\\s*=\\s*([^;\\n]+);"));
      if (!d) return '{' + v + '}';
      const e = d[1]; const b = (e.match(/environment\.(\w+)/) || [])[1];
      const base = ({ apiBase: '/sheets', ventasBase: '/ventas', gestionBase: '/gestion', aulaBase: '/aula' })[b] || '?';
      const suf = (e.match(/\}([^`]*)`/) || e.match(/\+\s*'([^']*)'/) || [])[1] || '';
      return base + suf; });
    llamadas.push({ archivo: path.relative(FE, f).replace(/\\/g, '/'), metodoTs: mm ? mm[1] : '?', http: m[1].toUpperCase(), url: url.split('?')[0] });
  }
}
// Componentes que usan cada método de servicio
const comps = tsFiles.filter(f => /component\.ts$/.test(f)).map(f => ({ f: path.relative(FE, f).replace(/\\/g, '/'), s: fs.readFileSync(f, 'utf8') }));
for (const l of llamadas) {
  l.usadoPor = l.archivo.includes('component') ? [l.archivo.split('/').slice(-2, -1)[0]] :
    comps.filter(c => new RegExp('\\.' + l.metodoTs + '\\(').test(c.s)).map(c => c.f.split('/').slice(-2, -1)[0]);
}
const norm = u => u.replace(/\$\{[^}]+\}/g, ':p').replace(/\/+$/, '');
for (const r of rutas) {
  const rn = r.full.replace(/:\w+/g, ':p');
  const ll = llamadas.filter(l => l.http === r.metodo && norm(l.url) === rn);
  r.pantallas = [...new Set(ll.flatMap(l => l.usadoPor))];
  r.metodosTs = [...new Set(ll.map(l => l.metodoTs))];
}
// Tiempos medidos (opcional): status, ms frío, ms caliente, KB, filas, url
const tiempos = new Map();
const tsv = path.resolve(__dirname, '../docs/mapa-tiempos.tsv');
if (fs.existsSync(tsv)) for (const l of fs.readFileSync(tsv, 'utf8').split(/\r?\n/)) {
  const [st, ms, ms2, kb, n, url] = l.split('\t'); if (!url) continue;
  const k = url.split('?')[0]; const prev = tiempos.get(k);
  if (!prev || +ms > +prev.ms) tiempos.set(k, { st, ms, ms2, kb, n, url });
}
const md = [];
md.push('# Mapa de consultas (generado)', '',
  '> Generado por `scripts/mapa-consultas.js` el ' + new Date().toISOString().slice(0, 10) + '. No editar a mano: regenerar.',
  '> Frío = 1ª llamada (sin caché); Caliente = 2ª llamada inmediata. Medido en local contra la BD real, solo lectura.', '');
const servicio = { 'sheets.js': '/sheets (usuarios, CAP, gestión Call/Realzza, horarios, hojas Google)', 'ventas.js': '/ventas (ventas, margen, atribución, leads Kommo, reportes)', 'gestion.js': '/gestion (gestión sedes, KOMMO, supervisor, cierre diario, cronograma, logística, evaluación)', 'aula.js': '/aula (Aula Virtual)' };
for (const f of Object.keys(servicio)) {
  md.push('## ' + servicio[f], '', '| Método | Ruta | Pantallas que la usan | Fecha | Caché | Frío | Caliente | Tamaño | Filas |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of rutas.filter(x => x.archivo === f)) {
    const t = tiempos.get(r.full);
    const fmt = ms => ms ? (ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms') : '';
    const alerta = t && (+t.ms > 5000 || +t.kb > 3000) ? ' ⚠️' : '';
    md.push(`| ${r.metodo} | \`${r.full}\`${alerta} | ${r.pantallas.join(', ') || '—'} | ${r.metodo === 'GET' ? (r.fecha ? '✔' : '✘') : ''} | ${r.metodo === 'GET' ? (r.cache ? '✔' : '') : ''} | ${t ? fmt(+t.ms) : ''} | ${t ? fmt(+t.ms2) : ''} | ${t ? t.kb : ''} | ${t && t.n !== 'undefined' ? t.n : ''} |`);
  }
  md.push('');
}
md.push('## Llamadas del frontend con ruta dinámica (no se pudieron cruzar automáticamente)', '');
for (const l of llamadas.filter(l => !rutas.some(r => r.metodo === l.http && r.full.replace(/:\w+/g, ':p') === norm(l.url))))
  md.push(`- ${l.http} \`${l.url}\` ← ${l.archivo} · ${l.metodoTs}()`);
const out = path.resolve(__dirname, '../docs/MAPA-CONSULTAS.md');
fs.writeFileSync(out, md.join('\n') + '\n');
console.log('OK →', out, '·', rutas.length, 'rutas ·', llamadas.length, 'llamadas del frontend');
