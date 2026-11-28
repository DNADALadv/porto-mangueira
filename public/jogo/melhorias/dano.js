// Battle Boys — dano realista dos carros (estilo GTA):
//  • a lataria AMASSA no ponto da batida (deforma os vértices de verdade, quanto mais forte mais fundo);
//  • vidro TRINCA com tiro (teia de aranha) e ESTOURA no 3º tiro ou batida forte (cacos + som);
//  • PNEU FURA com tiro: o carro puxa para o lado, abaixa naquele canto, perde velocidade e solta faísca do aro;
//  • farol quebra, para-choque CAI depois de várias batidas de frente/traseira, marcas de bala na lataria;
//  • tudo volta ao normal na oficina (G.repararCarro). Carro blindado (oficina) não fura pneu nem estoura vidro.
import { G, THREE } from '../engine.js';
import { Car } from '../vehicles.js';
import { bus, FX, floorAt, camDist } from './fx.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const ray = new THREE.Raycaster();
const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- texturas (teia do vidro e furo de bala)
const MATS = {};
function decalMat(kind) {
  if (MATS[kind]) return MATS[kind];
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  if (kind === 'crack') {
    x.strokeStyle = 'rgba(235,245,255,0.95)'; x.lineCap = 'round';
    const rays = 14 + Math.floor(Math.random() * 5), ang = [];
    for (let i = 0; i < rays; i++) {
      const a = i / rays * Math.PI * 2 + rnd(-0.15, 0.15); ang.push(a);
      let px = 128, py = 128; x.lineWidth = 2.2; x.beginPath(); x.moveTo(px, py);
      const L = rnd(80, 126); for (let r = 0; r < L; r += rnd(8, 18)) { px = 128 + Math.cos(a + rnd(-0.08, 0.08)) * r; py = 128 + Math.sin(a + rnd(-0.08, 0.08)) * r; x.lineTo(px, py); x.lineWidth = Math.max(0.7, 2.2 - r / 60); }
      x.stroke();
    }
    for (const R of [18, 38, 62, 90]) { // anéis da teia
      x.lineWidth = R < 40 ? 1.6 : 1; x.beginPath();
      ang.forEach((a, i) => { const r = R * rnd(0.85, 1.15), px = 128 + Math.cos(a) * r, py = 128 + Math.sin(a) * r; i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.closePath(); x.stroke();
    }
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 22); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.35, 'rgba(220,230,240,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(128, 128, 22, 0, 7); x.fill();
    x.fillStyle = 'rgba(10,10,10,0.9)'; x.beginPath(); x.arc(128, 128, 4, 0, 7); x.fill();
  } else { // furo de bala na lataria: buraco escuro, borda de metal exposto e tinta lascada
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 120);
    g.addColorStop(0, 'rgba(5,5,5,1)'); g.addColorStop(0.18, 'rgba(15,15,15,1)'); g.addColorStop(0.26, 'rgba(170,170,175,0.95)'); g.addColorStop(0.38, 'rgba(90,90,95,0.7)'); g.addColorStop(0.6, 'rgba(40,40,40,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (MATS[kind] = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, toneMapped: kind !== 'crack' }));
}
const PLANE = new THREE.PlaneGeometry(1, 1);

// ---------------------------------------------------------------- peças do carro (catálogo feito na 1ª vez que apanha)
function D(c) {
  const V = c.model.userData.juntoV || 0;
  if (c._dmg && c._dmg.v === V) return c._dmg;
  const old = c._dmg;
  const d = c._dmg = { v: V, glass: [], panels: [], lights: [], bumpers: [], decals: [], flat: [], flatN: 0, wheels: c.model.userData.wheels || [], front: 0, rear: 0, debris: [] };
  const body = c.model.userData.body || c.model;
  c.model.traverse(o => {
    if (!o.isMesh || o === c.blob || o.userData.dmgDecal) return;
    const nm = o.name || '', mn = o.material?.name || '', hex = o.material?.color?.getHex?.();
    const isGlass = /Transperent|glass/i.test(mn) || /Glass|Windshield|Window/i.test(nm) || hex === 0x1b2530 || hex === 0x15202a;
    const win = /Glass_(Driver|Passa?e?nger|Rear|back)|Windshield|Rear_windows?|Glass_Body|Body_?glass/i.test(nm) || (!/Transperent/i.test(mn) && isGlass && !/light/i.test(nm));
    if (isGlass) {
      if (!win) d.lights.push(o); // faróis/lanternas (no carro otimizado ficam juntos numa peça só)
      else d.glass.push({ o, hits: 0, broken: false, decals: [], front: /Windshield/i.test(nm), rear: /Glass_(Rear|back)|Rear_window/i.test(nm) });
    } else if ((/bodymat/i.test(mn) || /Bumper|Hood|Trunk|Door|body/i.test(nm)) && o.geometry.attributes.position.count > 60) {
      d.panels.push(o);
      if (/Bumper_(front|Rear)/i.test(nm) && !/Inner/i.test(nm) && nm !== 'junto') d.bumpers.push({ o, front: /front/i.test(nm) });
    }
  });
  d.body = body; d.baseY = body.position.y; d.baseRX = body.rotation.x;
  if (old) { // o otimizador juntou peças: mantém o estado do dano
    Object.assign(d, { front: old.front, rear: old.rear, flat: old.flat, flatN: old.flatN, decals: old.decals, debris: old.debris, baseY: old.baseY, baseRX: old.baseRX });
    for (const g of d.glass) { const og = old.glass.find(x => x.o === g.o); if (og) Object.assign(g, { hits: og.hits, broken: og.broken, decals: og.decals }); }
    for (const L of old.lights) if (!L.visible && !d.lights.includes(L)) { /* peça antiga sumiu na junção */ }
  }
  return d;
}
const inside = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
const armored = c => !!c._tune?.blindado;

// ---------------------------------------------------------------- som (chiado do pneu e estalo do vidro)
let actx = null;
function noise(dur, freq, vol, type = 'bandpass') {
  try {
    if (G.muted) return; actx ||= new (window.AudioContext || window.webkitAudioContext)(); const a = actx, t = a.currentTime;
    const n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = a.createBufferSource(); s.buffer = buf; const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.8;
    const g = a.createGain(); g.gain.value = vol * (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
  } catch {}
}

// ---------------------------------------------------------------- decalque preso no carro (acompanha a lataria)
function addDecal(c, kind, point, normal, size, list) {
  const d = D(c), m = new THREE.Mesh(PLANE, decalMat(kind));
  m.userData.dmgDecal = true; m.renderOrder = 3;
  m.scale.setScalar(size); m.position.copy(point).addScaledVector(normal, 0.012);
  m.lookAt(m.position.clone().add(normal)); m.rotateZ(Math.random() * 6.28);
  d.body.attach(m); d.decals.push(m); list?.push(m);
  if (d.decals.length > 46) { const old = d.decals.shift(); old.parent?.remove(old); }
  return m;
}

// ---------------------------------------------------------------- vidro
function hitGlass(c, g, point, normal, dir, heavy) {
  if (g.broken) return;
  g.hits += heavy ? 2 : 1;
  const limit = armored(c) ? 99 : 3;
  if (g.hits >= limit) return shatterGlass(c, g, point, dir);
  addDecal(c, 'crack', point, normal, rnd(0.38, 0.6) * (armored(c) ? 0.7 : 1), g.decals);
  noise(0.08, 3800, 0.18, 'highpass');
  for (let i = 0; i < 4; i++) FX.drop({ pos: point.clone(), vel: new THREE.Vector3(rnd(-1.5, 1.5), rnd(0.5, 2), rnd(-1.5, 1.5)), color: 0xcfe6f5, size: rnd(0.02, 0.04), life: 1, gravity: 16, alpha: 0.9 });
}
function shatterGlass(c, g, point, dir) {
  if (g.broken) return; g.broken = true;
  g.o.visible = false; for (const m of g.decals) m.parent?.remove(m); g.decals.length = 0;
  const p = point || new THREE.Box3().setFromObject(g.o).getCenter(new THREE.Vector3());
  if (camDist(p) < 90) G.shatter?.(p, dir || new THREE.Vector3(0, -1, 0));
}

// ---------------------------------------------------------------- pneu
function flatTire(c, i, point) {
  const d = D(c); if (d.flat[i] || armored(c) || c.T.tank) return;
  d.flat[i] = true; d.flatN++;
  noise(0.5, 900, 0.35); noise(1.4, 5200, 0.12, 'highpass'); // estouro + ar saindo
  for (let k = 0; k < 8; k++) FX.smoke({ pos: point.clone(), vel: new THREE.Vector3(rnd(-1.5, 1.5), rnd(0.2, 1.2), rnd(-1.5, 1.5)), color: 0x8a8378, size: 0.3, endSize: 1.4, life: 1.1, alpha: 0.4 });
  if (c.driver === 'player') G.announce?.('💥 PNEU FURADO', 'o carro vai puxar para o lado • conserte na oficina 🔧', '#ff9f1c');
  else if (c.driver === 'npc' && Math.random() < 0.6) c.speed *= 0.5;
}

// ---------------------------------------------------------------- amassado (deforma a malha no ponto da batida)
function deform(c, point, strength) {
  const d = D(c); if (!d.panels.length) return;
  const amt = Math.min(0.3, 0.035 + strength * 0.012), R = 0.75 + Math.min(1.1, strength * 0.05);
  const center = c.pos.clone(); center.y = (c.model.position.y || 0) + c.T.h * 0.45;
  const pl = new THREE.Vector3(), cl = new THREE.Vector3(), dir = new THREE.Vector3(), inv = new THREE.Matrix4(), sc = new THREE.Vector3();
  for (const o of d.panels) {
    if (!o.visible || !o.parent) continue;
    if (!o.userData.dmgOwn) { // geometria própria (o modelo é compartilhado entre os carros do mesmo tipo)
      o.geometry = o.geometry.clone(); o.userData.dmgOwn = true;
      o.userData.orig = o.geometry.attributes.position.array.slice();
      o.userData.origN = o.geometry.attributes.normal?.array.slice();
    }
    o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert(); o.getWorldScale(sc);
    const ws = Math.max(1e-4, (Math.abs(sc.x) + Math.abs(sc.y) + Math.abs(sc.z)) / 3);
    pl.copy(point).applyMatrix4(inv); cl.copy(center).applyMatrix4(inv);
    const Rl = R / ws, Al = amt / ws, maxL = 0.42 / ws;
    const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
    if (geo.boundingBox.distanceToPoint(pl) > Rl) continue;
    dir.copy(cl).sub(pl).normalize();
    const P = geo.attributes.position, A = P.array, O = o.userData.orig; let changed = false;
    for (let i = 0; i < A.length; i += 3) {
      const dx = A[i] - pl.x, dy = A[i + 1] - pl.y, dz = A[i + 2] - pl.z, dd = dx * dx + dy * dy + dz * dz;
      if (dd > Rl * Rl) continue;
      const f = 1 - Math.sqrt(dd) / Rl, h = hash(O[i], O[i + 1], O[i + 2]); // mesmo deslocamento nos vértices duplicados = sem rachar a malha
      const k = f * f * Al * (0.6 + 0.8 * h);
      let nx = A[i] + dir.x * k + (h - 0.5) * k * 0.35, ny = A[i + 1] + dir.y * k * 0.6 - k * 0.15, nz = A[i + 2] + dir.z * k;
      const ox = nx - O[i], oy = ny - O[i + 1], oz = nz - O[i + 2], ol = Math.hypot(ox, oy, oz);
      if (ol > maxL) { const s = maxL / ol; nx = O[i] + ox * s; ny = O[i + 1] + oy * s; nz = O[i + 2] + oz * s; }
      A[i] = nx; A[i + 1] = ny; A[i + 2] = nz; changed = true;
    }
    if (changed) { P.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
  }
}

// peça solta (para-choque) cai no chão e fica lá um tempo
function detach(c, part) {
  const d = D(c), o = part.o; if (o.userData.loose) return;
  o.userData.loose = { parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone() };
  G.scene.attach(o);
  const f = c.forward; d.debris.push({ o, t: 0, vel: new THREE.Vector3(f.x * c.speed * 0.4 + rnd(-1.5, 1.5), rnd(2, 4), f.z * c.speed * 0.4 + rnd(-1.5, 1.5)), spin: new THREE.Vector3(rnd(-3, 3), rnd(-2, 2), rnd(-3, 3)) });
  debrisAll.push(d.debris[d.debris.length - 1]);
}
const debrisAll = [];

// ---------------------------------------------------------------- batidas (vem do carros.js)
bus.on('carImpact', ({ car: c, pos, strength }) => {
  if (!c || c.wreck || c.heli || c.boat || c.falling || !c.model) return;
  if (camDist(c.pos) > 140) return;
  const d = D(c), f = c.forward;
  const rel = new THREE.Vector3(pos.x - c.pos.x, 0, pos.z - c.pos.z), front = rel.dot(f) >= 0;
  const p = pos.clone(); p.y = (c.model.position.y || 0) + Math.min(0.75, c.T.h * 0.45);
  deform(c, p, strength);
  if (front) d.front += strength; else d.rear += strength;
  const tot = front ? d.front : d.rear;
  if (strength > 9 || tot > 30) for (const g of d.glass) if (front ? g.front : g.rear) {
    if (strength > 22 || tot > 70) shatterGlass(c, g, null, f.clone().multiplyScalar(front ? 1 : -1));
    else if (!g.broken && Math.random() < 0.7) { const b = new THREE.Box3().setFromObject(g.o), q = b.getCenter(new THREE.Vector3()); q.x += rnd(-0.4, 0.4); q.y += rnd(-0.1, 0.1); hitGlass(c, g, q, f.clone().multiplyScalar(front ? 1 : -1), f, false); }
  }
  if (strength > 8) for (const L of d.lights) if (L.visible) { // farol/lanterna do lado que bateu
    const b = new THREE.Box3().setFromObject(L), q = b.getCenter(new THREE.Vector3());
    if ((q.x - c.pos.x) * f.x + (q.z - c.pos.z) * f.z > 0 === front && Math.random() < 0.6) { L.visible = false; G.shatter?.(q, f); }
  }
  if (tot > 55) for (const b of d.bumpers) if (b.front === front && !b.o.userData.loose && Math.random() < 0.5) detach(c, b);
});

// ---------------------------------------------------------------- tiros (vem do weapons.js -> fx.js)
bus.on('bulletImpact', info => {
  const c = info.hit; if (!c || !c.T || !c.model || c.wreck || c.heli || c.boat || c.falling) return;
  if (camDist(c.pos) > 130) return;
  ray.set(info.origin, info.dir); ray.far = (info.dist || 50) + 8;
  const hits = ray.intersectObject(c.model, true);
  const h = hits.find(x => x.object.isMesh && x.object.visible && !x.object.userData.dmgDecal && x.object !== c.blob && x.object.material?.opacity !== 0);
  if (!h) return;
  const d = D(c), o = h.object;
  const n = h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : info.dir.clone().negate();
  if (n.dot(info.dir) > 0) n.negate();
  const heavy = /escopeta|sniper|metralhadora/.test(info.weaponId || '');
  const g = d.glass.find(x => x.o === o);
  if (g) return hitGlass(c, g, h.point, n, info.dir, heavy);
  const wi = d.wheels.findIndex(w => inside(o, w));
  if (wi >= 0) return flatTire(c, wi, h.point);
  if (d.lights.includes(o)) { o.visible = false; G.shatter?.(h.point, info.dir); return; }
  addDecal(c, 'hole', h.point, n, rnd(0.07, 0.1) * (heavy ? 1.4 : 1));
  if (heavy && Math.random() < 0.5) deform(c, h.point, 3);
});

// ---------------------------------------------------------------- por quadro: pneu furado, peças caindo
const _upd = Car.prototype.update;
Car.prototype.update = function (dt) {
  _upd.call(this, dt);
  const d = this._dmg; if (!d || this.falling) return;
  const body = d.body, low = this._tune?.rebaixado ? 0.07 : 0;
  let sag = 0, roll = 0, pitch = 0, pull = 0;
  if (d.flatN && !this.wreck) {
    d.wheels.forEach((w, i) => {
      if (!d.flat[i]) return;
      const sx = Math.sign(w.position.x) || 0, sz = Math.sign(w.position.z) || 0;
      sag += 0.045; roll += -sx * 0.035; pitch += sz * 0.03; pull += sx * (w.userData.front || i < 2 ? 1.4 : 0.8);
      if (Math.abs(this.speed) > 10 && Math.random() < dt * 25 && camDist(this.pos) < 70) { // aro raspando no asfalto
        const p = w.getWorldPosition(new THREE.Vector3()); p.y = (this.model.position.y || 0) + 0.05;
        FX.sparks(p, null, 3, 0xffc070, 4);
      }
    });
    const sp = Math.abs(this.speed);
    if (sp > 2) this.yaw += pull * 0.05 * Math.min(1, sp / 14) * Math.sign(this.speed) * dt * (this.T.bike ? 0 : 1);
    if (this.T.bike && sp > 4) this.yaw += Math.sin(G.t * 9) * 0.25 * dt; // moto de pneu furado bambeia
    const cap = (this.T.max || 30) * (1 - 0.16 * d.flatN);
    if (this.speed > cap) this.speed -= (this.speed - cap) * Math.min(1, dt * 1.5);
    if (sp > 6 && this.driver === 'player' && Math.random() < dt * 6) G.shake = Math.max(G.shake || 0, 0.06);
  }
  if (body) { body.position.y = d.baseY - sag - low; body.rotation.x = d.baseRX + pitch; if (roll) body.rotation.z += roll; }
};
// explodiu: estoura todos os vidros e amassa bastante
const _blow = Car.prototype.blowUp;
Car.prototype.blowUp = function () {
  const was = this.wreck; _blow.call(this);
  if (was || !this.wreck || !this.model || this.heli || this.boat) return;
  if (camDist(this.pos) > 140) return;
  const d = D(this);
  for (const g of d.glass) shatterGlass(this, g, null, new THREE.Vector3(rnd(-1, 1), 1, rnd(-1, 1)));
  for (const L of d.lights) L.visible = false;
  const f = this.forward;
  for (const s of [1, -1]) deform(this, this.pos.clone().addScaledVector(f, s * this.T.l * 0.45).setY(0.8), 18);
  deform(this, this.pos.clone().setY(this.T.h + 0.3), 14); // teto afunda
};

// peças soltas: caem, quicam e somem depois de 30 s
let lastT = 0;
function stepDebris() {
  const dt = Math.min(0.05, (G.t || 0) - lastT); lastT = G.t || 0; if (dt <= 0) return;
  for (let i = debrisAll.length - 1; i >= 0; i--) {
    const b = debrisAll[i], o = b.o; b.t += dt;
    if (!o.userData.loose) { debrisAll.splice(i, 1); continue; }
    if (!b.rest) {
      b.vel.y -= 20 * dt; o.position.addScaledVector(b.vel, dt);
      o.rotation.x += b.spin.x * dt; o.rotation.y += b.spin.y * dt; o.rotation.z += b.spin.z * dt;
      const gy = floorAt(o.position.x, o.position.z, o.position.y + 1) + 0.08;
      if (o.position.y < gy) { o.position.y = gy; if (b.vel.y < -3) { b.vel.y *= -0.3; b.vel.x *= 0.5; b.vel.z *= 0.5; b.spin.multiplyScalar(0.4); } else b.rest = true; }
    }
    if (b.t > 30) { o.parent?.remove(o); debrisAll.splice(i, 1); }
  }
}
(function loop() { try { stepDebris(); } catch (e) { console.warn('[dano]', e); } requestAnimationFrame(loop); })();

// ---------------------------------------------------------------- conserto (oficina)
export function repararCarro(c) {
  const d = c._dmg;
  c.hp = c.maxHp; c._onFire = 0;
  if (!d) return;
  for (const o of d.panels) if (o.userData.dmgOwn) {
    o.geometry.attributes.position.array.set(o.userData.orig); o.geometry.attributes.position.needsUpdate = true;
    if (o.userData.origN && o.geometry.attributes.normal) { o.geometry.attributes.normal.array.set(o.userData.origN); o.geometry.attributes.normal.needsUpdate = true; }
    o.geometry.computeBoundingSphere();
  }
  for (const g of d.glass) { g.o.visible = true; g.broken = false; g.hits = 0; for (const m of g.decals) m.parent?.remove(m); g.decals.length = 0; }
  for (const L of d.lights) L.visible = true;
  for (const m of d.decals) m.parent?.remove(m); d.decals.length = 0;
  for (const b of d.bumpers) {
    const L = b.o.userData.loose; if (!L) continue;
    b.o.parent?.remove(b.o); L.parent.add(b.o); b.o.position.copy(L.pos); b.o.quaternion.copy(L.quat); b.o.scale.copy(L.scale); b.o.userData.loose = null;
  }
  d.flat.length = 0; d.flatN = 0; d.front = d.rear = 0;
  if (d.body) { d.body.position.y = d.baseY - (c._tune?.rebaixado ? 0.07 : 0); d.body.rotation.x = d.baseRX; }
}
export function nivelDano(c) { // 0 = novo, 1 = destruído (para calcular o preço do conserto)
  const d = c._dmg; const hpK = 1 - Math.max(0, c.hp) / c.maxHp;
  if (!d) return hpK;
  return Math.min(1, hpK * 0.6 + (d.front + d.rear) / 250 + d.flatN * 0.06 + d.glass.filter(g => g.broken || g.hits).length * 0.04 + d.decals.length * 0.004);
}
G.repararCarro = repararCarro;
G.nivelDano = nivelDano;
G.danoPecas = D;
