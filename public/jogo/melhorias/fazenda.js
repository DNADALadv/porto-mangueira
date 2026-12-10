// Battle Boys — FAZENDA no morro a oeste da cidade (portado do projeto da Unity: Editor/OpenWorldSetup.Farm.cs + AnimalAI/RideableAnimal).
// Estrada de terra sai da rua z = -360 (borda oeste da cidade) e sobe uns 150 m até a fazenda: celeiro vermelho, silo,
// casa da fazenda, galinheiro, pasto cercado (vacas, ovelhas e CAVALOS — dá para domar e montar com F, sistema do herois.js),
// chiqueiro com lama (porcos) e galinhas soltas no terreiro.
// A área está no SEM_MATA do world.js (sem árvores/pedras em cima). Tudo é juntado por material (≈12 desenhos no total)
// e só aparece com a câmera a menos de 700 m. Os bichos nascem quando o jogador chega perto (1 por vez, sem travar)
// e o main.js apaga quando ele vai embora — o mesmo esquema da vila da serra.
// Modelos: porco "Piglet" grs (CC BY 4.0), galinha "Chicken" MAXDESIGN-3D (CC BY 4.0), ovelha "Sheep" kenchoo a partir de
// "Nz Inbred Sheep" de MightyGangsta13 (CC BY 4.0) — otimizados em assets/unity/fazenda/. Vaca e cavalo já vinham no jogo.
// Construções e texturas feitas por código. Console: G.irParaFazenda() • G.QA_YAW.faz_porco = Math.PI se algum bicho andar de ré.
import { G, THREE, loadGLTF, rand, mergeGeometries } from '../engine.js';
import { terrainH, addCollider, HALF } from '../world.js';
import { spawnActor, KINDS } from '../actors.js';
import { hasQA, QA_SIZE, QA_YAW } from '../models.js';
import { onFrame } from './fx.js';

export const FAZENDA = { x: -HALF - 202, z: -365, r: 60 };
const BASE = '/jogo/assets/unity/fazenda/';
const FX0 = FAZENDA.x, FZ0 = FAZENDA.z;
const L = (dx, dz) => [FX0 + dx, FZ0 + dz]; // coordenada local → mundo

// ---------------------------------------------------------------- texturas desenhadas (pequenas)
function tex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (rep) t.repeat.set(...rep); return t;
}
const ruido = (x, w, h, n, f) => { for (let i = 0; i < n; i++) { x.fillStyle = f(); x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
const tabuas = (cor, junta) => tex(128, 128, (x, w, h) => { x.fillStyle = cor; x.fillRect(0, 0, w, h); ruido(x, w, h, 900, () => `rgba(0,0,0,${Math.random() * 0.12})`); for (let i = 0; i < 8; i++) { x.fillStyle = junta; x.fillRect(i * 16, 0, 2, h); } });
const zinco = () => tex(128, 128, (x, w, h) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#8d949a' : '#b3b9be'; x.fillRect(i * 8, 0, 8, h); } ruido(x, w, h, 300, () => `rgba(120,70,30,${Math.random() * 0.25})`); });
const telha = () => tex(128, 128, (x, w, h) => { x.fillStyle = '#a44a32'; x.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) { const v = Math.random() * 30 - 15; x.fillStyle = `rgb(${170 + v},${78 + v * 0.6},${52 + v * 0.4})`; x.beginPath(); x.ellipse(c * 32 + (r % 2) * 16 + 16, r * 16 + 8, 15, 9, 0, 0, Math.PI); x.fill(); } });
const terra = (base, n) => tex(128, 128, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); ruido(x, w, h, n, () => { const v = 60 + Math.random() * 70; return `rgba(${v},${v * 0.8},${v * 0.55},.5)`; }); });
const palha = () => tex(64, 64, (x, w, h) => { x.fillStyle = '#d8b862'; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${120 + Math.random() * 80},${90 + Math.random() * 60},30,.6)`; x.beginPath(); const a = Math.random() * w, b = Math.random() * h; x.moveTo(a, b); x.lineTo(a + Math.random() * 8 - 4, b + 6); x.stroke(); } });

// ---------------------------------------------------------------- junta peças por material (poucos desenhos = leve no Iris Xe)
class Kit {
  constructor() { this.by = new Map(); }
  add(geo, mat, x, y, z, ry = 0, rz = 0, rx = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.by.has(mat)) this.by.set(mat, []); this.by.get(mat).push(g);
  }
  build(parent) { for (const [mat, list] of this.by) { const geo = mergeGeometries(list); if (!geo) continue; const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); } }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function empena(w, d, h) { // triângulo do oitão (cumeeira ao longo de z)
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25); return g;
}
// telhado de duas águas: duas placas inclinadas (cumeeira ao longo de z)
function telhado(kit, mat, cx, y0, cz, w, d, h, ry = 0) {
  const a = Math.atan2(h, w / 2), len = Math.hypot(w / 2, h) + 0.5, c = Math.cos(ry), s = Math.sin(ry);
  for (const sd of [-1, 1]) { const lx = sd * w / 4; kit.add(box(len, 0.14, d + 0.8), mat, cx + lx * c, y0 + h / 2 + 0.08, cz - lx * s, ry, -sd * a); }
}
// chão que acompanha o morro (pátio de terra, estrada, lama)
function chao(parent, x0, z0, x1, z1, seg, mat, off = 0.07) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / seg)), Math.max(1, Math.round(d / seg))); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2; p.setXYZ(i, x, terrainH(x, z) + off, z); uv.setXY(i, x / 6, z / 6); }
  g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; parent.add(m); return m;
}

// ---------------------------------------------------------------- construção
const PASTO = { dx: -14, dz: 18, w: 40, d: 26 }, CHIQ = { dx: 24, dz: 15, w: 14, d: 12 };
let root = null;
function construir() {
  root = new THREE.Group(); root.name = 'fazenda'; G.scene.add(root);
  const kit = new Kit();
  const M = {
    vermelho: new THREE.MeshStandardMaterial({ map: tabuas('#9b2b22', 'rgba(40,10,8,.8)'), roughness: 0.85 }),
    branco: new THREE.MeshStandardMaterial({ color: 0xf1efe6, roughness: 0.8 }),
    zinco: new THREE.MeshStandardMaterial({ map: zinco(), roughness: 0.55, metalness: 0.4 }),
    telha: new THREE.MeshStandardMaterial({ map: telha(), roughness: 0.8 }),
    reboco: new THREE.MeshStandardMaterial({ color: 0xf3e3c3, roughness: 0.9 }),
    madeira: new THREE.MeshStandardMaterial({ map: tabuas('#7a5636', 'rgba(30,18,8,.7)'), roughness: 0.9 }),
    escuro: new THREE.MeshStandardMaterial({ color: 0x2a211a, roughness: 0.9 }),
    silo: new THREE.MeshStandardMaterial({ map: zinco(), color: 0xd8dde0, roughness: 0.45, metalness: 0.5 }),
    palha: new THREE.MeshStandardMaterial({ map: palha(), roughness: 1 }),
    janela: new THREE.MeshStandardMaterial({ color: 0x2f6fae, roughness: 0.6 }),
  };
  const chaoM = (t, extra = {}) => new THREE.MeshStandardMaterial({ map: t, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  // estrada de terra da cidade até a porteira + terreiro
  chao(root, -HALF - 11, -362.6, FX0 + 32, -357.4, 4, chaoM(terra('#7d6446', 1400)), 0.12);
  chao(root, FX0 - 12, FZ0 - 21, FX0 + 34, FZ0 + 4, 3, chaoM(terra('#86704f', 1600)), 0.06);
  const H = (dx, dz) => terrainH(FX0 + dx, FZ0 + dz);
  const piso = (dx, dz, w, d) => Math.min(H(dx - w / 2, dz - d / 2), H(dx + w / 2, dz - d / 2), H(dx - w / 2, dz + d / 2), H(dx + w / 2, dz + d / 2), H(dx, dz));
  const col = (dx, dz, w, d, top) => { const [x, z] = L(dx, dz); addCollider({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h: top }); };

  // CELEIRO vermelho (porta grande virada para o terreiro, a leste)
  { const dx = -18, dz = -14, w = 12, d = 16, [x, z] = L(dx, dz), y = piso(dx, dz, w, d), hp = 5.2;
    kit.add(box(w, hp + 3, d), M.vermelho, x, y - 3 + (hp + 3) / 2, z);
    kit.add(empena(w, d - 0.02, 3.6), M.vermelho, x, y + hp, z);
    telhado(kit, M.zinco, x, y + hp, z, w + 0.6, d, 3.6);
    kit.add(box(0.12, 4.2, 4.4), M.escuro, x + w / 2 + 0.03, y + 2.1, z); // vão da porta
    for (const s of [-1, 1]) kit.add(box(0.1, 5.6, 0.22), M.branco, x + w / 2 + 0.1, y + 2.1, z, 0, 0, s * 0.81); // X branco
    kit.add(box(0.1, 0.22, 4.6), M.branco, x + w / 2 + 0.1, y + 4.25, z); kit.add(box(0.1, 0.22, 4.6), M.branco, x + w / 2 + 0.1, y + 0.05, z);
    kit.add(box(0.12, 1.4, 1.6), M.escuro, x + w / 2 + 0.03, y + hp + 1.1, z); // portinhola do feno
    for (const s of [-1, 1]) kit.add(box(0.14, hp, 0.25), M.branco, x + w / 2 + 0.05, y + hp / 2, z + s * (d / 2 - 0.1)); // cantos
    col(dx, dz, w, d, y + hp + 3.6);
    // fardos de feno
    const fardo = new THREE.CylinderGeometry(0.62, 0.62, 1.2, 12);
    for (const [fx, fz, fy] of [[8, -5, 0], [8, -3.6, 0], [8, -4.3, 1.15], [9.5, 2, 0]]) { const [bx, bz] = L(dx + fx, dz + fz); kit.add(fardo, M.palha, bx, terrainH(bx, bz) + 0.62 + fy, bz, 0, Math.PI / 2); }
  }
  // SILO
  { const dx = -28, dz = -4, [x, z] = L(dx, dz), y = piso(dx, dz, 5, 5);
    kit.add(new THREE.CylinderGeometry(2.6, 2.6, 14, 18, 1, true), M.silo, x, y - 3 + 7, z);
    kit.add(new THREE.SphereGeometry(2.65, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.silo, x, y + 11, z);
    col(dx, dz, 4.6, 4.6, y + 13.6); }
  // CASA da fazenda
  { const dx = 14, dz = -24, w = 8, d = 6, [x, z] = L(dx, dz), y = piso(dx, dz, w, d), hp = 3;
    kit.add(box(w, hp + 3, d), M.reboco, x, y - 3 + (hp + 3) / 2, z);
    kit.add(box(w + 0.1, 0.35, d + 0.1), M.branco, x, y + 0.15, z); // rodapé
    kit.add(empena(d, w - 0.02, 1.8), M.reboco, x, y + hp, z, Math.PI / 2);
    telhado(kit, M.telha, x, y + hp, z, d + 0.8, w, 1.8, Math.PI / 2);
    kit.add(box(1.1, 2.1, 0.1), M.escuro, x, y + 1.05, z + d / 2 + 0.03);
    for (const s of [-1, 1]) { kit.add(box(1.2, 1.1, 0.1), M.janela, x + s * 2.6, y + 1.6, z + d / 2 + 0.03); kit.add(box(0.1, 1.1, 1.2), M.janela, x + s * (w / 2 + 0.03), y + 1.6, z); }
    col(dx, dz, w, d, y + hp + 1.8); }
  // GALINHEIRO
  { const dx = 27, dz = -9, [x, z] = L(dx, dz), y = piso(dx, dz, 3, 2.4);
    kit.add(box(3, 2 + 2, 2.4), M.madeira, x, y - 2 + 2, z);
    kit.add(empena(3, 2.4, 0.8), M.madeira, x, y + 2, z);
    telhado(kit, M.zinco, x, y + 2, z, 3.2, 2.4, 0.8);
    kit.add(box(0.5, 0.6, 0.1), M.escuro, x, y + 0.3, z + 1.23);
    kit.add(box(0.4, 0.08, 1.4), M.madeira, x, y + 0.25, z + 1.9, 0, 0, -0.35); // rampa
    col(dx, dz, 3, 2.4, y + 2.8); }
  // CERCAS (pasto e chiqueiro) — porteira aberta no lado leste
  const cerca = (P, porteira) => {
    const x0 = P.dx - P.w / 2, x1 = P.dx + P.w / 2, z0 = P.dz - P.d / 2, z1 = P.dz + P.d / 2;
    const lado = (ax, az, bx, bz, gap) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2.5), ry = Math.atan2(bx - ax, bz - az);
      let ymax = -1e9;
      for (let k = 0; k <= n; k++) {
        const t = k / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t; if (gap && Math.abs(t - 0.5) * len < 2) continue;
        const [x, z] = L(lx, lz), y = terrainH(x, z); ymax = Math.max(ymax, y); kit.add(box(0.14, 1.5, 0.14), M.madeira, x, y + 0.5, z);
        if (k < n && !(gap && Math.abs(t + 0.5 / n - 0.5) * len < 2)) { const [mx, mz] = L(lx + (bx - ax) / n / 2, lz + (bz - az) / n / 2), my = terrainH(mx, mz); for (const hh of [0.55, 1.05]) kit.add(box(0.06, 0.12, len / n + 0.12), M.madeira, mx, my + hh, mz, ry); }
      }
      // colisão fina (deixa a porteira livre)
      const segs = gap ? [[0, 0.5 - 2 / len], [0.5 + 2 / len, 1]] : [[0, 1]];
      for (const [t0, t1] of segs) { const [px0, pz0] = L(ax + (bx - ax) * t0, az + (bz - az) * t0), [px1, pz1] = L(ax + (bx - ax) * t1, az + (bz - az) * t1); addCollider({ x0: Math.min(px0, px1) - 0.12, z0: Math.min(pz0, pz1) - 0.12, x1: Math.max(px0, px1) + 0.12, z1: Math.max(pz0, pz1) + 0.12, h: ymax + 1.2 }); }
    };
    lado(x0, z0, x1, z0); lado(x1, z0, x1, z1, porteira); lado(x1, z1, x0, z1); lado(x0, z1, x0, z0);
  };
  cerca(PASTO, true); cerca(CHIQ, true);
  // cocho e bebedouro no pasto
  { const [x, z] = L(PASTO.dx + 12, PASTO.dz - 8); kit.add(box(2.4, 0.5, 0.8), M.madeira, x, terrainH(x, z) + 0.3, z); }
  { const [x, z] = L(PASTO.dx - 10, PASTO.dz + 6); kit.add(box(0.9, 0.5, 2.4), M.silo, x, terrainH(x, z) + 0.3, z); }
  // lama do chiqueiro
  chao(root, FX0 + CHIQ.dx - CHIQ.w / 2 + 0.3, FZ0 + CHIQ.dz - CHIQ.d / 2 + 0.3, FX0 + CHIQ.dx + CHIQ.w / 2 - 0.3, FZ0 + CHIQ.dz + CHIQ.d / 2 - 0.3, 2, chaoM(terra('#4a3423', 900), { roughness: 0.35 }), 0.09);
  kit.build(root);
  root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.computeBoundingSphere(); });
  G.fazenda = root; G.recompilar?.(); G.recoletarEstaticos?.();
}

// ---------------------------------------------------------------- bichos (porco, galinha e ovelha novos; vaca e cavalo do jogo)
KINDS.porco ??= { hp: 60, speed: 0.9, run: 5, radius: 0.45, hostile: false, animal: true, qa: 'faz_porco', timid: 6 };
KINDS.galinha ??= { hp: 10, speed: 0.7, run: 4, radius: 0.22, hostile: false, animal: true, qa: 'faz_galinha', timid: 4 };
KINDS.ovelha ??= { hp: 70, speed: 0.8, run: 5.5, radius: 0.6, hostile: false, animal: true, qa: 'faz_ovelha', timid: 7 };
Object.assign(QA_SIZE, { faz_porco: 0.75, faz_galinha: 0.45, faz_ovelha: 1.05 }); // altura até o topo (m)
// cada autor nomeia as animações de um jeito: renomeia para "Walk"/"Idle" (o models.js procura por esses nomes)
function prepararClipes(k, g) {
  const c = g.animations?.[0]; if (!c) return;
  const walk = c.clone(); walk.name = 'Walk';
  const idle = k === 'faz_porco' ? THREE.AnimationUtils.subclip(c, 'Idle', 0, 1, 30) : Object.assign(c.clone(), { name: 'Idle' }); // porco só tem andar: parado = 1º quadro
  g.animations = [walk, idle];
}
// a cabeça é a ponta mais alta do bicho: descobre para que lado ele está virado (o jogo anda para +Z)
function giroFrente(obj) {
  obj.updateMatrixWorld(true); const v = new THREE.Vector3(), pts = []; const b = new THREE.Box3();
  obj.traverse(o => { if (!o.isMesh || !o.geometry?.attributes?.position) return; o.skeleton?.update(); const n = o.geometry.attributes.position.count, s = Math.max(1, Math.floor(n / 1500));
    for (let i = 0; i < n; i += s) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); pts.push(v.x, v.y, v.z); b.expandByPoint(v); } });
  const sz = b.getSize(v), eixo = sz.x > sz.z ? 0 : 2, lo = b.min.getComponent(eixo), hi = b.max.getComponent(eixo), Lg = hi - lo;
  let yF = -1e9, yB = -1e9;
  for (let i = 0; i < pts.length; i += 3) { const a = pts[i + eixo], y = pts[i + 1]; if (a > hi - Lg * 0.25) yF = Math.max(yF, y); else if (a < lo + Lg * 0.25) yB = Math.max(yB, y); }
  const frente = yF >= yB; return eixo === 2 ? (frente ? 0 : Math.PI) : (frente ? -Math.PI / 2 : Math.PI / 2);
}
const MODELOS = { faz_porco: 'porco', faz_galinha: 'galinha', faz_ovelha: 'ovelha' };
let bichosProntos = false, pedidos = false;
function carregarBichos() {
  pedidos = true;
  Promise.all(Object.entries(MODELOS).map(([k, f]) => loadGLTF('qa_' + k, BASE + f + '.glb').then(g => {
    if (!g) return; prepararClipes(k, g);
    if (QA_YAW[k] == null) { try { QA_YAW[k] = giroFrente(g.scene); } catch { QA_YAW[k] = 0; } }
  }))).then(() => { bichosProntos = true; });
}
const meus = new Set();
function pop() {
  const P = G.player, p = P.inCar ? P.inCar.pos : P.pos; if (!p || G.interior) return;
  for (const a of meus) if (a.dead && a.deadT > 20 || !G.actors.includes(a)) meus.delete(a);
  if (Math.hypot(p.x - FX0, p.z - FZ0) > 150) return;
  const n = k => { let c = 0; for (const a of meus) if (a.kind === k && !a.dead) c++; return c; };
  const [px, pz] = L(PASTO.dx, PASTO.dz), [cx, cz] = L(CHIQ.dx, CHIQ.dz), [gx, gz] = L(24, -5);
  const pasto = { x: px, z: pz, r: 10 }, chiq = { x: cx, z: cz, r: 4.5 }, terreiro = { x: gx, z: gz, r: 7 };
  const quer = [
    ['vaca', 3, pasto, hasQA('cow')], ['cavalo', 2, pasto, hasQA('horse')], ['ovelha', 3, pasto, bichosProntos && hasQA('faz_ovelha')],
    ['porco', 3, chiq, bichosProntos && hasQA('faz_porco')], ['galinha', 5, terreiro, bichosProntos && hasQA('faz_galinha')],
  ];
  for (const [k, max, home, ok] of quer) {
    if (!ok || n(k) >= max) continue;
    const a = spawnActor(k, home.x + rand(-home.r, home.r) * 0.8, home.z + rand(-home.r, home.r) * 0.8); a.home = home; a.fazenda = true; meus.add(a);
    return; // 1 por rodada (sem travar)
  }
}

// ---------------------------------------------------------------- liga tudo
let tIni = 4, popT = 0, visT = 0;
onFrame(dt => {
  if (!G.started || !G.world) return;
  if (!root) { if ((tIni -= dt) > 0) return; try { construir(); } catch (e) { console.warn('[fazenda]', e); root = root || new THREE.Group(); } }
  const c = G.camera.position;
  if ((visT -= dt) <= 0) { visT = 0.5; root.visible = !G.interior && Math.hypot(c.x - FX0, c.z - FZ0) < 700; if (!pedidos && Math.hypot(c.x - FX0, c.z - FZ0) < 400) carregarBichos(); }
  if ((popT -= dt) <= 0) { popT = 0.4; try { pop(); } catch (e) { console.warn('[fazenda] bichos', e); } }
});
G.irParaFazenda = () => { const P = G.player; const [x, z] = L(36, 5); P.pos.set(x, terrainH(x, z) + 0.5, z); };
