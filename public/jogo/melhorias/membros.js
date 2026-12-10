// Battle Boys — MEMBROS DECEPADOS (só com Sangue = "forte" nas configurações).
//  • escopeta/sniper: arranca o braço ou a perna mais perto do tiro; tiro na cabeça de sniper/escopeta: a cabeça;
//  • explosão, atropelamento forte ou golpe muito forte: 1 ou 2 membros;
//  • o membro solto voa girando, quica e fica no chão; o coto esguicha sangue e pinga.
import { G, THREE } from '../engine.js';
import { Actor } from '../actors.js';
import { bus, FX, goreLevel, floorAt, camDist } from './fx.js';

const V = THREE.Vector3, rnd = (a, b) => a + Math.random() * (b - a);
const LIMB = {
  braco: /^(mixamorig)?(Left|Right)ForeArm$|^[lr]ForearmBend$|^lowerarm_[lr]$/,
  perna: /^(mixamorig)?(Left|Right)Leg$|^[lr]Shin$|^calf_[lr]$/,
  cabeca: /^(mixamorig)?Head$|^head$/,
};
function bones(m) {
  if (m._limbs) return m._limbs;
  const L = { braco: [], perna: [], cabeca: [] };
  m.root.traverse(o => { if (!o.isBone) return; for (const [k, re] of Object.entries(LIMB)) if (re.test(o.name)) L[k].push(o); });
  return (m._limbs = L);
}
// pedaço solto (forma simples com a cor da roupa/pele e a ponta em carne viva)
const MAT = {};
const mat = (c, r = 0.7) => (MAT[c] ||= new THREE.MeshStandardMaterial({ color: c, roughness: r }));
function piece(kind) {
  const g = new THREE.Group();
  if (kind === 'cabeca') {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat(0xc48a66)); h.scale.set(1, 1.15, 1.05); g.add(h);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, 6.3, 0, 1.4), mat(0x24170f, 0.9)); hair.position.y = 0.03; g.add(hair);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), mat(0x7a0c0c, 0.4)); neck.position.y = -0.15; g.add(neck);
  } else {
    const len = kind === 'perna' ? 0.42 : 0.3, r = kind === 'perna' ? 0.06 : 0.045;
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat(kind === 'perna' ? 0x2b3a55 : 0x3b3b3b, 0.85)); g.add(a);
    const end = new THREE.Mesh(new THREE.CircleGeometry(r * 1.05, 12), mat(0x8a0d0d, 0.35)); end.position.y = len / 2 + r * 0.6; end.rotation.x = -Math.PI / 2; g.add(end);
    const tip = new THREE.Mesh(kind === 'perna' ? new THREE.BoxGeometry(0.1, 0.08, 0.24) : new THREE.SphereGeometry(0.05, 8, 6), kind === 'perna' ? mat(0x151515) : mat(0xc48a66));
    tip.position.set(0, -len / 2 - r, kind === 'perna' ? 0.05 : 0); g.add(tip);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const loose = [], spurts = [];
function sever(a, kind, dir, force) {
  const m = a.model, L = bones(m)[kind]; if (!L?.length) return false;
  const free = L.filter(b => !b.userData.cut); if (!free.length) return false;
  // braço/perna: o lado mais perto do ponto do tiro
  let b = free[Math.floor(Math.random() * free.length)];
  const hp = a._lastHitP; if (hp && free.length > 1) { let bd = Infinity; for (const x of free) { const d = x.getWorldPosition(new V()).distanceTo(hp); if (d < bd) { bd = d; b = x; } } }
  b.userData.cut = true; (a._cut ||= []).push(b);
  const at = b.getWorldPosition(new V());
  // pedaço voando
  const p = piece(kind); p.position.copy(at); G.scene.add(p);
  const v = (dir ? dir.clone().setY(0).normalize() : new V(rnd(-1, 1), 0, rnd(-1, 1)).normalize()).multiplyScalar(force * rnd(0.6, 1.1)); v.y = rnd(2.5, 5.5);
  loose.push({ p, v, w: new V(rnd(-9, 9), rnd(-6, 6), rnd(-9, 9)), t: 0, rest: false, drip: 2.5 });
  // esguicho de sangue no coto
  spurts.push({ a, b, t: 0, dur: kind === 'cabeca' ? 3.2 : 2.4 });
  FX.decal?.('splat', at.clone(), undefined, rnd(0.8, 1.4), 0x7a0000);
  return true;
}
// guarda a arma e o ponto do último tiro em cada pessoa
bus.on('bulletImpact', info => { const a = info.hit; if (a?.K && a.model?.biped) { a._lastW = info.weaponId; a._lastHitP = info.end?.clone(); a._lastHead = !!info.head; a._lastDir = info.dir?.clone(); a._lastT = G.t; } });
const _dmg = Actor.prototype.damage;
Actor.prototype.damage = function (n, source) {
  const was = this.dead;
  if (!was && n >= 60 && (G.t - (this._lastT ?? -9)) > 0.05) { this._big = n; this._bigFrom = source?.pos?.clone?.(); }
  _dmg.call(this, n, source);
  if (!was && this.dead && this.model?.biped && goreLevel() >= 2 && camDist(this.pos) < 80) try { decepar(this); } catch (e) { console.warn('[membros]', e); }
};
function decepar(a) {
  const recent = G.t - (a._lastT ?? -9) < 0.1, w = recent ? a._lastW : null;
  const dir = recent ? a._lastDir : a._bigFrom ? a.pos.clone().sub(a._bigFrom) : null;
  a.model.root.updateMatrixWorld(true);
  if (w === 'sniper' || w === 'escopeta') {
    if (a._lastHead && Math.random() < 0.85) return sever(a, 'cabeca', dir, 4);
    if (Math.random() < 0.7) { const hy = a._lastHitP ? a._lastHitP.y - a.pos.y : 1; sever(a, hy < 0.9 ? 'perna' : 'braco', dir, 5); }
  } else if (w === 'metralhadora' || w === 'minigun') { if (a._lastHead && Math.random() < 0.2) sever(a, 'cabeca', dir, 3); else if (Math.random() < 0.15) sever(a, 'braco', dir, 3); }
  else if (a._big) { const n = a._big > 140 ? 2 : 1; for (let i = 0; i < n; i++) if (Math.random() < 0.65) sever(a, ['braco', 'perna', 'braco', 'perna', 'cabeca'][Math.floor(Math.random() * 5)], dir, 7 + Math.min(10, a._big / 30)); }
}
// por quadro: membros cortados continuam escondidos (a animação não pode trazer de volta), pedaços voando, sangue
const _upd = Actor.prototype.update;
Actor.prototype.update = function (dt) { _upd.call(this, dt); if (this._cut) for (const b of this._cut) b.scale.setScalar(0.0001); };
let last = performance.now();
(function loop() {
  requestAnimationFrame(loop);
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!G.started || G.paused) return;
  for (let i = loose.length - 1; i >= 0; i--) {
    const L = loose[i], p = L.p; L.t += dt;
    if (!L.rest) {
      L.v.y -= 20 * dt; p.position.addScaledVector(L.v, dt); p.rotation.x += L.w.x * dt; p.rotation.y += L.w.y * dt; p.rotation.z += L.w.z * dt;
      const gy = floorAt(p.position.x, p.position.z, p.position.y + 0.5) + 0.06;
      if (p.position.y < gy) { p.position.y = gy; if (L.v.y < -3) { L.v.y *= -0.3; L.v.x *= 0.5; L.v.z *= 0.5; L.w.multiplyScalar(0.4); FX.decal?.('splat', p.position.clone(), undefined, rnd(0.3, 0.6), 0x6a0000); } else { L.rest = true; p.rotation.x = Math.PI / 2 * Math.sign(p.rotation.x || 1); } }
      if (Math.random() < dt * 30) FX.drop?.({ pos: p.position.clone(), vel: new V(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5)), color: 0x8a0000, size: rnd(0.02, 0.04), life: 1, gravity: 14, alpha: 0.95 });
    }
    if (L.t > 40) { G.scene.remove(p); p.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); loose.splice(i, 1); } // [battle] libera a memória de vídeo
  }
  for (let i = spurts.length - 1; i >= 0; i--) {
    const S = spurts[i]; S.t += dt; if (S.t > S.dur || !S.a.model?.root?.parent) { spurts.splice(i, 1); continue; }
    const pulse = Math.max(0, Math.sin(S.t * 9)), at = S.b.parent ? S.b.parent.getWorldPosition(new V()) : S.a.pos.clone().setY(1);
    if (S.b.getWorldPosition) { const w = new V(); S.b.getWorldPosition(w); at.lerp(w, 0.6); }
    const k = 1 - S.t / S.dur;
    if (Math.random() < dt * 60 * pulse * k) FX.drop?.({ pos: at, vel: new V(rnd(-1.2, 1.2), rnd(1, 3.2) * pulse, rnd(-1.2, 1.2)), color: Math.random() < 0.5 ? 0x9a0000 : 0x6a0000, size: rnd(0.025, 0.05), life: 1.2, gravity: 14, alpha: 0.95 });
    if (Math.random() < dt * 3) FX.decal?.('splat', at.clone().setY(S.a.pos.y), undefined, rnd(0.3, 0.7), 0x6a0000);
  }
})();
