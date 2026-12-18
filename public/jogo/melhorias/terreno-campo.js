// =====================================================================================
// TERRENO INFINITO — CAMPO DE ALTURAS E BIOMAS (puro: sem THREE e sem G)
// Usado pelo jogo (melhorias/terreno.js) e pelo Worker (melhorias/terreno-trabalho.js), então os dois
// calculam EXATAMENTE o mesmo relevo. Determinístico pela semente do servidor (/api/mp/seed): no online
// todo mundo vê as mesmas montanhas, rios e estradas.
//
// O world.js já desenha o terreno em volta da cidade numa malha de 3400 x 3400 m (|x|,|z| <= 1700).
// Este campo continua o relevo DAQUI PARA FORA: na borda (1700 m) a altura é igual à fórmula do world.js
// (terrainH0) e, em 650 m, vai virando o mundo procedural (serras nevadas, campos, matas, cerrado, dunas,
// rios, lagos, praias e o mar aberto ao sul).
// =====================================================================================
export const BORDA = 1700;          // metade da malha do world.js
export const RAIZ = 3400;           // tamanho do bloco-raiz da árvore de detalhe (o bloco 0,0 é o do world.js)
export const SEGS = 25;             // quadrados por lado em cada pedaço (qualquer nível)
export const NIVEIS = 5;            // 3400, 1700, 850, 425, 212,5 m
export const PASSO = RAIZ / (SEGS << (NIVEIS - 1)); // 8,5 m: passo do nível mais detalhado = grade da física
export const TIPOS = ['arvore', 'pinheiro', 'cerrado', 'palmeira', 'cacto', 'arbusto', 'pedra'];
export const LARG_ESTRADA = 4.6;    // meia largura da estrada de terra (m)

function mulberry32(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sstep = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const angDif = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export function hash3(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }

export function criarCampo(seed, HALF) {
  seed = (seed >>> 0) || 1337;
  // ---------------------------------------------------------------- ruído simplex 2D com semente
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512), pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
  const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  function sn(xin, yin) {
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s), t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t), i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2, ii = i & 255, jj = j & 255;
    let n = 0, q;
    q = 0.5 - x0 * x0 - y0 * y0; if (q > 0) { const g = pm[ii + perm[jj]]; q *= q; n += q * q * (GX[g] * x0 + GY[g] * y0); }
    q = 0.5 - x1 * x1 - y1 * y1; if (q > 0) { const g = pm[ii + i1 + perm[jj + j1]]; q *= q; n += q * q * (GX[g] * x1 + GY[g] * y1); }
    q = 0.5 - x2 * x2 - y2 * y2; if (q > 0) { const g = pm[ii + 1 + perm[jj + 1]]; q *= q; n += q * q * (GX[g] * x2 + GY[g] * y2); }
    return 70 * n;
  }
  function fbm(x, y, o) { let a = 1, s = 0, n = 0; for (let k = 0; k < o; k++) { s += sn(x, y) * a; n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / n; }
  function ridged(x, y, o) { let a = 0.5, s = 0, w = 1, n = 0; for (let k = 0; k < o; k++) { let v = 1 - Math.abs(sn(x, y)); v *= v * w; w = Math.min(1, v * 1.8); s += v * a; n += a; a *= 0.5; x = x * 2.07 + 31.3; y = y * 2.07 + 5.9; } return s / n; }

  // ---------------------------------------------------------------- cópia da fórmula do world.js (terrainH0) sem o corte de 3000 m
  function noise2(x, z) {
    return (Math.sin(x * 0.0071 + 1.3) * Math.cos(z * 0.0063 - 0.7) * 0.5 + Math.sin(x * 0.019 + z * 0.013 + 2.1) * 0.25
      + Math.sin(x * 0.043 - z * 0.037 + 0.4) * 0.15 + Math.cos(x * 0.091 + z * 0.083) * 0.1) * 0.5 + 0.5;
  }
  function base0(x, z) {
    const ax = Math.abs(x);
    if (z > HALF + 17) {
      const t = (z - HALF - 17) / 90; let h = 0.35 - sstep(0, 1, t) * 5.5 + Math.sin(x * 0.05) * 0.15 * (1 - t);
      if (ax > HALF + 60) h = Math.max(h, (ax - HALF - 60) * 0.12 - (z - HALF) * 0.02);
      return h;
    }
    const ex = Math.max(0, ax - HALF - 12), en = Math.max(0, -z - HALF - 12), d = Math.max(ex, en);
    const n = noise2(x, z), ramp = sstep(0, 150, d);
    const ridge = 1 - Math.abs(Math.sin(x * 0.0105 + Math.sin(z * 0.007) * 1.8) * Math.cos(z * 0.0083 + 0.6));
    const big = 45 + 255 * sstep(30, 420, en) * (0.45 + 0.55 * ridge) * (0.7 + 0.3 * noise2(x * 0.5 + 900, z * 0.5));
    const seaFade = 1 - sstep(HALF - 120, HALF + 15, z);
    return (ramp * big * (0.45 + 0.55 * n) + ramp * n * 12) * seaFade - 0.08;
  }

  // ---------------------------------------------------------------- mundo procedural
  // o: { h, f (mata), s (cerrado seco), d (deserto/areia), n (neve), T, M, mtn, riv, lk, costa }
  function bruto(x, z, o) {
    // continente: terra para norte, leste e oeste; o sul vira mar aberto (com ilhas lá longe)
    let c = fbm(x / 9000 + 11.3, z / 9000 - 7.1, 4) * 1.1 + 0.58;
    c -= sstep(1600, 7500, z) * 1.45;
    c += sstep(0.42, 0.75, sn(x / 1500 + 50.5, z / 1500 - 20.2)) * 0.75 * sstep(2200, 4200, z);
    const costa = sstep(-0.05, 0.3, c);
    // clima: norte mais frio, sul mais quente; umidade em manchas grandes
    const T = fbm(x / 12000 - 3.3, z / 12000 + 9.1, 3) * 0.9 + Math.max(-1, Math.min(1, z / 16000));
    const M = fbm(x / 7000 + 21.7, z / 7000 + 4.4, 3);
    // serras: máscara de regiões montanhosas (mais montanha ao norte, continuando a cordilheira da cidade)
    const mm = sstep(0.0, 0.45, fbm(x / 6500 - 40.2, z / 6500 + 13.3, 3) + 0.32 * sstep(-1700, -5200, z));
    const rg = ridged(x / 2600 + 3.3, z / 2600 - 1.1, 5);
    const mtn = 1150 * Math.pow(rg, 1.75) * mm;
    const hil = (fbm(x / 1200 + 7.7, z / 1200 - 3.3, 4) * 0.5 + 0.5) * 62 * sstep(-0.45, 0.5, fbm(x / 5000 - 11, z / 5000 + 5, 2));
    const plano = fbm(x / 2800 + 1.1, z / 2800 + 2.2, 3) * 12;
    const dW = sstep(0.12, 0.42, T) * sstep(-0.02, -0.32, M) * (1 - sstep(60, 160, mtn));
    const duna = (dW > 0.01 ? Math.pow(1 - Math.abs(sn(x / 190 + 4.4, z / 95 - 8.8)), 3) * 11 * dW : 0);
    const terra = 5 + plano + hil * (1 - 0.55 * dW) + mtn + duna;
    let h = -32 + (terra + 32) * costa;
    // rios e lagos (só nas terras baixas): vales largos e leito abaixo do nível do mar (a água aparece sozinha)
    const baixo = (1 - sstep(40, 200, mtn)) * costa;
    const rv = Math.abs(fbm(x / 4500 + 5.5, z / 4500 - 9.9, 3));
    const margem = (1 - sstep(0.012, 0.075, rv)) * baixo;
    h += (Math.min(h, 3 + (h - 3) * 0.25) - h) * margem;
    const riv = (1 - sstep(0.008, 0.024, rv)) * baixo;
    h += (-2.6 - h) * riv;
    const lk = sstep(0.52, 0.66, sn(x / 2300 - 77.7, z / 2300 + 31.3)) * baixo * (1 - dW);
    h += (-4 - h) * lk;
    const linhaNeve = 390 - T * 140 + sn(x / 400, z / 400) * 25;
    o.h = h; o.T = T; o.M = M; o.mtn = mtn; o.riv = riv; o.lk = lk; o.costa = costa;
    o.n = sstep(linhaNeve - 40, linhaNeve + 50, h);
    o.d = dW;
    o.s = sstep(-0.05, 0.25, T) * sstep(0.12, -0.12, M) * (1 - dW);
    o.f = sstep(-0.05, 0.3, M) * (1 - dW) * (1 - sstep(linhaNeve - 130, linhaNeve, h));
    return o;
  }

  // ---------------------------------------------------------------- estradas de terra (índice espacial)
  const CEL = 64, IDX = new Map(); let SA = null; // segmentos: ax, az, bx, bz, ha, hb
  let ESTR = null;
  function estradaPerto(x, z, out) {
    out.d = 1e9; out.h = 0; if (!SA) return out;
    const L = IDX.get(Math.floor(x / CEL) * 100003 + Math.floor(z / CEL)); if (!L) return out;
    for (let k = 0; k < L.length; k++) {
      const s = L[k] * 6, ax = SA[s], az = SA[s + 1], dx = SA[s + 2] - ax, dz = SA[s + 3] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - x, qz = az + dz * t - z, d = Math.sqrt(qx * qx + qz * qz);
      if (d < out.d) { out.d = d; out.h = SA[s + 4] + (SA[s + 5] - SA[s + 4]) * t; }
    }
    return out;
  }
  function definirEstradas(lista) {
    ESTR = lista; IDX.clear();
    let n = 0; for (const e of lista) n += e.x.length - 1;
    SA = new Float32Array(n * 6); let k = 0; const R = LARG_ESTRADA + 22;
    for (const e of lista) for (let i = 0; i < e.x.length - 1; i++, k++) {
      const s = k * 6; SA[s] = e.x[i]; SA[s + 1] = e.z[i]; SA[s + 2] = e.x[i + 1]; SA[s + 3] = e.z[i + 1]; SA[s + 4] = e.h[i]; SA[s + 5] = e.h[i + 1];
      const x0 = Math.floor((Math.min(e.x[i], e.x[i + 1]) - R) / CEL), x1 = Math.floor((Math.max(e.x[i], e.x[i + 1]) + R) / CEL);
      const z0 = Math.floor((Math.min(e.z[i], e.z[i + 1]) - R) / CEL), z1 = Math.floor((Math.max(e.z[i], e.z[i + 1]) + R) / CEL);
      for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const key = a * 100003 + b; let L = IDX.get(key); if (!L) IDX.set(key, (L = [])); L.push(k); }
    }
  }

  // ---------------------------------------------------------------- campo final (borda do world.js -> mundo procedural -> estradas)
  const _e = { d: 0, h: 0 };
  function campo(x, z, o, semEstrada) {
    const fora = Math.max(Math.abs(x), Math.abs(z)) - BORDA, w = sstep(0, 650, fora);
    if (w > 0) bruto(x, z, o); else { o.h = 0; o.f = o.s = o.d = o.n = 0; o.T = o.M = o.mtn = o.riv = o.lk = 0; o.costa = 1; }
    if (w < 1) {
      const b = base0(x, z);
      o.h = b + (o.h - b) * w;
      o.f *= w; o.s *= w; o.d *= w;
      o.n = o.n * w + sstep(205, 255, o.h) * (1 - w); // a neve da serra do world.js começa ~200 m
    }
    o.r = 0; o.w = w;
    if (!semEstrada && SA && fora > 0) {
      estradaPerto(x, z, _e);
      if (_e.d < LARG_ESTRADA + 22) {
        const k = (1 - sstep(LARG_ESTRADA + 1.5, LARG_ESTRADA + 20, _e.d)) * sstep(0, 80, fora);
        o.h += (_e.h - o.h) * k;
        o.r = (1 - sstep(LARG_ESTRADA - 0.5, LARG_ESTRADA + 5, _e.d)) * sstep(0, 30, fora);
        o.n *= 1 - k; o.f *= 1 - k;
      }
    }
    return o;
  }
  const _t = {};
  const alturaBruta = (x, z) => campo(x, z, _t).h;

  // ---------------------------------------------------------------- grade de 8,5 m (a física e a malha mais detalhada usam a MESMA grade)
  const CACHE = new Map();
  const chave = (ix, iz) => (ix + 1048576) * 2097152 + (iz + 1048576);
  function gradeH(ix, iz) {
    const k = chave(ix, iz); let h = CACHE.get(k);
    if (h === undefined) { if (CACHE.size > 350000) CACHE.clear(); h = alturaBruta(-BORDA + ix * PASSO, -BORDA + iz * PASSO); CACHE.set(k, h); }
    return h;
  }
  function guardarGrade(ix0, iz0, n, hs) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) CACHE.set(chave(ix0 + i, iz0 + j), hs[j * n + i]); }
  // altura exata da malha mais detalhada (triângulos com a mesma diagonal da malha)
  function altura(x, z) {
    const u = (x + BORDA) / PASSO, v = (z + BORDA) / PASSO, ix = Math.floor(u), iz = Math.floor(v), fu = u - ix, fv = v - iz;
    const a = gradeH(ix, iz), b = gradeH(ix, iz + 1), d = gradeH(ix + 1, iz);
    if (fu + fv <= 1) return a + (d - a) * fu + (b - a) * fv;
    const c = gradeH(ix + 1, iz + 1);
    return c + (b - c) * (1 - fu) + (d - c) * (1 - fv);
  }

  // ---------------------------------------------------------------- traçado das estradas (determinístico)
  function gerarEstradas() {
    const hT = (x, z) => campo(x, z, _t, true).h;
    const dentro = (x, z) => Math.abs(x) < BORDA + 2 && Math.abs(z) < BORDA + 2;
    function trilha(x, z, ang, L, sem) {
      const px = [x], pz = [z]; let a = ang, alvo = ang; const ST = 40;
      for (let s = 0; s < L; s += ST) {
        alvo = ang + sn(s / 2600 + sem, sem * 1.7) * 0.75;
        let best = null, bc = 1e9;
        const h0 = hT(x, z);
        for (let k = -3; k <= 3; k++) {
          const na = a + k * 0.11, cx = Math.cos(na), cz = Math.sin(na);
          const nx = x + cx * ST, nz = z + cz * ST, h1 = hT(nx, nz), h2 = hT(x + cx * ST * 2.5, z + cz * ST * 2.5);
          let cost = Math.abs(h1 - h0) / ST * 9 + Math.abs(h2 - h1) / (ST * 1.5) * 4 + Math.abs(angDif(na, alvo)) * 0.55 + Math.abs(k) * 0.04;
          if (h1 < 1.6) cost += 2.5; if (h2 < 1.6) cost += 1;
          if (dentro(nx, nz)) cost += 100;
          if (cost < bc) { bc = cost; best = [nx, nz, na]; }
        }
        x = best[0]; z = best[1]; a = best[2]; px.push(x); pz.push(z);
      }
      return { px, pz };
    }
    // suaviza (Chaikin) e reamostra a cada 8 m; perfil de altura com rampa máxima de 8%
    function acabar(t, nome, fixo0) {
      let X = t.px, Z = t.pz;
      for (let it = 0; it < 3; it++) {
        const nx = [X[0]], nz = [Z[0]];
        for (let i = 0; i < X.length - 1; i++) { nx.push(X[i] * 0.75 + X[i + 1] * 0.25, X[i] * 0.25 + X[i + 1] * 0.75); nz.push(Z[i] * 0.75 + Z[i + 1] * 0.25, Z[i] * 0.25 + Z[i + 1] * 0.75); }
        nx.push(X[X.length - 1]); nz.push(Z[Z.length - 1]); X = nx; Z = nz;
      }
      const rx = [X[0]], rz = [Z[0]]; let sobra = 0;
      for (let i = 0; i < X.length - 1; i++) {
        const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l = Math.hypot(dx, dz); let s = 8 - sobra;
        while (s <= l) { rx.push(X[i] + dx * s / l); rz.push(Z[i] + dz * s / l); s += 8; }
        sobra = l - (s - 8);
      }
      const n = rx.length; let h = new Float32Array(n);
      for (let i = 0; i < n; i++) h[i] = Math.max(1.4, hT(rx[i], rz[i]));
      for (let pass = 0; pass < 3; pass++) {
        const o = new Float32Array(n);
        for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -8; k <= 8; k++) { const j = i + k; if (j >= 0 && j < n) { s += h[j]; c++; } } o[i] = s / c; }
        h = o;
      }
      if (fixo0 != null) h[0] = fixo0;
      const g = 0.08 * 8;
      for (let it = 0; it < 2; it++) {
        for (let i = 1; i < n; i++) h[i] = Math.min(h[i - 1] + g, Math.max(h[i - 1] - g, h[i]));
        if (fixo0 == null) for (let i = n - 2; i >= 0; i--) h[i] = Math.min(h[i + 1] + g, Math.max(h[i + 1] - g, h[i]));
      }
      for (let i = 0; i < n; i++) h[i] = Math.max(h[i], 1.2);
      return { nome, x: Float32Array.from(rx), z: Float32Array.from(rz), h };
    }
    const R = [];
    // saídas da cidade: leste (rua z = -648) e oeste (rua z = -504) — o trecho até a borda é desenhado por cima do relevo do world.js
    const L1 = trilha(BORDA, -648, 0, 15000, 1.3), L2 = trilha(-BORDA, -504, Math.PI, 15000, 4.7);
    R.push(acabar(L1, 'Rodovia do Leste', base0(BORDA, -648)), acabar(L2, 'Rodovia do Oeste', base0(-BORDA, -504)));
    const ramo = (t, i, ang, L, sem, nome) => { i = Math.min(i, t.px.length - 1); R.push(acabar(trilha(t.px[i], t.pz[i], ang, L, sem), nome, null)); };
    ramo(L1, 55, -Math.PI / 2, 11000, 7.1, 'Estrada da Serra Norte');
    ramo(L1, 140, Math.PI / 2 - 0.2, 9000, 2.9, 'Estrada do Litoral Leste');
    ramo(L2, 75, -Math.PI / 2 - 0.35, 11000, 5.5, 'Estrada das Araucárias');
    ramo(L2, 170, Math.PI / 2 + 0.25, 9000, 8.8, 'Estrada do Litoral Oeste');
    // os ramos começam colados na rodovia: altura inicial = a da rodovia naquele ponto
    for (let k = 2; k < R.length; k++) {
      const e = R[k]; let best = 1e9, hh = e.h[0];
      for (const m of [R[0], R[1]]) for (let i = 0; i < m.x.length; i++) { const d = Math.hypot(m.x[i] - e.x[0], m.z[i] - e.z[0]); if (d < best) { best = d; hh = m.h[i]; } }
      e.h[0] = hh; const g = 0.64; for (let i = 1; i < e.h.length; i++) e.h[i] = Math.min(e.h[i - 1] + g, Math.max(e.h[i - 1] - g, e.h[i]));
    }
    return R;
  }

  // ---------------------------------------------------------------- pedaço da malha (nível L, índices i, j)
  const _o = {};
  function gerarNo(L, i, j) {
    const size = RAIZ / (1 << L), passo = size / SEGS, mult = Math.round(passo / PASSO), n = SEGS + 1, N2 = n + 2;
    const x0 = -BORDA + i * size, z0 = -BORDA + j * size, gx0 = Math.round((x0 + BORDA) / PASSO), gz0 = Math.round((z0 + BORDA) / PASSO);
    // alturas com uma borda extra (para as normais saírem iguais nos vizinhos)
    const H = new Float32Array(N2 * N2);
    const nv = n * n + 4 * n, pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), cor = new Uint8Array(nv * 3), pes = new Uint8Array(nv * 4), aux = new Uint8Array(nv * 2);
    let hmin = 1e9, hmax = -1e9;
    for (let b = -1; b <= n; b++) for (let a = -1; a <= n; a++) {
      const ix = gx0 + a * mult, iz = gz0 + b * mult, interno = a >= 0 && b >= 0 && a < n && b < n;
      let h;
      if (interno) {
        const x = -BORDA + ix * PASSO, z = -BORDA + iz * PASSO, o = campo(x, z, _o); h = o.h;
        CACHE.set(chave(ix, iz), h);
        const v = b * n + a, q = v * 4, c3 = v * 3;
        pes[q] = o.f * 255; pes[q + 1] = o.s * 255; pes[q + 2] = o.d * 255; pes[q + 3] = o.n * 255;
        aux[v * 2] = o.r * 255; aux[v * 2 + 1] = Math.min(1, (o.riv || 0) + (o.lk || 0)) * 255;
        // tom do lugar (variação suave de cor por região)
        const vr = sn(x / 700 + 3.1, z / 700 - 2.2) * 0.5 + 0.5, vs = sn(x / 230 - 9.4, z / 230 + 1.7) * 0.5 + 0.5;
        const k = 0.9 + vr * 0.16 + vs * 0.06;
        cor[c3] = Math.min(255, 235 * k * (1 + (o.T || 0) * 0.04)); cor[c3 + 1] = Math.min(255, 238 * k); cor[c3 + 2] = Math.min(255, 228 * k * (1 - (o.T || 0) * 0.04));
        pos[c3] = x; pos[c3 + 1] = h; pos[c3 + 2] = z;
        if (h < hmin) hmin = h; if (h > hmax) hmax = h;
      } else h = gradeH(ix, iz);
      H[(b + 1) * N2 + (a + 1)] = h;
    }
    // normais por diferença central
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const hl = H[(b + 1) * N2 + a], hr = H[(b + 1) * N2 + a + 2], hd = H[b * N2 + a + 1], hu = H[(b + 2) * N2 + a + 1];
      let nx = hl - hr, ny = 2 * passo, nz = hd - hu; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const v = (b * n + a) * 3; nor[v] = nx * 127; nor[v + 1] = ny * 127; nor[v + 2] = nz * 127;
    }
    // saia (abas verticais nas 4 bordas: escondem frestas entre pedaços de detalhe diferente)
    const saia = passo * 0.9 + 3, idx = [];
    for (let b = 0; b < SEGS; b++) for (let a = 0; a < SEGS; a++) {
      const v00 = b * n + a, v01 = (b + 1) * n + a, v10 = b * n + a + 1, v11 = (b + 1) * n + a + 1;
      idx.push(v00, v01, v10, v01, v11, v10);
    }
    const bordas = [[], [], [], []];
    for (let t = 0; t < n; t++) { bordas[0].push(t); bordas[1].push((n - 1) * n + t); bordas[2].push(t * n); bordas[3].push(t * n + n - 1); }
    let vs = n * n;
    for (const lista of bordas) {
      const ini = vs;
      for (const v of lista) {
        pos[vs * 3] = pos[v * 3]; pos[vs * 3 + 1] = pos[v * 3 + 1] - saia; pos[vs * 3 + 2] = pos[v * 3 + 2];
        for (let c = 0; c < 3; c++) { nor[vs * 3 + c] = nor[v * 3 + c]; cor[vs * 3 + c] = cor[v * 3 + c] * 0.8; }
        for (let c = 0; c < 4; c++) pes[vs * 4 + c] = pes[v * 4 + c];
        aux[vs * 2] = aux[v * 2]; aux[vs * 2 + 1] = aux[v * 2 + 1]; vs++;
      }
      for (let t = 0; t < n - 1; t++) { const a = lista[t], b = lista[t + 1], sa = ini + t, sb = ini + t + 1; idx.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa); } // os dois lados
    }
    const hs = new Float32Array(n * n); for (let v = 0; v < n * n; v++) hs[v] = pos[v * 3 + 1];
    return { pos, nor, cor, pes, aux, idx: Uint16Array.from(idx), hmin, hmax, hs: L === NIVEIS - 1 ? hs : null, gx0, gz0, n };
  }

  // ---------------------------------------------------------------- vegetação e pedras de uma célula (mesmo tamanho do pedaço mais detalhado)
  const _v = {};
  function gerarVeg(i, j) {
    const size = RAIZ / (1 << (NIVEIS - 1)), x0 = -BORDA + i * size, z0 = -BORDA + j * size, r = mulberry32(hash3(i, j, seed));
    const out = {}; for (const t of TIPOS) out[t] = [];
    const por = (t, x, y, z, s, sy, tilt) => {
      const yaw = r() * 6.283, c = Math.cos(yaw), s2 = Math.sin(yaw), tx = tilt ? (r() - 0.5) * tilt : 0, cz = Math.cos(tx), szn = Math.sin(tx);
      // matriz coluna-maior: Ry(yaw) * Rx(tilt) * escala
      out[t].push(c * s, 0, -s2 * s, 0, s2 * szn * sy, cz * sy, c * szn * sy, 0, s2 * cz * s, -szn * s, c * cz * s, 0, x, y, z, 1);
    };
    for (let k = 0; k < 560; k++) {
      const x = x0 + r() * size, z = z0 + r() * size, sorte = r();
      if (Math.max(Math.abs(x), Math.abs(z)) < BORDA + 6) continue; // dentro do terreno do world.js (ele tem a própria mata)
      const o = campo(x, z, _v);
      if (o.h < 0.7 || o.r > 0.05) continue;
      const y = altura(x, z), sl = Math.hypot(altura(x + 2, z) - altura(x - 2, z), altura(x, z + 2) - altura(x, z - 2)) / 4;
      if (sl > 0.75) { if (sorte < 0.05) por('pedra', x, y - 0.6, z, 1.2 + r() * 3.5, 0.7 + r() * 0.5, 0.8); continue; }
      const forte = sl < 0.45;
      if (o.h < 3.5 && o.costa < 0.97 && o.T > -0.25) { if (sorte < 0.16) por('palmeira', x, y - 0.1, z, 0.85 + r() * 0.4, 1, 0.12); continue; }
      if (o.n > 0.5) { if (sorte < 0.035) por('pedra', x, y - 0.4, z, 0.8 + r() * 2.5, 0.6 + r() * 0.5, 0.6); else if (sorte < 0.06 && forte) por('pinheiro', x, y - 0.1, z, 0.6 + r() * 0.3, 0.8 + r() * 0.3); continue; }
      if (o.d > 0.5) { if (sorte < 0.035) por('cacto', x, y - 0.1, z, 0.8 + r() * 0.5, 0.8 + r() * 0.5); else if (sorte < 0.06) por('pedra', x, y - 0.3, z, 0.5 + r() * 1.6, 0.6 + r() * 0.4, 0.5); else if (sorte < 0.09) por('arbusto', x, y - 0.05, z, 0.5 + r() * 0.4, 0.6 + r() * 0.3); continue; }
      if (o.s > 0.45) { if (sorte < 0.2 && forte) por('cerrado', x, y - 0.1, z, 0.8 + r() * 0.5, 0.8 + r() * 0.4); else if (sorte < 0.36) por('arbusto', x, y - 0.05, z, 0.6 + r() * 0.5, 0.6 + r() * 0.4); else if (sorte < 0.38) por('pedra', x, y - 0.3, z, 0.4 + r() * 1.2, 0.6 + r() * 0.4, 0.5); continue; }
      const frio = o.T < -0.2 || o.h > 170;
      if (o.f > 0.35 && forte) {
        const p = 0.72 * o.f;
        if (sorte < p) { if (frio || r() < 0.15) por('pinheiro', x, y - 0.1, z, 0.8 + r() * 0.55, 0.85 + r() * 0.4); else por('arvore', x, y - 0.1, z, 0.8 + r() * 0.6, 0.85 + r() * 0.35); }
        else if (sorte < p + 0.1) por('arbusto', x, y - 0.05, z, 0.6 + r() * 0.6, 0.7 + r() * 0.4);
        continue;
      }
      if (o.mtn > 150) { if (sorte < 0.04) por('pedra', x, y - 0.5, z, 0.8 + r() * 3, 0.6 + r() * 0.6, 0.7); else if (sorte < 0.09 && forte) por('pinheiro', x, y - 0.1, z, 0.6 + r() * 0.4, 0.8 + r() * 0.3); continue; }
      // campos: árvores soltas, moitas e pedras
      if (sorte < 0.035 && forte) por(frio ? 'pinheiro' : 'arvore', x, y - 0.1, z, 0.9 + r() * 0.6, 0.9 + r() * 0.3);
      else if (sorte < 0.15) por('arbusto', x, y - 0.05, z, 0.5 + r() * 0.6, 0.6 + r() * 0.4);
      else if (sorte < 0.16) por('pedra', x, y - 0.3, z, 0.4 + r() * 1.4, 0.6 + r() * 0.4, 0.5);
    }
    const res = {}; for (const t of TIPOS) res[t] = Float32Array.from(out[t]);
    return res;
  }

  // nome do lugar (para o aviso ao entrar numa região nova)
  const NOMES = ['do Tucano', 'da Onça', 'dos Ventos', 'Dourada', 'do Sabiá', 'das Araras', 'do Lobo-Guará', 'da Garoa', 'do Ipê', 'das Pedras', 'do Sol', 'da Neblina', 'Bonita', 'do Jatobá', 'das Emas', 'do Buriti', 'do Gavião', 'da Lua', 'Esquecida', 'do Trovão'];
  function bioma(x, z) {
    const o = campo(x, z, {});
    let id, nome;
    if (o.h < 0.25) id = o.lk > 0.4 ? 'lago' : o.riv > 0.4 ? 'rio' : 'mar';
    else if (o.n > 0.5) id = 'neve';
    else if ((o.mtn || 0) > 170) id = 'serra';
    else if (o.d > 0.5) id = 'deserto';
    else if (o.s > 0.5) id = 'cerrado';
    else if (o.f > 0.5) id = 'mata';
    else if (o.h < 5 && o.costa < 0.97) id = 'litoral';
    else id = 'campos';
    const BASE = { lago: 'Lago', rio: 'Rio', mar: 'Mar Aberto', neve: 'Picos Nevados', serra: 'Serra', deserto: 'Dunas', cerrado: 'Cerrado', mata: 'Mata', litoral: 'Costa', campos: 'Campos' };
    const nm = NOMES[hash3(Math.floor(x / 3000), Math.floor(z / 3000), seed + 7) % NOMES.length];
    nome = id === 'mar' ? BASE[id] : BASE[id] + ' ' + nm;
    return { id, nome, h: o.h, o };
  }

  return { seed, campo, base0, altura, gradeH, guardarGrade, alturaBruta, gerarNo, gerarVeg, gerarEstradas, definirEstradas, estradaPerto, bioma, sn, cache: CACHE, get estradas() { return ESTR; } };
}
