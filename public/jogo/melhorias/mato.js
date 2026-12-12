// Battle Boys — MATO DA FLORESTA (do projeto da Unity: Mato.cs). Samambaias, troncos caídos, tocos e galhos secos no chão
// da mata, SÓ PERTO DA CÂMERA (raio ~60 m): uma grade de células sorteadas sempre do mesmo jeito (mesma posição para
// todos), montada de novo quando a câmera anda 8 m. Um desenho (InstancedMesh) por peça de modelo: ~6 desenhos no total.
// Modelos Poly Haven (CC0): fern_02, dead_tree_trunk, tree_stump_01, dry_branches_medium_01 → assets/unity/mato/.
// Desligado no celular / modo leve. Console: G.mato.raio = 45 • G.mato.ligado = false
import { G, THREE, loadGLTF, ASSETS } from '../engine.js';
import { HALF, terrainH, semMata, serraRoad, VILA } from '../world.js';
import { onFrame } from './fx.js';
import { leve, quandoIniciar, juntarModelo, caixaModelo } from './kitlugares.js';

const PECAS = {
  samambaia: { arq: 'fern_02', max: 700, prob: 0.85, por: 3, esc: [0.8, 1.4], sombra: false },
  tronco: { arq: 'dead_tree_trunk', max: 40, prob: 0.035, por: 1, esc: [0.8, 1.2], sombra: true, deitar: true },
  toco: { arq: 'tree_stump_01', max: 60, prob: 0.05, por: 1, esc: [0.7, 1.2], sombra: true },
  galhos: { arq: 'dry_branches_medium_01', max: 120, prob: 0.12, por: 1, esc: [0.7, 1.3], sombra: false },
};
const CEL = 6;
export const MATO = { raio: 60, ligado: true, pronto: false };
G.mato = MATO;

// a mesma clareira da floresta do world.js (onde não tem árvore, também não tem mato)
function noise2(x, z) { return (Math.sin(x * 0.0071 + 1.3) * Math.cos(z * 0.0063 - 0.7) * 0.5 + Math.sin(x * 0.019 + z * 0.013 + 2.1) * 0.25 + Math.sin(x * 0.043 - z * 0.037 + 0.4) * 0.15 + Math.cos(x * 0.091 + z * 0.083) * 0.1) * 0.5 + 0.5; }
function eMata(x, z) {
  if (Math.abs(x) < HALF + 32 && z > -HALF - 32 && z < HALF + 20) return false;
  if (z > HALF + 8) return false; // praia
  const h = terrainH(x, z); if (h > 170 || h < 0.8) return false;
  if (semMata(x, z, 3)) return false;
  if (z < -HALF && (serraRoad(x, z).d < 9 || Math.hypot(x - VILA.x, z - VILA.z) < VILA.r + 8)) return false;
  return noise2(x * 1.7 + 50, z * 1.7) >= 0.33;
}
// sorteio fixo por célula
const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const T = {}; // por peça: { ims: [InstancedMesh], n }
async function carregar() {
  for (const [k, P] of Object.entries(PECAS)) {
    const g = ASSETS.gltf['mato_' + k] || await loadGLTF('mato_' + k, '/jogo/assets/unity/mato/' + P.arq + '.glb'); if (!g) continue;
    const box = caixaModelo(g.scene), c = box.getCenter(new THREE.Vector3());
    const norm = new THREE.Matrix4().makeTranslation(-c.x, -box.min.y - 0.05, -c.z);
    const pecas = juntarModelo(g.scene, norm);
    T[k] = { ims: pecas.map(p => { if (p.mat.map) p.mat.alphaTest = Math.max(p.mat.alphaTest || 0, 0.45); const im = new THREE.InstancedMesh(p.geo, p.mat, P.max); im.count = 0; im.castShadow = P.sombra; im.receiveShadow = true; im.frustumCulled = false; im.name = 'mato_' + k; G.scene.add(im); return im; }), n: 0, len: box.getSize(new THREE.Vector3()) };
  }
  MATO.pronto = true;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let ultimo = null;
function montarPerto(cx, cz) {
  for (const t of Object.values(T)) t.n = 0;
  const R = MATO.raio, i0 = Math.floor((cx - R) / CEL), i1 = Math.floor((cx + R) / CEL), j0 = Math.floor((cz - R) / CEL), j1 = Math.floor((cz + R) / CEL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const mx = (i + 0.5) * CEL, mz = (j + 0.5) * CEL; if ((mx - cx) ** 2 + (mz - cz) ** 2 > R * R) continue;
    if (!eMata(mx, mz)) continue;
    let k2 = 0;
    for (const [k, P] of Object.entries(PECAS)) {
      const t = T[k]; if (!t) continue;
      if (hash(i, j, ++k2 * 31) > P.prob) continue;
      for (let r = 0; r < P.por; r++) {
        if (t.n >= PECAS[k].max) break;
        const x = i * CEL + hash(i, j, k2 * 97 + r * 7 + 1) * CEL, z = j * CEL + hash(i, j, k2 * 97 + r * 7 + 2) * CEL;
        if (P.por > 1 && hash(i, j, k2 * 97 + r * 7 + 5) > 0.7) continue;
        const y = terrainH(x, z), yaw = hash(i, j, k2 * 97 + r * 7 + 3) * 6.283, e = P.esc[0] + hash(i, j, k2 * 97 + r * 7 + 4) * (P.esc[1] - P.esc[0]);
        // inclina com o morro (pela diferença de altura)
        const dx = terrainH(x + 1, z) - terrainH(x - 1, z), dz = terrainH(x, z + 1) - terrainH(x, z - 1);
        _e.set(Math.atan(dz / 2) * 0.8, yaw, -Math.atan(dx / 2) * 0.8, 'YXZ'); _q.setFromEuler(_e);
        _m.compose(_p.set(x, y - (P.deitar ? 0.12 : 0.02), z), _q, _s.setScalar(e));
        for (const im of t.ims) im.setMatrixAt(t.n, _m);
        t.n++;
      }
    }
  }
  for (const t of Object.values(T)) for (const im of t.ims) { im.count = t.n; im.instanceMatrix.needsUpdate = true; }
}

quandoIniciar(() => { if (leve()) return; carregar().catch(e => console.warn('[mato]', e)); }, 8);
let tChk = 0;
onFrame(dt => {
  if (!MATO.pronto || (tChk -= dt) > 0) return; tChk = 0.25;
  const c = G.camera.position, on = MATO.ligado && !G.interior && !leve();
  for (const t of Object.values(T)) for (const im of t.ims) im.visible = on;
  if (!on) return;
  if (ultimo && Math.hypot(c.x - ultimo.x, c.z - ultimo.z) < 8) return;
  // longe de qualquer mata (dentro da cidade): esvazia uma vez e para
  const fora = Math.abs(c.x) < HALF - MATO.raio && c.z > -HALF + MATO.raio && c.z < HALF;
  ultimo = { x: c.x, z: c.z };
  if (fora) { for (const t of Object.values(T)) for (const im of t.ims) im.count = 0; return; }
  montarPerto(c.x, c.z);
});
