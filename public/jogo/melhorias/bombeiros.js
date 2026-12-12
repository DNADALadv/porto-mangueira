// Battle Boys — CORPO DE BOMBEIROS (do projeto da Unity). Modelo "Fire Station No. 1" (CommonSpence, Sketchfab, CC BY 4.0),
// convertido para assets/unity/bombeiros/bombeiros.glb (3,8 mil triângulos, 1 malha). Fica num quarteirão de
// ESTACIONAMENTO (o mais perto do centro que o posto/oficina/rodoviária não pegaram), com o portão das viaturas virado
// para a rua, pátio de concreto, mastro com bandeira, placa e uma viatura de resgate vermelha estacionada.
// Console: G.bombeiros.ir() • G.bombeiros.marcar()
import { G, THREE, loadGLTF, ASSETS, makeLabel } from '../engine.js';
import { addCollider } from '../world.js';
import { floorAt, onFrame } from './fx.js';
import { spawnCar } from '../vehicles.js';
import { Kit, mat, TEX, matChao, placa, leve, quandoIniciar, porDistancia, avisarMontado, irPara, reservarQuarteirao, liberarQuarteirao, frenteParaRua, juntarModelo, caixaModelo } from './kitlugares.js';

const URL = '/jogo/assets/unity/bombeiros/bombeiros.glb';
let lugar = null, bandeira = null;

function escolher() {
  const W = G.world, sp = W.spawn || { x: 0, z: 0 };
  return reservarQuarteirao('bombeiros', b => b.type === 'parking', b => Math.abs(Math.hypot((b.x0 + b.x1) / 2 - sp.x, (b.z0 + b.z1) / 2 - sp.z) - 260));
}

async function montar() {
  const b = escolher(); if (!b) { console.warn('[bombeiros] nenhum estacionamento livre'); return; }
  liberarQuarteirao(b);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = floorAt(cx, cz, 5);
  const f = frenteParaRua(b), yaw = Math.atan2(f.nx, f.nz); // a frente do modelo (portões) é +Z
  lugar = { b, x: cx, z: cz, y, f };
  const raiz = new THREE.Group(); raiz.name = 'bombeiros'; G.scene.add(raiz);
  const g = ASSETS.gltf.lug_bombeiros || await loadGLTF('lug_bombeiros', URL);
  let hx = 15, hz = 12, alto = 10.6, recuo = 0;
  if (g) {
    const box = caixaModelo(g.scene), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const esc = 1, norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    hx = s.x / 2; hz = s.z / 2; alto = s.y; recuo = Math.max(0, (b.x1 - b.x0) / 2 - hz - 12); // portões a 12 m da calçada (pátio)
    const grupo = new THREE.Group(); grupo.position.set(cx - f.nx * recuo, y, cz - f.nz * recuo); grupo.rotation.y = yaw; raiz.add(grupo);
    for (const p of juntarModelo(g.scene, norm)) { if (p.mat.map) p.mat.color.setScalar(2.2); /* [fix] textura do modelo é escura: ficava preto na sombra */ const me = new THREE.Mesh(p.geo, p.mat); me.castShadow = true; me.receiveShadow = true; grupo.add(me); }
  } else console.warn('[bombeiros] modelo não carregou');
  // colisão (o prédio é retangular): troca as medidas se girou 90°
  const gx = cx - f.nx * recuo, gz = cz - f.nz * recuo, ex = f.nx ? hz : hx, ez = f.nx ? hx : hz;
  addCollider({ x0: gx - ex * 0.92, x1: gx + ex * 0.92, z0: gz - ez * 0.92, z1: gz + ez * 0.92, h: y + alto * 0.85 });
  // pátio de concreto com faixas amarelas na frente dos portões
  const kit = new Kit(), chao = new Kit();
  const mPat = matChao({ map: TEX.concreto(), color: 0xd4d0c8 }, 3), mFaixa = matChao({ color: 0xf2c200, roughness: 0.6 }, 1);
  const pg = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0).rotateX(-Math.PI / 2); { const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (b.x1 - b.x0) / 3, uv.getY(i) * (b.z1 - b.z0) / 3); }
  chao.geo(pg, mPat, cx, y + 0.02, cz);
  const L = (lx, lz) => [gx + lx * Math.cos(yaw) + lz * Math.sin(yaw), gz - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  for (let k = -2; k <= 2; k++) { const [x, z] = L(k * 6.5, hz + 6); chao.geo(new THREE.PlaneGeometry(0.3, 10).rotateX(-Math.PI / 2), mFaixa, x, y + 0.03, z, yaw); }
  { const [x, z] = L(0, hz + 11); chao.geo(new THREE.PlaneGeometry(2 * hx, 0.4).rotateX(-Math.PI / 2), mFaixa, x, y + 0.03, z, yaw); }
  // mastro e bandeira (vermelha com a sigla CBM) + placa
  const mFerro = mat({ color: 0xcfd3d6, roughness: 0.35, metalness: 0.8 });
  const [mx, mz] = L(hx - 2, hz + 9); kit.geo(new THREE.CylinderGeometry(0.07, 0.1, 9, 8), mFerro, mx, y + 4.5, mz);
  const tb = placaTex();
  bandeira = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4, 8, 1), new THREE.MeshStandardMaterial({ map: tb, side: THREE.DoubleSide, roughness: 0.8 }));
  bandeira.geometry.translate(1.1, 0, 0); bandeira.position.set(mx, y + 8.2, mz); bandeira.rotation.y = yaw + Math.PI / 2; raiz.add(bandeira);
  addCollider({ x0: mx - 0.15, x1: mx + 0.15, z0: mz - 0.15, z1: mz + 0.15, h: y + 9 });
  const pl = placa('CORPO DE BOMBEIROS', { bg: '#b71c1c', fg: '#ffffff', w: 6, h: 1, dupla: true }); const [px, pz] = L(-hx + 4, hz + 12.5); pl.position.set(px, y + 2.4, pz); pl.rotation.y = yaw; raiz.add(pl);
  for (const o of [-2.8, 2.8]) { const [qx, qz] = L(-hx + 4 + o, hz + 12.5); kit.caixa(0.12, 2.4, 0.12, mFerro, qx, y + 1.2, qz); }
  // hidrante grande vermelho e cones
  const mVerm = mat({ color: 0xc62828, roughness: 0.4 });
  { const [x, z] = L(-hx + 1, hz + 3); kit.geo(new THREE.CylinderGeometry(0.22, 0.26, 0.9, 10), mVerm, x, y + 0.45, z); kit.geo(new THREE.SphereGeometry(0.24, 10, 6), mVerm, x, y + 0.92, z); }
  if (!leve()) for (let k = 0; k < 4; k++) { const [x, z] = L(hx + 2, hz + 2 + k * 2); kit.geo(new THREE.ConeGeometry(0.22, 0.7, 10), mat({ color: 0xff6d00, roughness: 0.6 }), x, y + 0.35, z); }
  kit.build(raiz, true, true); for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  const lbl = makeLabel('🚒 BOMBEIROS', '#ffffff', 'rgba(183,28,28,.85)', 2.6); lbl.position.set(gx, y + alto + 4, gz); raiz.add(lbl);
  // viatura de resgate vermelha estacionada no pátio
  try { const [vx, vz] = L(-6.5, hz + 5); const v = spawnCar('ambulancia', vx, vz, yaw + Math.PI, { color: 0xc62828 }); v.especial = true; v.bombeiros = true; } catch (e) { console.warn('[bombeiros] viatura', e); }
  porDistancia(raiz, cx, cz, 700);
  avisarMontado(raiz);
  console.log('[bombeiros] montado em', Math.round(cx), Math.round(cz));
}
let TB = null;
function placaTex() { return TB ||= (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#c62828'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#ffffff'; x.font = '900 64px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('CBM', 128, 70); x.font = '700 22px Arial'; x.fillText('BOMBEIROS', 128, 124); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(); }
quandoIniciar(() => { montar().catch(e => console.warn('[bombeiros]', e)); }, 5);

// bandeira balançando (só perto)
let t = 0;
onFrame(dt => {
  if (!bandeira || !lugar) return; t += dt;
  const c = G.camera.position; if (Math.hypot(c.x - lugar.x, c.z - lugar.z) > 120) return;
  const p = bandeira.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(t * 5 + x * 2.4) * 0.12 * x); } p.needsUpdate = true;
});

G.bombeiros = { ir: () => lugar && irPara(lugar.x + lugar.f.nx * 30, lugar.z + lugar.f.nz * 30), marcar: () => lugar && (G.waypoint = { x: lugar.x, z: lugar.z, name: 'Bombeiros' }), lugar: () => lugar };
