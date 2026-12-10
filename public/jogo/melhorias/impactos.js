// =====================================================================================
// IMPACTOS DE BALA (portado de BulletHoles.cs do jogo da Unity)
//
//  • FAÍSCAS e brasa: toda bala que bate em parede, chão ou carro solta faíscas (metal = mais)
//    e deixa um ponto quente laranja por um instante no furo.
//  • FUROS com pool fixo (no máx. 60) que SOMEM aos poucos (25 s): só são desenhados aqui quando
//    o armas.js (furos permanentes, até 260) não está carregado — assim não duplica.
// Leve para Intel Iris Xe: 1 InstancedMesh, 1 textura 32×32, nada é criado por tiro.
// =====================================================================================
import { G, THREE } from '../engine.js';
import { WEAPONS } from '../weapons.js';
import { isRoad } from '../world.js';
import { bus, onFrame, FX, boxNormal, camDist, rnd, floorAt } from './fx.js';

const MAX = 60, VIDA = 25, SOME = 3;
let mesh = null; const furos = []; let prox = 0;
function textura() {
  const n = 32, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), img = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (i + 0.5) / n * 2 - 1, dy = (j + 0.5) / n * 2 - 1, d = Math.hypot(dx, dy), ru = Math.random() * 0.22;
    const a = Math.max(0, Math.min(1, (1 - d - ru) * 2.2)) * (d < 0.28 ? 1 : 0.75), v = d < 0.28 ? 5 : 30, k = (j * n + i) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = a * 255;
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function init() {
  if (mesh || !G.scene) return !!mesh;
  const mat = new THREE.MeshBasicMaterial({ map: textura(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 2;
  for (let i = 0; i < MAX; i++) furos.push({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), s: 0, t: -1 });
  G.scene.add(mesh); return true;
}
const Z = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _rq = new THREE.Quaternion();
function escrever(i) { const f = furos[i], k = f.t < 0 ? 0 : f.t > VIDA - SOME ? (VIDA - f.t) / SOME : 1; _m.compose(f.pos, f.q, _s.set(f.s * k, f.s * k, 1)); mesh.setMatrixAt(i, _m); }
function furo(p, normal) {
  if (!init()) return;
  const i = prox; prox = (prox + 1) % MAX; mesh.count = Math.max(mesh.count, i + 1);
  const f = furos[i]; f.pos.copy(p).addScaledVector(normal, 0.012);
  f.q.setFromUnitVectors(Z, normal).multiply(_rq.setFromAxisAngle(Z, Math.random() * 6.28));
  f.s = rnd(0.07, 0.11); f.t = 0; escrever(i); mesh.instanceMatrix.needsUpdate = true;
}
let acc = 0;
onFrame(dt => {
  if (!mesh) return;
  acc += dt; if (acc < 0.1) return; // atualiza o sumiço 10× por segundo (barato)
  let mud = false;
  for (let i = 0; i < mesh.count; i++) { const f = furos[i]; if (f.t < 0) continue; f.t += acc; if (f.t >= VIDA) f.t = -1; if (f.t < 0 || f.t > VIDA - SOME) { escrever(i); mud = true; } }
  acc = 0; if (mud) mesh.instanceMatrix.needsUpdate = true;
});

bus.on('bulletImpact', e => {
  const W = WEAPONS[e.weaponId]; if (!W || W.melee || W.rocket || W.thrown) return;
  if (e.dist >= e.range || camDist(e.end) > 90) return;
  const h = e.hit; if (h?.peer || h?.K || h === G.player) return; // gente: sangue.js
  const p = e.end, back = e.dir.clone().negate();
  if (h?.T) { FX.sparks(p, back, 6, 0xffe6a8, 8); FX.glow({ pos: p, size: 0.18, endSize: 0.05, life: 0.12, color: 0xfff0c0 }); return; } // carro: metal
  let normal, chao = false;
  if (e.block) normal = boxNormal(e.block, p); else { normal = new THREE.Vector3(0, 1, 0); chao = true; }
  const vidro = e.block?.shop && p.y < 4 && p.y > 0.4;
  if (vidro) return;
  // faíscas (mais no concreto/asfalto; terra quase nada) + brasa no furo
  const n = chao && !isRoad(p.x, p.z) ? 1 : 3;
  FX.sparks(p.clone().addScaledVector(normal, 0.03), normal.clone().add(back).normalize(), n, 0xffd090, 5);
  FX.glow({ pos: p.clone().addScaledVector(normal, 0.02), size: 0.1, endSize: 0.03, life: 0.3, color: 0xffb050, endColor: 0x802000 });
  if (!G.applySpray) { // armas.js não carregado: furos próprios (somem sozinhos)
    const q = p.clone(); if (chao) q.y = floorAt(q.x, q.z, q.y + 0.5) + 0.01;
    furo(q, normal);
  }
});
window.__impactos = { limpar: () => { if (mesh) { mesh.count = 0; prox = 0; } } };
