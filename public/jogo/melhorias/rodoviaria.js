// Battle Boys — RODOVIÁRIA (do projeto da Unity). Num quarteirão de ESTACIONAMENTO longe do centro: prédio do terminal
// (guichês, vidro, letreiro), duas plataformas de embarque com o abrigo "BUS-STATION" (sherif shawky, Sketchfab, CC BY 4.0;
// convertido para assets/unity/rodoviaria/abrigo.glb) e baias com ônibus parados (dá para roubar um).
// Console: G.rodoviaria.ir() • G.rodoviaria.marcar()
import { G, THREE, loadGLTF, ASSETS, makeLabel } from '../engine.js';
import { addCollider } from '../world.js';
import { floorAt, onFrame } from './fx.js';
import { spawnCar } from '../vehicles.js';
import { Kit, mat, TEX, matChao, placa, leve, quandoIniciar, porDistancia, avisarMontado, irPara, reservarQuarteirao, liberarQuarteirao, frenteParaRua, juntarModelo, caixaModelo } from './kitlugares.js';

const URL = '/jogo/assets/unity/rodoviaria/abrigo.glb';
let lugar = null, vidro = null;

function escolher() {
  const W = G.world, sp = W.spawn || { x: 0, z: 0 };
  // longe do começo (do outro lado da cidade, como uma rodoviária de verdade na saída)
  return reservarQuarteirao('rodoviaria', b => b.type === 'parking', b => -Math.min(520, Math.hypot((b.x0 + b.x1) / 2 - sp.x, (b.z0 + b.z1) / 2 - sp.z)) + Math.abs((b.x0 + b.x1) / 2) * 0.05);
}

async function montar() {
  const b = escolher(); if (!b) { console.warn('[rodoviária] nenhum estacionamento livre'); return; }
  liberarQuarteirao(b);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = floorAt(cx, cz, 5), half = (b.x1 - b.x0) / 2;
  const f = frenteParaRua(b), yaw = Math.atan2(f.nx, f.nz);
  lugar = { b, x: cx, z: cz, y, f };
  const L = (lx, lz) => [cx + lx * Math.cos(yaw) + lz * Math.sin(yaw), cz - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  const caixaCol = (lx, lz, w, d, h) => { const [x, z] = L(lx, lz), sw = f.nx ? d : w, sd = f.nx ? w : d; addCollider({ x0: x - sw / 2, x1: x + sw / 2, z0: z - sd / 2, z1: z + sd / 2, h }); };
  const raiz = new THREE.Group(); raiz.name = 'rodoviaria'; G.scene.add(raiz);
  const kit = new Kit(), chao = new Kit();
  const M = {
    asf: matChao({ map: TEX.asfalto(), color: 0x8a8a8a }, 4), faixa: matChao({ color: 0xf2c200, roughness: 0.6 }, 1), branca: matChao({ color: 0xeeeeee, roughness: 0.6 }, 1),
    reboco: mat({ map: TEX.reboco(), color: 0xf1efe9, tile: 3 }), azul: mat({ color: 0x1565c0, roughness: 0.5 }), concreto: mat({ map: TEX.concreto(), color: 0xc9c6bf, tile: 2 }),
    ferro: mat({ color: 0x9aa3ab, roughness: 0.4, metalness: 0.8 }),
  };
  vidro = new THREE.MeshStandardMaterial({ color: 0x29404f, roughness: 0.1, metalness: 0.5, emissive: 0xfff0d0, emissiveIntensity: 0 });
  // chão de asfalto e faixas das baias
  const pg = new THREE.PlaneGeometry(2 * half, 2 * half).rotateX(-Math.PI / 2); { const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * half / 2, uv.getY(i) * half / 2); }
  chao.geo(pg, M.asf, cx, y + 0.02, cz);
  for (let k = -2; k <= 2; k++) { const [x, z] = L(k * 9.6, 3); chao.geo(new THREE.PlaneGeometry(0.25, 13).rotateX(-Math.PI / 2), M.faixa, x, y + 0.03, z, yaw); }
  for (let k = -2; k <= 2; k++) { const [x, z] = L(k * 4, half - 4); chao.geo(new THREE.PlaneGeometry(2.4, 0.5).rotateX(-Math.PI / 2), M.branca, x, y + 0.03, z, yaw); } // faixa de pedestre na saída
  // TERMINAL no fundo do quarteirão (40 x 10 m)
  const tz = -half + 5.5, tw = 2 * half - 4;
  { const [x, z] = L(0, tz); kit.caixa(tw, 5.5, 10, M.reboco, x, y + 2.75, z, yaw); kit.caixa(tw + 0.4, 0.8, 10.4, M.azul, x, y + 5.9, z, yaw); }
  { const [x, z] = L(0, tz + 5.03); kit.geo(new THREE.BoxGeometry(tw - 6, 3.2, 0.08), vidro, x, y + 1.9, z, yaw); }
  for (let k = 0; k < 5; k++) { const [x, z] = L(-tw / 2 + 4 + k * 2.2, tz + 5.08); kit.caixa(1.6, 0.5, 0.06, M.azul, x, y + 3.8, z, yaw); }
  caixaCol(0, tz, tw, 10, y + 6.3);
  const letreiro = placa('RODOVIÁRIA', { bg: '#0d47a1', fg: '#ffffff', w: 12, h: 1.8, borda: false, brilho: 0.4 });
  { const [x, z] = L(0, tz + 5.25); letreiro.position.set(x, y + 7.3, z); letreiro.rotation.y = yaw; raiz.add(letreiro); }
  const guiches = placa('GUICHÊS • PASSAGENS', { bg: '#ffffff', fg: '#0d47a1', w: 6, h: 0.6, borda: false });
  { const [x, z] = L(-tw / 2 + 8.4, tz + 5.12); guiches.position.set(x, y + 4.5, z); guiches.rotation.y = yaw; raiz.add(guiches); }
  // PLATAFORMAS: dois abrigos do modelo lado a lado (ou abrigos simples se o modelo não vier)
  const g = ASSETS.gltf.lug_abrigo || await loadGLTF('lug_abrigo', URL);
  const pz = tz + 5 + 6;
  if (g) {
    const box = caixaModelo(g.scene), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const esc = Math.min(1, (half - 1) / s.x);
    const norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    const pecas = juntarModelo(g.scene, norm);
    for (const lx of [-half / 2, half / 2]) {
      const [x, z] = L(lx, pz), grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = yaw; raiz.add(grp);
      for (const p of pecas) { const me = new THREE.Mesh(p.geo, p.mat); me.castShadow = true; me.receiveShadow = true; grp.add(me); }
      caixaCol(lx, pz - s.z * esc * 0.3, s.x * esc * 0.4, 1.2, y + s.y * esc); // fundo do abrigo
    }
    const [x0, z0] = L(0, pz); const ex = f.nx ? s.z * esc / 2 : half - 1, ez = f.nx ? half - 1 : s.z * esc / 2;
    G.world.platforms.push({ x0: x0 - ex * 0.95, x1: x0 + ex * 0.95, z0: z0 - ez * 0.95, z1: z0 + ez * 0.95, h: y + 0.25 });
  } else {
    for (const lx of [-half / 2, half / 2]) { const [x, z] = L(lx, pz); kit.caixa(half - 2, 0.25, 6, M.concreto, x, y + 0.12, z, yaw); kit.caixa(half - 2, 0.2, 6.6, M.azul, x, y + 3.6, z, yaw); for (const o of [-1, 1]) { const [qx, qz] = L(lx + o * (half / 2 - 2), pz); kit.caixa(0.25, 3.5, 0.25, M.ferro, qx, y + 1.8, qz, yaw); } }
  }
  kit.build(raiz, true, true); for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  const lbl = makeLabel('🚌 RODOVIÁRIA', '#ffffff', 'rgba(13,71,161,.85)', 2.6); lbl.position.set(cx, y + 13, cz); raiz.add(lbl);
  // ônibus parados nas baias (de frente para a plataforma)
  const cores = [0x1f5fd8, 0xf2b705, 0x1e7a3c, 0xc62828];
  for (let k = 0; k < (leve() ? 2 : 4); k++) { try { const lx = -14.4 + k * 9.6, [x, z] = L(lx, pz + 10.5); const o = spawnCar('onibus', x, z, yaw + Math.PI, { color: cores[k] }); o.especial = true; o.rodoviaria = true; } catch (e) { console.warn('[rodoviária] ônibus', e); break; } }
  porDistancia(raiz, cx, cz, 700);
  avisarMontado(raiz);
  console.log('[rodoviária] montada em', Math.round(cx), Math.round(cz));
}
quandoIniciar(() => { montar().catch(e => console.warn('[rodoviária]', e)); }, 5.5);
onFrame(() => { if (vidro) vidro.emissiveIntensity = (G.night || 0) * 0.7; });

G.rodoviaria = { ir: () => lugar && irPara(lugar.x + lugar.f.nx * 30, lugar.z + lugar.f.nz * 30), marcar: () => lugar && (G.waypoint = { x: lugar.x, z: lugar.z, name: 'Rodoviária' }), lugar: () => lugar };
