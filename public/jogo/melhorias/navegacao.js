// =====================================================================================
// NAVEGAÇÃO (Recast/Detour) — github.com/isaac-mason/recast-navigation-js (MIT), v0.44
//
// • Malha de navegação em BLOCOS de 56 m gerados em segundo plano (Web Worker): chão real
//   (calçada, morro, ilhas, píer) + prédios/muros/árvores do mundo como obstáculos; mar fica fora.
//   Os blocos em volta do jogador são feitos sozinhos; os outros, quando alguém pede um caminho.
//   Blocos longe são descartados (limite de memória). Nada disso roda na linha principal.
// • Caminho:  await G.nav.caminho(de, para) → [Vector3...] | null   (contorna prédios)
//             G.nav.caminhoAgora(de, para)  → igual, sem esperar (null se os blocos não existem)
//             G.nav.seguir(ator, alvo)      → próximo ponto {x,y,z} do caminho até o alvo (ou null =
//                                             vá reto). Feito para a IA (actors.js): barato, com cache.
// • Multidão (DetourCrowd): G.nav.demoMultidao(30) / G.nav.pararMultidao() — pessoas que desviam
//   umas das outras, do jogador e dos prédios.  Debug: G.nav.mostrarMalha(), G.nav.mostrarCaminho(de, para)
// • Leve (celular): só liga quando alguém usa (sem geração automática); menos blocos na memória.
// =====================================================================================
import { G, THREE, angleDiff } from '../engine.js';
import { terrainH } from '../world.js';
import { onFrame } from './fx.js';

const LEVE = !!G.leve;
const CS = 0.35, CH = 0.2, TILE = 160;                 // célula 35 cm, bloco 160 células = 56 m
const BMIN = [-1760, -40, -1760], BMAX = [1760, 260, 1760];
const RAIO_AGENTE = 0.4, ALTURA = 1.8, DEGRAU = 0.45;
const MAX_TILES = LEVE ? 60 : 220;
const PASSO_CHAO = 1.25;                               // amostragem do chão (m)
const BORDA = (Math.ceil(RAIO_AGENTE / CS) + 3) * CS + 0.5;

let R = null, carregando = null, navMesh = null, query = null, worker = null, info = null;
const tiles = new Map();                               // "tx,ty" → { estado, espera: [], usado }
const fila = []; let ocupado = false;
const T = CS * TILE;
const chave = (tx, ty) => tx + ',' + ty;
const tileDe = (x, z) => [Math.floor((x - BMIN[0]) / T), Math.floor((z - BMIN[2]) / T)];

// ---------------------------------------------------------------- inicialização preguiçosa
function iniciar() {
  if (carregando) return carregando;
  carregando = (async () => {
    R = await import('../lib/recast/core.mjs');
    await R.init();
    worker = new Worker(new URL('./navegacao.worker.js', import.meta.url), { type: 'module' });
    info = await new Promise((ok, erro) => {
      worker.onmessage = ({ data }) => data.tipo === 'pronto' ? ok(data) : data.tipo === 'erro' && erro(new Error(data.erro));
      worker.onerror = e => erro(new Error(e.message || 'worker falhou'));
      worker.postMessage({ tipo: 'init', cfg: { bmin: BMIN, bmax: BMAX, recast: {
        cs: CS, ch: CH, tileSize: TILE, walkableSlopeAngle: 46, walkableHeight: Math.ceil(ALTURA / CH), walkableClimb: Math.floor(DEGRAU / CH),
        walkableRadius: Math.ceil(RAIO_AGENTE / CS), maxEdgeLen: Math.round(12 / CS), maxSimplificationError: 1.3, minRegionArea: 8, mergeRegionArea: 20,
        maxVertsPerPoly: 6, detailSampleDist: 6, detailSampleMaxError: 1 } } });
    });
    worker.onmessage = ({ data }) => recebeu(data);
    navMesh = new R.NavMesh();
    const params = R.NavMeshParams.create({ orig: { x: BMIN[0], y: BMIN[1], z: BMIN[2] }, tileWidth: T, tileHeight: T, maxTiles: info.maxTiles, maxPolys: info.maxPolys });
    if (!navMesh.initTiled(params)) throw new Error('initTiled falhou');
    query = new R.NavMeshQuery(navMesh, { maxNodes: 4096 });
    return true;
  })().catch(e => { console.warn('[navegacao] Recast indisponível:', e.message || e); carregando = null; return false; });
  return carregando;
}

// ---------------------------------------------------------------- geometria de um bloco (chão + caixas)
function alturaChao(x, z) {
  const h = G.alturaChao ? G.alturaChao(x, z, 0.3) : terrainH(x, z);
  return h;
}
function geometria(tx, ty) {
  const x0 = BMIN[0] + tx * T - BORDA, z0 = BMIN[2] + ty * T - BORDA, x1 = x0 + T + 2 * BORDA, z1 = z0 + T + 2 * BORDA;
  const pos = [], idx = [];
  // chão em grade; quadrado com algum canto no mar (terreno abaixo de -0,2 m) fica de fora
  const nx = Math.ceil((x1 - x0) / PASSO_CHAO), nz = Math.ceil((z1 - z0) / PASSO_CHAO), H = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = x0 + i * (x1 - x0) / nx, z = z0 + j * (z1 - z0) / nz, h = alturaChao(x, z);
    H.push(h); pos.push(x, h, z);
  }
  const V = (i, j) => i * (nz + 1) + j, agua = v => H[v] < -0.2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = V(i, j), b = V(i, j + 1), c = V(i + 1, j), d = V(i + 1, j + 1);
    if (agua(a) || agua(b) || agua(c) || agua(d)) continue;
    idx.push(a, b, c, c, b, d); // virado para cima (normal +Y)
  }
  // caixas de colisão do mundo (prédios, muros, árvores, props altos)
  for (const b of G.world?.colliders || []) {
    if (b.interior || b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1) continue;
    const base = Math.min(terrainH(b.x0, b.z0), terrainH(b.x1, b.z1), terrainH((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) - 0.6;
    let topo = b.h; if (b.tree) topo = Math.max(topo, base + 4);
    if (!(topo - base > 1.2)) continue; // baixo demais: já faz parte do chão (degrau/meio-fio)
    caixa(pos, idx, Math.max(b.x0, x0 - 2), base, Math.max(b.z0, z0 - 2), Math.min(b.x1, x1 + 2), topo, Math.min(b.z1, z1 + 2));
  }
  return { pos: new Float32Array(pos), idx: new Int32Array(idx) };
}
function caixa(pos, idx, ax, ay, az, bx, by, bz) {
  const o = pos.length / 3;
  pos.push(ax, ay, az, bx, ay, az, bx, ay, bz, ax, ay, bz, ax, by, az, bx, by, az, bx, by, bz, ax, by, bz);
  // topo (normal para cima) + 4 paredes
  idx.push(o + 4, o + 7, o + 5, o + 5, o + 7, o + 6,
    o + 0, o + 4, o + 1, o + 1, o + 4, o + 5, o + 1, o + 5, o + 2, o + 2, o + 5, o + 6,
    o + 2, o + 6, o + 3, o + 3, o + 6, o + 7, o + 3, o + 7, o + 0, o + 0, o + 7, o + 4);
}

// ---------------------------------------------------------------- fila de blocos
function pedir(tx, ty, prioridade = false) {
  const k = chave(tx, ty); let t = tiles.get(k);
  if (t) { t.usado = performance.now(); if (t.estado === 'ok' || t.estado === 'vazio') return Promise.resolve(true); return t.promessa; }
  t = { tx, ty, estado: 'fila', usado: performance.now() };
  t.promessa = new Promise(ok => { t.ok = ok; });
  tiles.set(k, t); prioridade ? fila.unshift(k) : fila.push(k);
  proximo(); return t.promessa;
}
function proximo() {
  if (ocupado || !worker || !fila.length) return;
  // o mais perto do jogador primeiro
  const P = G.player?.pos; if (P && fila.length > 1) { const [px, pz] = tileDe(P.x, P.z); fila.sort((a, b) => { const [ax, az] = a.split(',').map(Number), [bx, bz] = b.split(',').map(Number); return (Math.abs(ax - px) + Math.abs(az - pz)) - (Math.abs(bx - px) + Math.abs(bz - pz)); }); }
  const k = fila.shift(), t = tiles.get(k); if (!t) return proximo();
  ocupado = true; t.estado = 'gerando';
  const g = geometria(t.tx, t.ty);
  worker.postMessage({ tipo: 'tile', tx: t.tx, ty: t.ty, pos: g.pos, idx: g.idx }, [g.pos.buffer, g.idx.buffer]);
}
let msTotal = 0, nGerados = 0;
function recebeu(m) {
  ocupado = false;
  const t = tiles.get(chave(m.tx, m.ty));
  if (m.tipo === 'tile' && t) {
    msTotal += m.ms; nGerados++;
    if (m.dados && m.dados.length) {
      const arr = new R.UnsignedCharArray(); arr.copy(m.dados);
      const velho = navMesh.getTileRefAt(m.tx, m.ty, 0); if (velho) navMesh.removeTile(velho);
      const r = navMesh.addTile(arr, R.Detour.DT_TILE_FREE_DATA, 0);
      if (R.statusFailed(r.status)) { arr.destroy(); t.estado = 'vazio'; } else { t.estado = 'ok'; t.ref = r.tileRef; }
    } else t.estado = 'vazio';
    t.ok(true); limpar();
  } else if (t) { console.warn('[navegacao] bloco', m.tx, m.ty, m.erro); t.estado = 'vazio'; t.ok(false); }
  proximo();
}
// descarta blocos longe quando passa do limite (nunca os que estão perto do jogador ou da multidão)
function limpar() {
  if (tiles.size <= MAX_TILES) return;
  const P = G.player?.pos || { x: 0, z: 0 }, [px, pz] = tileDe(P.x, P.z), [cx, cz] = multidao ? tileDe(multidao.cx, multidao.cz) : [px, pz];
  const lista = [...tiles.values()].filter(t => (t.estado === 'ok' || t.estado === 'vazio') && Math.max(Math.abs(t.tx - px), Math.abs(t.ty - pz)) > 2 && Math.max(Math.abs(t.tx - cx), Math.abs(t.ty - cz)) > 2);
  lista.sort((a, b) => a.usado - b.usado);
  for (const t of lista.slice(0, tiles.size - MAX_TILES)) {
    if (t.estado === 'ok') { const ref = navMesh.getTileRefAt(t.tx, t.ty, 0); if (ref) navMesh.removeTile(ref); }
    tiles.delete(chave(t.tx, t.ty));
  }
}
function garantir(x0, z0, x1, z1, prioridade = true) {
  const [a, b] = tileDe(Math.min(x0, x1), Math.min(z0, z1)), [c, d] = tileDe(Math.max(x0, x1), Math.max(z0, z1));
  if ((c - a + 1) * (d - b + 1) > 64) return Promise.resolve(false); // longe demais para um caminho a pé
  const ps = []; for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) ps.push(pedir(i, j, prioridade));
  return Promise.all(ps).then(() => true);
}
function prontos(x0, z0, x1, z1) {
  const [a, b] = tileDe(Math.min(x0, x1), Math.min(z0, z1)), [c, d] = tileDe(Math.max(x0, x1), Math.max(z0, z1));
  for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) { const t = tiles.get(chave(i, j)); if (!t || (t.estado !== 'ok' && t.estado !== 'vazio')) return false; t.usado = performance.now(); }
  return true;
}

// ---------------------------------------------------------------- caminhos
const EXT = { x: 3, y: 8, z: 3 };
function v3(p) { return { x: p.x, y: p.y ?? alturaChao(p.x, p.z), z: p.z }; }
function caminhoAgora(de, para) {
  if (!query) return null;
  const margem = 24;
  if (!prontos(Math.min(de.x, para.x) - margem, Math.min(de.z, para.z) - margem, Math.max(de.x, para.x) + margem, Math.max(de.z, para.z) + margem)) return null;
  const r = query.computePath(v3(de), v3(para), { halfExtents: EXT, maxPathPolys: 512, maxStraightPathPoints: 256 });
  if (!r.success || !r.path?.length) return null;
  return r.path.map(p => new THREE.Vector3(p.x, p.y, p.z));
}
async function caminho(de, para) {
  if (!(await iniciar())) return null;
  const margem = 24;
  const ok = await garantir(Math.min(de.x, para.x) - margem, Math.min(de.z, para.z) - margem, Math.max(de.x, para.x) + margem, Math.max(de.z, para.z) + margem);
  return ok ? caminhoAgora(de, para) : null;
}
// IA: próximo ponto do caminho até o alvo; recalcula no máximo a cada 2,5 s por ator e 4 atores por quadro
let orcamento = 4;
function seguir(ator, alvo) {
  if (!query) { if (!LEVE) iniciar(); return null; }
  const p = ator.pos, s = ator._nav ||= { pts: null, i: 1, t: -99, ax: 1e9, az: 1e9 };
  if ((G.t - s.t > 2.5 || Math.hypot(alvo.x - s.ax, alvo.z - s.az) > 6) && orcamento > 0) {
    orcamento--; s.t = G.t; s.ax = alvo.x; s.az = alvo.z;
    if (Math.hypot(alvo.x - p.x, alvo.z - p.z) > 220) s.pts = null;
    else {
      s.pts = caminhoAgora(p, alvo); s.i = 1;
      if (!s.pts) garantir(Math.min(p.x, alvo.x) - 24, Math.min(p.z, alvo.z) - 24, Math.max(p.x, alvo.x) + 24, Math.max(p.z, alvo.z) + 24, false);
    }
  }
  if (!s.pts) return null;
  while (s.i < s.pts.length && Math.hypot(s.pts[s.i].x - p.x, s.pts[s.i].z - p.z) < 1.6) s.i++;
  return s.i < s.pts.length ? s.pts[s.i] : null;
}

// ---------------------------------------------------------------- multidão (DetourCrowd)
let crowd = null, multidao = null;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
function alvoAleatorio(cx, cz, raio) {
  const r = query.findRandomPointAroundCircle({ x: cx, y: alturaChao(cx, cz), z: cz }, raio, { halfExtents: EXT });
  return r.success ? r.randomPoint : null;
}
async function demoMultidao(n = 30, raio = 35) {
  if (!(await iniciar())) return 'Recast indisponível';
  pararMultidao();
  const P = G.player.inCar ? G.player.inCar.pos : G.player.pos, cx = P.x, cz = P.z;
  await garantir(cx - raio - 30, cz - raio - 30, cx + raio + 30, cz + raio + 30);
  crowd ||= new R.Crowd(navMesh, { maxAgents: 160, maxAgentRadius: 1.2 });
  n = Math.min(n, LEVE ? 30 : 150);
  const corpo = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 1.05, 3, 8).translate(0, 0.8, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
  const cabeca = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.6, 0), new THREE.MeshStandardMaterial({ color: 0xd9a178, roughness: 0.7 }), n);
  for (const im of [corpo, cabeca]) { im.frustumCulled = false; im.castShadow = !LEVE; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(im); }
  const cores = [0xc0392b, 0x2e86de, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22, 0x34495e, 0xecf0f1, 0x16a085, 0xd35400];
  const ag = [];
  for (let i = 0; i < n; i++) {
    const p = alvoAleatorio(cx, cz, raio); if (!p) continue;
    const a = crowd.addAgent(p, { radius: 0.4, height: ALTURA, maxAcceleration: 8, maxSpeed: 1.2 + Math.random() * 1.1, collisionQueryRange: 3, pathOptimizationRange: 12, separationWeight: 2, updateFlags: 31 });
    const t = alvoAleatorio(cx, cz, raio); if (t) a.requestMoveTarget(t);
    corpo.setColorAt(ag.length, new THREE.Color(cores[i % cores.length])); ag.push({ a, yaw: 0, espera: 0 });
  }
  corpo.count = cabeca.count = ag.length; if (corpo.instanceColor) corpo.instanceColor.needsUpdate = true;
  // o jogador entra como "agente" parado: todo mundo desvia dele
  const eu = crowd.addAgent({ x: P.x, y: P.y, z: P.z }, { radius: 0.6, height: ALTURA, maxSpeed: 0.01, maxAcceleration: 0.01, collisionQueryRange: 1, separationWeight: 0, updateFlags: 0 });
  multidao = { ag, corpo, cabeca, eu, cx, cz, raio };
  return `multidão com ${ag.length} pessoas`;
}
function pararMultidao() {
  if (!multidao) return;
  for (const o of multidao.ag) crowd.removeAgent(o.a);
  crowd.removeAgent(multidao.eu);
  for (const im of [multidao.corpo, multidao.cabeca]) { G.scene.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose?.(); }
  multidao = null;
}
function atualizarMultidao(dt) {
  const M = multidao; if (!M || !dt) return;
  const P = G.player.inCar ? G.player.inCar.pos : G.player.pos;
  M.eu.teleport({ x: P.x, y: P.y, z: P.z });
  crowd.update(Math.min(dt, 0.1));
  for (let i = 0; i < M.ag.length; i++) {
    const o = M.ag[i], pos = o.a.position(), vel = o.a.velocity(), sp = Math.hypot(vel.x, vel.z);
    if (sp > 0.15) { const d = angleDiff(o.yaw, Math.atan2(vel.x, vel.z)); o.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 6); }
    const t = o.a.target(); if (Math.hypot(t.x - pos.x, t.z - pos.z) < 1.2 && (o.espera -= dt) <= 0) { const nt = alvoAleatorio(M.cx, M.cz, M.raio); if (nt) o.a.requestMoveTarget(nt); o.espera = Math.random() * 3; }
    const passo = Math.sin(performance.now() * 0.012 * (1 + i % 3 * 0.1) + i) * Math.min(1, sp) * 0.05;
    _q.setFromAxisAngle(_up, o.yaw); _p.set(pos.x, pos.y + Math.abs(passo), pos.z); _m.compose(_p, _q, _s);
    M.corpo.setMatrixAt(i, _m); M.cabeca.setMatrixAt(i, _m);
  }
  M.corpo.instanceMatrix.needsUpdate = M.cabeca.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- debug visual
let malhaDebug = null, linhaDebug = null;
function mostrarMalha(on = !malhaDebug) {
  if (malhaDebug) { G.scene.remove(malhaDebug); malhaDebug.geometry.dispose(); malhaDebug = null; }
  if (!on || !navMesh) return false;
  const [pos, idx] = R.getNavMeshPositionsAndIndices(navMesh);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  malhaDebug = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x22ff88, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }));
  malhaDebug.position.y = 0.08; malhaDebug.frustumCulled = false; G.scene.add(malhaDebug); return idx.length / 3 + ' triângulos';
}
async function mostrarCaminho(de, para) {
  const c = await caminho(de, para);
  if (linhaDebug) { G.scene.remove(linhaDebug); linhaDebug.geometry.dispose(); linhaDebug = null; }
  if (!c) return null;
  linhaDebug = new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.map(p => p.clone().setY(p.y + 0.5))), new THREE.LineBasicMaterial({ color: 0xff2266, depthTest: false }));
  linhaDebug.renderOrder = 999; linhaDebug.frustumCulled = false; G.scene.add(linhaDebug);
  return c;
}

// ---------------------------------------------------------------- loop: blocos em volta do jogador + multidão
let tStream = 0, autoLigado = !LEVE;
onFrame(dt => {
  orcamento = 4;
  if (multidao) atualizarMultidao(dt);
  if (!autoLigado || !G.player || G.interior) return;
  if ((tStream -= dt) > 0) return; tStream = 1.5;
  if (!query) { if (G.t > 8) iniciar(); return; } // espera o jogo assentar antes de baixar o wasm
  const P = G.player.inCar ? G.player.inCar.pos : G.player.pos, [px, pz] = tileDe(P.x, P.z);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!tiles.has(chave(px + i, pz + j))) pedir(px + i, pz + j);
});

G.nav = {
  iniciar, caminho, caminhoAgora, seguir, demoMultidao, pararMultidao, mostrarMalha, mostrarCaminho, garantir,
  get pronto() { return !!query; },
  get auto() { return autoLigado; }, set auto(v) { autoLigado = !!v; },
  stats: () => ({ blocos: tiles.size, prontos: [...tiles.values()].filter(t => t.estado === 'ok').length, fila: fila.length, msMedio: nGerados ? +(msTotal / nGerados).toFixed(1) : 0, multidao: multidao?.ag.length || 0 }),
  get _navMesh() { return navMesh; },
};
