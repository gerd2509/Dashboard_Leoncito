// Quita el fondo verde. Las zonas verdes encerradas y oscuras (iris de los ojos, gemas) se conservan.
function clave(p, w, h) {
  const n = w * h, m = new Uint8Array(n), q = new Int32Array(n), T1 = 28, T2 = 70, min = Math.max(8, n / 23000);
  for (let i = 0, j = 0; i < n; i++, j += 4) m[i] = p[j + 1] - Math.max(p[j], p[j + 2]) > T1 ? 1 : 0;
  for (let s = 0; s < n; s++) {
    if (m[s] !== 1) continue;
    let a = 0, b = 0, borde = false; q[b++] = s; m[s] = 2;
    while (a < b) {
      const i = q[a++], x = i % w, y = (i / w) | 0;
      if (!x || !y || x === w - 1 || y === h - 1) borde = true;
      if (x && m[i - 1] === 1) { m[i - 1] = 2; q[b++] = i - 1; }
      if (x < w - 1 && m[i + 1] === 1) { m[i + 1] = 2; q[b++] = i + 1; }
      if (y && m[i - w] === 1) { m[i - w] = 2; q[b++] = i - w; }
      if (y < h - 1 && m[i + w] === 1) { m[i + w] = 2; q[b++] = i + w; }
    }
    if (borde || b < min || s > n * .42) continue; // solo en la zona de la cabeza
    const g = []; for (let t = 0; t < b; t++) g.push(p[q[t] * 4 + 1]);
    g.sort((u, v) => u - v);
    if (g[b >> 1] < 165) for (let t = 0; t < b; t++) m[q[t]] = 3;
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (m[i] === 3) continue;
    const M = Math.max(p[j], p[j + 2]), g = p[j + 1], k = g - M;
    if (k > 0) p[j + 1] = M + k * .15;
    p[j + 3] = Math.round((k > T2 ? 0 : k > T1 ? 1 - (k - T1) / (T2 - T1) : 1) * p[j + 3]);
  }
}
