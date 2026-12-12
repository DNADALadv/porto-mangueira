// Battle Boys — DRAGÃO-BARBUDO NA BEIRA DO AÇUDE (do projeto da Unity: Mapa.cs BuildBeardedDragon). Diorama "Rigged Low-Poly
// Bearded Dragon Hunt" (nataliedesign, Sketchfab, CC BY 4.0): o lagarto caçando um gafanhoto em cima das pedras, em laço.
// Convertido para assets/unity/lagarto/dragao_barbudo.glb SEM as plantas (que tinham esqueleto de vento próprio).
// As pedras viram 1 desenho só; o lagarto e o gafanhoto continuam animados (o relógio da animação só anda com a câmera
// a menos de 90 m). Fica na margem mais alta do açude do Jardim Cerrado. Não carrega no celular / modo leve.
// Console: G.barbudo.ir()
import { G, THREE, loadGLTF, ASSETS, makeLabel } from '../engine.js';
import { terrainH, addCollider } from '../world.js';
import { onFrame } from './fx.js';
import { ACUDE } from './jardimcerrado.js';
import { leve, quandoIniciar, porDistancia, avisarMontado, irPara, juntarModelo, caixaModelo } from './kitlugares.js';

const URL = '/jogo/assets/unity/lagarto/dragao_barbudo.glb';
const LARGURA = 9; // largura do diorama inteiro (m): o lagarto fica com ~1,6 m
let lugar = null, mixer = null, acc = 0;

async function montar() {
  if (leve()) return;
  // margem mais alta (seca) do açude
  let best = null; for (let a = 0; a < 6.28; a += 0.2) { const x = ACUDE.x + Math.cos(a) * (ACUDE.R + 6), z = ACUDE.z + Math.sin(a) * (ACUDE.R + 6), h = terrainH(x, z); if (!best || h > best.h) best = { x, z, h, a }; }
  if (!best) return;
  const g = ASSETS.gltf.lug_barbudo || await loadGLTF('lug_barbudo', URL); if (!g) { console.warn('[barbudo] modelo não carregou'); return; }
  const cena = g.scene, ROCHA = /^ROCK/;
  const box = caixaModelo(cena), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const esc = LARGURA / Math.max(s.x, s.z);
  const raiz = new THREE.Group(); raiz.name = 'dragao_barbudo';
  raiz.position.set(best.x, best.h - 0.6, best.z); raiz.rotation.y = Math.atan2(ACUDE.x - best.x, ACUDE.z - best.z);
  // pedras: juntadas por material (tira as originais da cena)
  const norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  for (const p of juntarModelo(cena, norm, /^(?!ROCK)/)) { const me = new THREE.Mesh(p.geo, p.mat); me.castShadow = true; me.receiveShadow = true; raiz.add(me); }
  const tirar = []; cena.traverse(o => { if (o.isMesh && ROCHA.test(o.name || o.parent?.name || '')) tirar.push(o); }); for (const o of tirar) o.parent.remove(o);
  // bichos animados: o resto da cena, na mesma escala
  const vivo = new THREE.Group(); vivo.scale.setScalar(esc); vivo.position.set(-c.x * esc, -box.min.y * esc, -c.z * esc); vivo.add(cena); raiz.add(vivo);
  cena.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  if (g.animations[0]) { mixer = new THREE.AnimationMixer(cena); const ac = mixer.clipAction(g.animations[0]); ac.setLoop(THREE.LoopRepeat, Infinity); ac.play(); }
  G.scene.add(raiz);
  addCollider({ x0: best.x - 2.2, x1: best.x + 2.2, z0: best.z - 2.2, z1: best.z + 2.2, h: best.h + 1.6 });
  const lbl = makeLabel('🦎 Dragão-barbudo', '#ffffff', 'rgba(90,70,30,.8)', 1.6); lbl.position.set(best.x, best.h + 5, best.z); G.scene.add(lbl);
  lugar = { x: best.x, z: best.z, h: best.h, a: best.a, raiz, lbl };
  porDistancia(raiz, best.x, best.z, 260); porDistancia(lbl, best.x, best.z, 260);
  avisarMontado(raiz);
  console.log('[barbudo] na margem do açude em', Math.round(best.x), Math.round(best.z));
}
quandoIniciar(() => { const tenta = () => { if (ACUDE.nivel == null) return setTimeout(tenta, 1000); montar().catch(e => console.warn('[barbudo]', e)); }; tenta(); }, 9);

onFrame(dt => {
  if (!mixer || !lugar || !lugar.raiz.visible) return;
  const cp = G.camera.position; if (Math.hypot(cp.x - lugar.x, cp.z - lugar.z) > 90) return;
  acc += dt; if (acc < 1 / 30) return; mixer.update(acc); acc = 0;
});

G.barbudo = { ir: () => lugar && irPara(lugar.x + Math.cos(lugar.a) * 9, lugar.z + Math.sin(lugar.a) * 9), lugar: () => lugar };
