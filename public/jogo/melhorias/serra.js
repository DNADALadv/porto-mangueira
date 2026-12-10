// Battle Boys — SERRA: estrada de terra em zigue-zague que sai da cidade (norte) e sobe até a VILA DA SERRA:
// praça com igreja, boteco, casinhas coloniais coloridas, postes, mirante com vista para a cidade, pastos com
// cavalos, vacas e alpacas, cachorros e gatos na vila, raposas no mato e lobos à noite. Na cidade aparecem cães e gatos de rua.
import { G, THREE, mergeGeometries, loadGLTF, rand, pick } from '../engine.js';
import { terrainH, addCollider, VILA, SERRA_ROAD, serraRoad, HALF, randomSidewalkPoint } from '../world.js';
import { spawnActor } from '../actors.js';
import { onFrame } from './fx.js';

// ---------------------------------------------------------------- animais (Quaternius CC0)
const QA = ['alpaca', 'dog', 'cat', 'fox', 'wolf'];
// [battle] cavalo, vaca, alce, urso, corça, burro e T-rex realistas (Sketchfab CC BY) — o resto continua Quaternius
const REAIS = { horse: 'cavalo', cow: 'vaca', alce: 'alce', urso: 'urso', corca: 'corca', burro: 'burro', trex: 'trex' };
let qaReady = false;
Promise.all([...QA.map(k => loadGLTF('qa_' + k, `assets/animais/${k}.glb`)), ...Object.entries(REAIS).map(([k, f]) => loadGLTF('qa_' + k, `assets/novos/${f}.glb`))]).then(() => { qaReady = true; });

// ---------------------------------------------------------------- texturas desenhadas
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(...repeat); return t;
}
const dirtTex = () => canvasTex(256, 512, (x, w, h) => {
  x.fillStyle = '#8a7152'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 4000; i++) { const v = 90 + Math.random() * 80; x.fillStyle = `rgba(${v},${v * 0.82},${v * 0.6},${Math.random() * 0.5})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  for (const cx of [0.3, 0.7]) { const g = x.createLinearGradient(w * (cx - 0.08), 0, w * (cx + 0.08), 0); g.addColorStop(0, 'rgba(60,45,30,0)'); g.addColorStop(0.5, 'rgba(60,45,30,.45)'); g.addColorStop(1, 'rgba(60,45,30,0)'); x.fillStyle = g; x.fillRect(w * (cx - 0.08), 0, w * 0.16, h); } // trilhas dos pneus
  const e = x.createLinearGradient(0, 0, w, 0); e.addColorStop(0, 'rgba(70,95,45,.85)'); e.addColorStop(0.1, 'rgba(70,95,45,0)'); e.addColorStop(0.9, 'rgba(70,95,45,0)'); e.addColorStop(1, 'rgba(70,95,45,.85)'); x.fillStyle = e; x.fillRect(0, 0, w, h); // mato nas bordas
});
const tileTex = () => canvasTex(256, 256, (x, w, h) => { // telhado de telha colonial
  x.fillStyle = '#a44a32'; x.fillRect(0, 0, w, h);
  for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) { const v = Math.random() * 30 - 15; x.fillStyle = `rgb(${170 + v},${78 + v * 0.6},${52 + v * 0.4})`; x.beginPath(); x.ellipse(c * 32 + (r % 2) * 16 + 16, r * 16 + 8, 15, 9, 0, 0, Math.PI); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(c * 32 + (r % 2) * 16, r * 16 + 15, 32, 1.5); }
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(40,30,20,${Math.random() * 0.15})`; x.fillRect(Math.random() * w, Math.random() * h, 8, 8); } // limo
});
const wallTex = () => canvasTex(256, 256, (x, w, h) => { // reboco caiado gasto (multiplica a cor da casa)
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) { const v = 200 + Math.random() * 55; x.fillStyle = `rgba(${v},${v},${v - 8},.35)`; x.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 4); }
  const g = x.createLinearGradient(0, h * 0.75, 0, h); g.addColorStop(0, 'rgba(120,100,80,0)'); g.addColorStop(1, 'rgba(120,100,80,.45)'); x.fillStyle = g; x.fillRect(0, 0, w, h); // barro subindo na parede
});
function signTex(text, bg, fg) {
  return canvasTex(512, 128, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = fg; x.font = '900 58px "Segoe UI", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 3); });
}

// ---------------------------------------------------------------- juntar peças por material (poucos desenhos = leve no Iris Xe)
class Kit {
  constructor() { this.by = new Map(); }
  add(geo, mat, x, y, z, ry = 0, rx = 0) {
    const g = geo.clone(); const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m); if (g.index) { const n = g.toNonIndexed(); g.dispose(); this.push(n, mat); } else this.push(g, mat);
  }
  push(g, mat) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!this.by.has(mat)) this.by.set(mat, []); this.by.get(mat).push(g); }
  build(parent, shadow = true) {
    for (const [mat, list] of this.by) { const geo = mergeGeometries(list); if (!geo) continue; const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); }
  }
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const box = (w, h, d) => BOX.clone().scale(w, h, d);
function prism(w, d, h) { // telhado de duas águas (cumeeira ao longo de z)
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  return g;
}

// ---------------------------------------------------------------- estrada de terra (fita que acompanha o chão)
function buildRoad(root) {
  const pts = []; const W = 4.8;
  for (let i = 0; i < SERRA_ROAD.length - 1; i++) {
    const [ax, az] = SERRA_ROAD[i], [bx, bz] = SERRA_ROAD[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2);
    for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  pts.push(SERRA_ROAD[SERRA_ROAD.length - 1]);
  // curvas suaves: média móvel dos pontos (o zigue-zague vira curva)
  const sm = pts.map((p, i) => { let sx = 0, sz = 0, c = 0; for (let j = Math.max(0, i - 4); j <= Math.min(pts.length - 1, i + 4); j++) { sx += pts[j][0]; sz += pts[j][1]; c++; } return [sx / c, sz / c]; });
  const pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i < sm.length; i++) {
    const [x, z] = sm[i], [nx, nz] = sm[Math.min(sm.length - 1, i + 1)], [px, pz] = sm[Math.max(0, i - 1)];
    let dx = nx - px, dz = nz - pz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    if (i) acc += Math.hypot(x - sm[i - 1][0], z - sm[i - 1][1]);
    for (const s of [-1, 1]) { const vx = x + dz * W * s, vz = z - dx * W * s; pos.push(vx, terrainH(vx, vz) + 0.06, vz); uv.push(s < 0 ? 0 : 1, acc / 9); }
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // as normais podem sair viradas para baixo dependendo do sentido: força para cima
  const nr = g.attributes.normal; let down = 0; for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) down++;
  if (down > nr.count / 2) { g.setIndex(idx.map((v, i) => i % 3 === 1 ? idx[i + 1] : i % 3 === 2 ? idx[i - 1] : v)); g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: dirtTex(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; root.add(m);
  // placa na entrada
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshStandardMaterial({ map: signTex('↑ VILA DA SERRA', '#1f5a2c', '#ffffff'), roughness: 0.6, side: THREE.DoubleSide }));
  const [sx, sz] = SERRA_ROAD[0]; sign.position.set(sx + 7, terrainH(sx + 7, sz - 4) + 2.6, sz - 4); root.add(sign);
  const post = new THREE.Mesh(box(0.12, 2.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x5b4632 })); post.position.set(sx + 7, terrainH(sx + 7, sz - 4) + 1.1, sz - 4.05); root.add(post);
}

// ---------------------------------------------------------------- vila
const COLORS = [0xf4efe1, 0xf2c94c, 0x7fb3e0, 0xe8a0b4, 0x9fd3a6, 0xf6a96b, 0xffffff, 0xd9c2f0];
function buildVila(root) {
  const H = VILA.h, cx = VILA.x, cz = VILA.z, kit = new Kit();
  const wallT = wallTex(), tileT = tileTex();
  const roofM = new THREE.MeshStandardMaterial({ map: tileT, roughness: 0.8 });
  const frameM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.15, metalness: 0.4, emissive: 0xffc070, emissiveIntensity: 0 });
  const doorM = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.7 });
  const woodM = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 });
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.95 });
  const wallMats = new Map(); const wallM = c => { if (!wallMats.has(c)) wallMats.set(c, new THREE.MeshStandardMaterial({ color: c, map: wallT, roughness: 0.9 })); return wallMats.get(c); };
  G.vilaGlass = glassM; // acende as janelas à noite
  // chão da praça (pedra portuguesa)
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(15, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#e8e2d4'; x.fillRect(0, 0, w, h); x.strokeStyle = '#2b2b2b'; x.lineWidth = 9; for (let i = -4; i < 8; i++) { x.beginPath(); for (let t = 0; t <= w; t += 8) x.lineTo(t, i * 40 + Math.sin(t / 30) * 18); x.stroke(); } for (let i = 0; i < 2000; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; x.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, [4, 4]), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
  plaza.position.set(cx, H + 0.05, cz); plaza.receiveShadow = true; root.add(plaza);

  // casa: paredes, telhado, porta, janelas com moldura branca, barrado colorido
  const house = (x, z, w, d, h, color, face) => { // face: direção da frente (0 = +z, 1 = +x, 2 = -z, 3 = -x)
    const ry = face * Math.PI / 2, rot = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
    kit.add(box(w, h, d), wallM(color), x, H + h / 2, z, ry);
    kit.add(box(w + 0.05, 0.6, d + 0.05), stoneM, x, H + 0.3, z, ry); // barrado de pedra
    kit.add(prism(w + 0.8, d + 0.8, h * 0.45), roofM, x, H + h, z, ry);
    const [dx, dz] = rot(w * 0.18, d / 2 + 0.03); kit.add(box(1.1, 2.2, 0.08), doorM, dx, H + 1.1, dz, ry);
    const [fx, fz] = rot(w * 0.18, d / 2 + 0.06); kit.add(box(1.35, 2.45, 0.05), frameM, fx, H + 1.2, fz, ry);
    for (const lx of [-w * 0.25]) { const [wx, wz] = rot(lx, d / 2 + 0.03); kit.add(box(1.1, 1.2, 0.06), glassM, wx, H + 1.7, wz, ry); const [ox, oz] = rot(lx, d / 2 + 0.05); kit.add(box(1.35, 1.45, 0.04), frameM, ox, H + 1.7, oz, ry); }
    for (const s of [-1, 1]) { const [wx, wz] = rot(s * (w / 2 + 0.03), 0); kit.add(box(0.06, 1.1, 1.0), glassM, wx, H + 1.7, wz, ry); }
    // colisão (casas alinhadas aos eixos)
    const hw = (face % 2 ? d : w) / 2, hd = (face % 2 ? w : d) / 2; addCollider({ x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd, h: H + h });
  };
  // anel de casas em volta da praça, de frente para ela (a entrada da estrada fica livre ao sul)
  // dois anéis de casas (o de dentro com sobrados), viradas para a praça; sul livre (estrada e mirante)
  const PAST = [[cx - 66, cz + 12, 30, 26], [cx + 68, cz - 20, 30, 30], [cx - 34, cz - 70, 34, 18]];
  const inPast = (x, z, m = 5) => PAST.some(([px, pz, w, d]) => Math.abs(x - px) < w / 2 + m && Math.abs(z - pz) < d / 2 + m);
  const taken = [];
  for (const [R, n, tall] of [[27, 18, true], [43, 26, false], [58, 30, false]]) for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + (R === 43 ? 0.12 : 0); if (Math.sin(a) > 0.72) continue;
    if (Math.sin(a) < -0.86 && R < 50) continue; // igreja
    if (Math.cos(a) > 0.86 && R < 50) continue;  // boteco
    const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, vx = cx - x, vz = cz - z, face = Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 1 : 3) : (vz > 0 ? 0 : 2);
    const w = rand(7, 9.5), d = rand(6, 7.5); if (inPast(x, z) || taken.some(t => Math.abs(t[0] - x) < (w + t[2]) / 2 + 0.6 && Math.abs(t[1] - z) < (d + t[3]) / 2 + 0.6)) continue;
    taken.push([x, z, face % 2 ? d : w, face % 2 ? w : d]);
    house(x, z, w, d, tall && Math.random() < 0.6 ? rand(6.2, 7) : rand(3.8, 4.6), pick(COLORS), face);
  }
  // árvores (mangueiras/ipês) entre as casas e na praça
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }), leafMs = [0x3f6f2a, 0x4d7f30, 0x355f24].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true })), ipeM = new THREE.MeshStandardMaterial({ color: 0xe8b828, roughness: 0.8, flatShading: true });
  const leaf = new THREE.IcosahedronGeometry(1, 0);
  for (let k = 0; k < 46; k++) {
    const a = rand(0, 6.28), R = k < 8 ? rand(11, 14) : rand(20, 72), x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
    if (taken.some(t => Math.abs(t[0] - x) < t[2] / 2 + 2 && Math.abs(t[1] - z) < t[3] / 2 + 2) || Math.hypot(x - cx, z - (cz - 34)) < 14 || serraRoad(x, z).d < 6 || inPast(x, z, 1)) continue;
    const y = terrainH(x, z), s = rand(0.8, 1.4), lm = k % 9 === 0 ? ipeM : pick(leafMs);
    kit.add(new THREE.CylinderGeometry(0.18 * s, 0.28 * s, 3 * s, 7), trunkM, x, y + 1.5 * s, z);
    for (let j = 0; j < 3; j++) kit.add(leaf.clone().scale(1.9 * s, 1.5 * s, 1.9 * s), lm, x + rand(-0.9, 0.9) * s, y + (3.3 + j * 0.6) * s, z + rand(-0.9, 0.9) * s, rand(0, 6));
    addCollider({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, h: y + 3, tree: true });
  }
  // igreja ao norte da praça
  const igx = cx, igz = cz - 34, wM = wallM(0xfbfaf5);
  kit.add(box(10, 8, 16), wM, igx, H + 4, igz); kit.add(prism(11, 17, 4.2), roofM, igx, H + 8, igz);
  kit.add(box(4, 15, 4), wM, igx, H + 7.5, igz + 9); kit.add(new THREE.ConeGeometry(3, 4, 4).rotateY(Math.PI / 4), roofM, igx, H + 17, igz + 9);
  kit.add(box(0.25, 2.2, 0.25), frameM, igx, H + 20, igz + 9); kit.add(box(1.3, 0.25, 0.25), frameM, igx, H + 20.4, igz + 9); // cruz
  kit.add(box(2.2, 3.6, 0.1), doorM, igx, H + 1.8, igz + 11.05); kit.add(box(2.6, 4, 0.06), new THREE.MeshStandardMaterial({ color: 0x2f5fa8 }), igx, H + 2, igz + 11.08);
  kit.add(new THREE.CircleGeometry(0.9, 20), glassM, igx, H + 11, igz + 11.03);
  for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) kit.add(box(0.06, 2.6, 1.1), glassM, igx + s * 5.03, H + 4.5, igz + k * 4.5);
  addCollider({ x0: igx - 5, z0: igz - 8, x1: igx + 5, z1: igz + 8, h: H + 8 }); addCollider({ x0: igx - 2, z0: igz + 7, x1: igx + 2, z1: igz + 11, h: H + 15 });
  // boteco a leste da praça com placa, mesas e guarda-sóis
  const bx = cx + 24, bz = cz + 6;
  house(bx + 5, bz, 9, 7, 4, 0xf2c94c, 3);
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.2), new THREE.MeshStandardMaterial({ map: signTex('BOTECO DA SERRA', '#b3141a', '#ffd60a'), roughness: 0.5 }));
  bs.position.set(bx + 0.4, H + 3.4, bz); bs.rotation.y = -Math.PI / 2; root.add(bs);
  const redM = new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.6 }), yelM = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.6 });
  for (let k = 0; k < 3; k++) {
    const tx = bx - 3, tz = bz - 4 + k * 4;
    kit.add(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 16), redM, tx, H + 0.75, tz); kit.add(box(0.06, 0.75, 0.06), redM, tx, H + 0.37, tz);
    for (const s of [-1, 1]) { kit.add(box(0.45, 0.05, 0.45), yelM, tx + s * 0.8, H + 0.45, tz); kit.add(box(0.45, 0.5, 0.05), yelM, tx + s * 0.8 + s * 0.2, H + 0.7, tz, Math.PI / 2); }
    kit.add(new THREE.ConeGeometry(1.4, 0.5, 12, 1, true), k % 2 ? redM : yelM, tx, H + 2.4, tz); kit.add(box(0.04, 2.2, 0.04), frameM, tx, H + 1.3, tz);
  }
  // chafariz no meio da praça
  kit.add(new THREE.CylinderGeometry(3, 3.2, 0.7, 24), stoneM, cx, H + 0.35, cz); kit.add(new THREE.CylinderGeometry(0.5, 0.7, 2, 12), stoneM, cx, H + 1.2, cz);
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.75, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a6f8a, roughness: 0.05, metalness: 0.3 })); water.position.set(cx, H + 0.62, cz); root.add(water);
  addCollider({ x0: cx - 2.6, z0: cz - 2.6, x1: cx + 2.6, z1: cz + 2.6, h: H + 0.7 });
  // bancos em volta
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.3; kit.add(box(2, 0.12, 0.5), woodM, cx + Math.cos(a) * 9, H + 0.5, cz + Math.sin(a) * 9, -a + Math.PI / 2); kit.add(box(1.8, 0.45, 0.3), stoneM, cx + Math.cos(a) * 9, H + 0.22, cz + Math.sin(a) * 9, -a + Math.PI / 2); }
  // postes coloniais (bulbo aceso à noite) + 2 luzes de verdade na praça
  const bulbM = new THREE.MeshBasicMaterial({ color: 0x333333, toneMapped: false }); G.vilaBulb = bulbM;
  const blackM = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5, metalness: 0.6 });
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, x = cx + Math.cos(a) * 25, z = cz + Math.sin(a) * 25; kit.add(new THREE.CylinderGeometry(0.07, 0.1, 3.6, 8), blackM, x, H + 1.8, z); kit.add(box(0.4, 0.5, 0.4), bulbM, x, H + 3.75, z); kit.add(new THREE.ConeGeometry(0.35, 0.3, 4).rotateY(Math.PI / 4), blackM, x, H + 4.15, z); }
  G.vilaLights = [0, 1].map(i => { const l = new THREE.PointLight(0xffc27a, 0, 38, 1.6); l.position.set(cx + (i ? 10 : -10), H + 4, cz + 3); root.add(l); return l; });
  // MIRANTE ao sul: deck de madeira com guarda-corpo, de frente para a cidade
  const mx = cx + 28, mz = cz + 62;
  kit.add(box(12, 0.25, 5), woodM, mx, H + 0.12, mz);
  for (let k = -6; k <= 6; k += 1.5) kit.add(box(0.1, 1.1, 0.1), woodM, mx + k, H + 0.65, mz + 2.4);
  kit.add(box(12.2, 0.1, 0.12), woodM, mx, H + 1.2, mz + 2.4);
  const ms = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshStandardMaterial({ map: signTex('MIRANTE', '#3d2b1f', '#ffe7b0'), roughness: 0.6 }));
  ms.position.set(mx, H + 2.1, mz - 2.4); root.add(ms); kit.add(box(0.12, 2, 0.12), woodM, mx, H + 1, mz - 2.45);
  // PASTOS com cerca de madeira
  G.vilaPastos = [];
  for (const [px, pz, w, d] of PAST) {
    G.vilaPastos.push({ x: px, z: pz, r: Math.min(w, d) / 2 - 3 });
    const fence = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 3); for (let k = 0; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n; kit.add(box(0.14, 1.3, 0.14), woodM, x, terrainH(x, z) + 0.6, z); } for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * (k + 0.5) / n, z = z0 + (z1 - z0) * (k + 0.5) / n, y = terrainH(x, z), ry = Math.atan2(x1 - x0, z1 - z0); for (const yy of [0.55, 1.05]) kit.add(box(0.06, 0.1, L / n + 0.1), woodM, x, y + yy, z, ry); } };
    fence(px - w / 2, pz - d / 2, px + w / 2, pz - d / 2); fence(px + w / 2, pz - d / 2, px + w / 2, pz + d / 2); fence(px + w / 2, pz + d / 2, px - w / 2, pz + d / 2); fence(px - w / 2, pz + d / 2, px - w / 2, pz - d / 2);
    kit.add(box(2.4, 0.5, 0.8), woodM, px + w / 2 - 2, terrainH(px + w / 2 - 2, pz) + 0.3, pz); // cocho
  }
  kit.build(root);
}

// ---------------------------------------------------------------- moradores e bichos (aparecem quando o jogador chega perto)
const mine = new Set();
const alive = () => { for (const a of mine) if (a.dead && a.deadT > 20 || !G.actors.includes(a)) mine.delete(a); return [...mine]; };
let orc = 0; // [battle] no máximo 1 criatura nova por rodada (antes nasciam 8-10 juntas = travada)
function add(kind, x, z, home, opts) { if (orc <= 0) return null; orc--; const a = spawnActor(kind, x, z, opts); a.home = home; a.serra = true; mine.add(a); return a; }
let spawnT = 0;
function populate() {
  orc = 1;
  const P = G.player, p = P.inCar ? P.inCar.pos : P.pos; if (!p || G.interior) return;
  alive(); const count = k => { let n = 0; for (const a of mine) if (a.kind === k && !a.dead) n++; return n; }; // conta ao vivo (lista antiga = laço infinito)
  const dv = Math.hypot(p.x - VILA.x, p.z - VILA.z);
  if (qaReady && dv < 140) { // [battle] antes 200: nasciam a até 285 m e o main.js apagava a 230 m (nasce/some sem parar)
    const [p1, p2, p3] = G.vilaPastos || [];
    if (p1) if (count('vaca') < 4) add('vaca', p1.x + rand(-6, 6), p1.z + rand(-6, 6), p1);
    if (p2) if (count('cavalo') < 3) add('cavalo', p2.x + rand(-6, 6), p2.z + rand(-6, 6), p2);
    if (p3) if (count('burro') < 3) add('burro', p3.x + rand(-6, 6), p3.z + rand(-4, 4), p3);
    if (count('cachorro') < 2) add('cachorro', VILA.x + rand(-15, 15), VILA.z + rand(-15, 15), { x: VILA.x, z: VILA.z, r: 30 });
    if (count('gato') < 2) add('gato', VILA.x + rand(-20, 20), VILA.z + rand(-20, 20), { x: VILA.x, z: VILA.z, r: 34 });
  }
  if (dv < 140) if ([...mine].filter(a => a.kind === 'civil' && !a.dead).length < 8) add('civil', VILA.x + rand(-18, 18), VILA.z + rand(-18, 18), { x: VILA.x, z: VILA.z, r: 26 });
  // mato (fora da cidade): raposas sempre, lobos em bando à noite
  const city = Math.abs(p.x) < HALF + 30 && p.z > -HALF - 30 && p.z < HALF + 20;
  if (qaReady && !city && dv > 120) {
    const away = () => { for (let k = 0; k < 10; k++) { const a = rand(0, 6.28), r = rand(45, 90), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (Math.abs(x) > HALF + 20 || z < -HALF - 20) return { x, z }; } return null; };
    if (count('raposa') < 2) { const q = away(); if (q) add('raposa', q.x, q.z, { x: q.x, z: q.z, r: 30 }); }
    // [battle] bichos soltos na mata: manada de alces e corças, urso de vez em quando
    if (count('alce') + count('corca') < 5) { const q = away(); if (q) { const n = 2 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) add(Math.random() < 0.45 ? 'alce' : 'corca', q.x + rand(-6, 6), q.z + rand(-6, 6), { x: q.x, z: q.z, r: 35 }); } }
    if (count('urso') < 1 && Math.random() < 0.25) { const q = away(); if (q) add('urso', q.x, q.z, { x: q.x, z: q.z, r: 30 }); }
    if (G.night > 0.6 && count('lobo') < 3 && G.settings?.monstrosHorario !== 'nunca') { const q = away(); if (q) for (let k = 0; k < 3; k++) add('lobo', q.x + rand(-4, 4), q.z + rand(-4, 4), { x: q.x, z: q.z, r: 40 }); }
  }
  // cidade: cães e gatos de rua pelas calçadas
  if (qaReady && city && count('cachorro') + count('gato') < 3 && Math.random() < 0.3) {
    const q = randomSidewalkPoint(p, 90); if (q && Math.hypot(q.x - p.x, q.z - p.z) > 30) add(Math.random() < 0.6 ? 'cachorro' : 'gato', q.x, q.z, { x: q.x, z: q.z, r: 18 });
  }
}

// ---------------------------------------------------------------- liga tudo
let built = false;
onFrame(dt => {
  if (!built && G.world && G.scene) {
    built = true;
    try { const root = new THREE.Group(); root.name = 'serra'; G.scene.add(root); buildRoad(root); buildVila(root); G.serra = root; G.recompilar?.(); G.recoletarEstaticos?.(); } catch (e) { console.warn('[serra]', e); }
  }
  if ((spawnT -= dt) <= 0) { spawnT = 0.35; try { populate(); } catch (e) { console.warn('[serra] bichos', e); } }
  // noite: janelas e postes da vila acendem
  const n = G.night || 0;
  if (G.vilaGlass) G.vilaGlass.emissiveIntensity = n * 0.9;
  if (G.vilaBulb) G.vilaBulb.color.setRGB(0.2 + n * 2.4, 0.18 + n * 1.8, 0.12 + n * 0.9);
  if (G.vilaLights) { const pp = G.player?.pos, near = pp && Math.hypot(pp.x - VILA.x, pp.z - VILA.z) < 250; for (const l of G.vilaLights) { const on = near && n > 0.35; l.intensity = on ? n * 60 : 0; } /* [battle] só a força muda (trocar o nº de luzes recompilava tudo) */ }
});
// tecla K? não — marcar a vila no radar pelo mapa (M) já funciona clicando; deixa um atalho para testes
G.irParaVila = () => { const P = G.player; P.pos.set(VILA.x + 28, VILA.h, VILA.z + 50); };
