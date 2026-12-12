// =====================================================================================
// METRALHADORA MONTADA NOS BARCOS (BoatGun.cs do jogo da Unity)
//  • Pilotando qualquer barco (lancha, bote militar, lancha de assalto, patrulha, iate...), SEGURE o botão esquerdo
//    do mouse (no celular: ATIRAR) para atirar com a metralhadora da proa. Munição infinita; mira com a câmera.
//  • A torre gira para onde a mira aponta (cano sobe/desce de -12° a +35°). Enquanto pilota o barco, a arma da mão
//    não atira pela janela (a metralhadora toma o lugar).
//  • Dano/cadência em weapons.js (WEAPONS.barco_mg); som do tiro: "50 Cal MG" (Freesound, CC0) — melhorias/armas2.js.
//  • A torre é feita em código (sem arquivo para baixar) e só é montada no 1º barco que o jogador pilota.
// =====================================================================================
import { G, THREE } from '../engine.js';
import { WEAPONS, shoot } from '../weapons.js';
import { rayBlock } from '../world.js';
import { onFrame, rnd } from './fx.js';

const V3 = THREE.Vector3;
let MAT = null;
function torre() {
  MAT ||= { escuro: new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.45, metalness: 0.8 }), oliva: new THREE.MeshStandardMaterial({ color: 0x4a5036, roughness: 0.7, metalness: 0.2 }), aco: new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.3, metalness: 1 }) };
  const base = new THREE.Group(), giro = new THREE.Group(), cano = new THREE.Group();
  const add = (p, geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; p.add(o); return o; };
  add(base, new THREE.CylinderGeometry(0.09, 0.16, 0.7, 12), MAT.escuro, 0, 0.35, 0);                   // pedestal
  base.add(giro); giro.position.y = 0.75;
  add(giro, new THREE.BoxGeometry(0.12, 0.12, 0.12), MAT.escuro, 0, 0, 0);                              // articulação
  add(giro, new THREE.BoxGeometry(0.62, 0.42, 0.03), MAT.oliva, 0, 0.12, 0.32);                         // escudo
  giro.add(cano); cano.position.set(0, 0.05, 0);
  add(cano, new THREE.BoxGeometry(0.14, 0.15, 0.55), MAT.escuro, 0, 0.02, 0.05);                        // corpo da metralhadora
  add(cano, new THREE.CylinderGeometry(0.022, 0.022, 0.95, 10), MAT.aco, 0, 0.03, 0.75, Math.PI / 2);   // cano
  add(cano, new THREE.CylinderGeometry(0.04, 0.04, 0.12, 10), MAT.escuro, 0, 0.03, 1.2, Math.PI / 2);   // quebra-chamas
  add(cano, new THREE.CylinderGeometry(0.035, 0.035, 0.32, 10), MAT.escuro, 0, 0.03, 0.42, Math.PI / 2); // luva do cano
  add(cano, new THREE.BoxGeometry(0.16, 0.14, 0.2), MAT.oliva, 0.15, -0.03, 0.05);                      // caixa de munição
  add(cano, new THREE.BoxGeometry(0.03, 0.12, 0.03), MAT.escuro, -0.05, -0.08, -0.22);                  // manoplas
  add(cano, new THREE.BoxGeometry(0.03, 0.12, 0.03), MAT.escuro, 0.05, -0.08, -0.22);
  const boca = new THREE.Object3D(); boca.position.set(0, 0.03, 1.28); cano.add(boca);
  return { base, giro, cano, boca };
}
// põe a torre na proa, em cima do convés (raio de cima para baixo no próprio modelo)
const _rc = new THREE.Raycaster();
function montar(b) {
  const m = b.model, r = m.rotation.clone(), p = m.position.clone();
  m.rotation.set(0, 0, 0); m.position.set(0, 0, 0); m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m), L = box.max.z - box.min.z;
  let y = null, z = box.max.z - L * 0.24;
  for (const zz of [z, box.max.z - L * 0.32, box.max.z - L * 0.18]) {
    _rc.set(new V3(0, box.max.y + 1, zz), new V3(0, -1, 0)); _rc.far = box.max.y - box.min.y + 2;
    const h = _rc.intersectObject(m, true).find(i => i.object.visible && !i.object.isSprite);
    if (h && h.point.y > box.min.y + (box.max.y - box.min.y) * 0.15) { y = h.point.y; z = zz; break; }
  }
  if (y === null) y = box.min.y + (box.max.y - box.min.y) * 0.55;
  m.rotation.copy(r); m.position.copy(p); m.updateMatrixWorld(true);
  const T = torre(); T.base.position.set(0, y, z); T.base.scale.setScalar(Math.max(0.85, Math.min(1.4, (b.T?.l || 7) / 8))); m.add(T.base);
  return T;
}

let avisado = null, cd = 0;
const _o = new V3(), _d = new V3(), _alvo = new V3(), _l = new V3();
onFrame(dt => {
  const P = G.player, b = P?.inCar;
  if (!b?.boat || b.wreck || b.driver !== 'player' || P.dead) return;
  G.somArmas2?.pedir?.();
  if (b._mg && b._mg.base.parent !== b.model) b._mg = null; // o modelo do barco foi trocado (novos.js/barcos.js)
  const T = b._mg ||= montar(b);
  if (avisado !== b) { avisado = b; G.announce?.('🚤 METRALHADORA DO BARCO', 'segure o botão esquerdo para atirar • munição infinita', '#4fc3f7'); }
  P.fireCd = Math.max(P.fireCd || 0, 0.2); // a arma da mão não atira pela janela enquanto pilota o barco
  // mira: o que está no meio da tela (até 450 m)
  const cam = G.camera; cam.getWorldDirection(_d);
  const W = WEAPONS.barco_mg; let t = rayBlock(cam.position, _d, W.range); if (!isFinite(t) || t < 4) t = W.range;
  _alvo.copy(cam.position).addScaledVector(_d, t);
  // torre gira (Y) e cano sobe/desce (X), suave
  T.base.updateMatrixWorld(true); _l.copy(_alvo); T.base.worldToLocal(_l); _l.sub(T.giro.position);
  const yaw = Math.atan2(_l.x, _l.z), pitch = Math.max(-0.21, Math.min(0.61, Math.atan2(_l.y, Math.hypot(_l.x, _l.z))));
  const k = Math.min(1, dt * 14);
  T.giro.rotation.y += Math.atan2(Math.sin(yaw - T.giro.rotation.y), Math.cos(yaw - T.giro.rotation.y)) * k;
  T.cano.rotation.x += (-pitch - T.cano.rotation.x) * k;
  // tiro
  cd -= dt;
  if (G.mouse.down && cd <= 0 && !G.shopOpen) {
    cd = W.rate;
    T.boca.getWorldPosition(_o);
    const dir = _alvo.clone().sub(_o).normalize();
    dir.x += rnd(-W.spread, W.spread); dir.y += rnd(-W.spread, W.spread) * 0.6; dir.z += rnd(-W.spread, W.spread); dir.normalize();
    shoot(P, _o.clone(), dir, 'barco_mg');
    G.muzzleFlash?.(_o.clone(), 'barco_mg');
    G.recoil = (G.recoil || 0) + (W.recoil || 0); G.shake = Math.max(G.shake || 0, 0.05);
    T.cano.position.z = -0.05; // coice
  }
  T.cano.position.z += (0 - T.cano.position.z) * Math.min(1, dt * 18);
});
G.barcoArma = { remontar() { const b = G.player?.inCar; if (b?._mg) { b._mg.base.removeFromParent(); b._mg = null; } } }; // (console: depois de trocar o modelo do barco)
