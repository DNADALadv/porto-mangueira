// =====================================================================================
// SUGESTÃO 1 — FÍSICA DE CORPO (ATROPELAMENTO, EXPLOSÃO E QUEDA REALISTA)
//
// Antes: atropelado era "teleportado" 3 m para frente e caía duro de costas, sempre igual.
// Agora (estilo GTA V / RDR2, mas leve, sem motor de física externo):
//  • atropelamento: o corpo é arremessado na direção e na velocidade do carro, sobe, gira
//    no ar, quica no chão, rola e escorrega até parar — quanto mais rápido, mais longe voa;
//  • bate em parede/prédio e ricocheteia (com barulho seco e mancha de sangue — sangue.js);
//  • explosões jogam as pessoas para longe, do centro para fora;
//  • tiro: cai PARA O LADO OPOSTO de quem atirou (escopeta empurra mais), nunca igual;
//  • braços e pernas se debatem no ar e terminam numa pose torta (não um "boneco duro");
//  • quem sobrevive ao atropelamento se levanta mancando e foge;
//  • o carro perde um pouco de velocidade ao bater (massa do corpo).
// =====================================================================================
import { G, THREE } from '../engine.js';
import { Actor } from '../actors.js';
import { Car } from '../vehicles.js';
import { collideCircle } from '../world.js';
import { bus, rnd, floorAt } from './fx.js';

const GRAV = 19.6;            // gravidade "de jogo" (2x a real: o arco fica mais natural na câmera)
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _c = new THREE.Vector3();

// quem pode virar ragdoll: humanos e bichos pequenos (dinossauro, chefão e gigante não voam)
const canRag = a => !a.K.carSmash && !a.K.boss && (a.K.scale || 1) < 1.3 && a.model?.body;

// ---------------------------------------------------------------- de onde veio o golpe?
function impulseFor(a, amount, source) {
  // 1) atropelamento: a fonte é o carro, ou o jogador dirigindo um carro encostado na vítima
  let car = source instanceof Car ? source : null;
  const pc = G.player?.inCar;
  if (!car && source === G.player && pc && !pc.heli && Math.hypot(pc.pos.x - a.pos.x, pc.pos.z - a.pos.z) < pc.T.l / 2 + a.radius + 1.5) car = pc;
  if (car && !car.falling && Math.abs(car.speed) > 4) {
    const v = Math.abs(car.speed), f = car.forward.multiplyScalar(Math.sign(car.speed));
    const side = new THREE.Vector3(f.z, 0, -f.x);
    const off = Math.sign(side.dot(_v.set(a.pos.x - car.pos.x, 0, a.pos.z - car.pos.z))) || 1;
    const vel = f.multiplyScalar(v * rnd(0.75, 0.95)).addScaledVector(side, off * v * rnd(0.12, 0.3));
    vel.y = Math.min(13, 2 + v * rnd(0.22, 0.32)) * (car.T.bike ? 0.7 : 1);
    car.speed *= car.T.bus || car.T.tank ? 0.97 : car.T.bike ? 0.7 : 0.88; // o corpo freia o carro
    if (car.driver === 'player') G.shake = Math.max(G.shake, Math.min(0.5, v / 60));
    bus.emit('runOver', { actor: a, car, speed: v });
    return { vel, spin: v * 0.55, hard: true };
  }
  // 2) explosão neste mesmo quadro (o fx.js anota a posição em G._blast)
  const B = G._blast;
  if (B && Math.abs(B.t - G.t) < 1e-6) {
    const d = Math.hypot(a.pos.x - B.pos.x, a.pos.z - B.pos.z);
    if (d < 16) {
      const k = Math.max(0.15, 1 - d / 16), dir = _v.set(a.pos.x - B.pos.x, 0, a.pos.z - B.pos.z).normalize();
      const vel = dir.clone().multiplyScalar(6 + 16 * k); vel.y = 5 + 9 * k;
      return { vel, spin: 8 + 10 * k, hard: true };
    }
  }
  // 3) tiro / golpe: só empurra (gente não voa com bala); a direção vem do atirador
  if (source?.pos) {
    const hd = a._hitDir; // armas.js guarda a direção exata da bala
    const dir = hd && G.t - hd.t < 0.05 ? _v.set(hd.d.x, 0, hd.d.z).normalize() : _v.set(a.pos.x - source.pos.x, 0, a.pos.z - source.pos.z).normalize();
    const push = Math.min(4.5, 1.2 + amount / 40);
    const vel = dir.clone().multiplyScalar(push); vel.y = 0.6 + Math.random() * 0.6;
    return { vel, spin: 2 + push, hard: false };
  }
  return null;
}

// ---------------------------------------------------------------- ossos e membros
// humanos GLTF (mixamo): pegamos os ossos pelo nome; humanos de caixinha: os pivôs dos membros
function limbsOf(a) {
  if (a._limbs !== undefined) return a._limbs;
  const m = a.model, L = [];
  if (m.gltf) {
    const want = ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'Spine1', 'Neck'];
    m.root.traverse(o => { if (!o.isBone) return; const n = o.name.replace(/^mixamorig:?/, ''); if (want.includes(n)) L.push({ o, n, base: o.quaternion.clone() }); });
  } else if (m.parts) {
    for (const n of ['armL', 'armR', 'legL', 'legR']) if (m.parts[n]) L.push({ o: m.parts[n], n, base: m.parts[n].quaternion.clone() });
  }
  // cada membro ganha uma "pose final" torta e aleatória
  for (const l of L) {
    const arm = /Arm|arm/.test(l.n), leg = /Leg|leg/.test(l.n);
    const amt = arm ? 1.3 : leg ? 0.6 : 0.35;
    l.rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-amt, amt), rnd(-amt * 0.5, amt * 0.5), rnd(-amt, amt))).premultiply(l.base);
    l.w = new THREE.Vector3(rnd(-9, 9), rnd(-5, 5), rnd(-9, 9)); // velocidade do "debater"
  }
  return (a._limbs = L);
}

// ---------------------------------------------------------------- começa o ragdoll
function startRag(a, imp) {
  const m = a.model, sy = m.root.scale.y || 1;
  const hc = m.height * 0.5; // centro do corpo (quadril), em unidades do modelo
  const R = a.rag || {
    y: (a.pos.y || 0) + hc * sy, // altura do quadril no mundo
    q: m.body.quaternion.clone(), w: new THREE.Vector3(), v: new THREE.Vector3(),
    hc, sy, t: 0, rest: 0, ground: false, survivor: false,
  };
  R.v.add(imp.vel);
  // giro no ar: em torno de um eixo deitado, perpendicular ao movimento (cambalhota) + um pouco de pião
  const fwd = _c.set(imp.vel.x, 0, imp.vel.z); if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1); fwd.normalize();
  const axisWorld = new THREE.Vector3().crossVectors(UP, fwd);
  const axisLocal = axisWorld.applyAxisAngle(UP, -m.root.rotation.y); // o corpo vive dentro do root (que já tem o yaw)
  R.w.addScaledVector(axisLocal, imp.spin * rnd(0.8, 1.2)).add(new THREE.Vector3(rnd(-1, 1), rnd(-2, 2), rnd(-1, 1)).multiplyScalar(imp.spin * 0.25));
  R.hard = R.hard || imp.hard; R.rest = 0; R.ground = false;
  a.rag = R;
  if (m.mixer) m.mixer.stopAllAction?.(); // congela a animação: daqui para frente a pose é nossa
  limbsOf(a);
  if (a.bubble) { m.root.remove(a.bubble); a.bubble = null; }
}

// metade da altura do corpo na vertical, conforme a inclinação (em pé ≈ hc, deitado ≈ 0.22)
function halfExtent(R) {
  const upY = Math.abs(_v.set(0, 1, 0).applyQuaternion(R.q).y);
  return (R.hc * upY + 0.24 * Math.sqrt(Math.max(0, 1 - upY * upY))) * R.sy;
}

function stepRag(a, dt) {
  const R = a.rag, m = a.model;
  R.t += dt;
  // ---- movimento
  R.v.y -= GRAV * dt;
  if (!R.ground) R.v.multiplyScalar(1 - 0.05 * dt); // resistência do ar
  a.pos.x += R.v.x * dt; a.pos.z += R.v.z * dt; R.y += R.v.y * dt;
  // ---- parede: ricocheteia
  const ext = halfExtent(R);
  const wall = collideCircle(a.pos, a.radius, R.y - ext + 0.3, true);
  if (wall) {
    const n = _c.set(wall.nx, 0, wall.nz), vn = R.v.dot(n);
    if (vn < 0) {
      if (vn < -5) bus.emit('ragImpact', { actor: a, pos: new THREE.Vector3(a.pos.x, R.y, a.pos.z), normal: n.clone(), speed: -vn, wall: true });
      R.v.addScaledVector(n, -1.35 * vn); R.v.multiplyScalar(0.55); R.w.multiplyScalar(-0.6);
    }
  }
  // ---- chão: quica, rola e escorrega
  const gy = floorAt(a.pos.x, a.pos.z, R.y);
  if (R.y - ext <= gy) {
    R.y = gy + ext;
    if (R.v.y < -4) {
      bus.emit('ragImpact', { actor: a, pos: new THREE.Vector3(a.pos.x, gy, a.pos.z), normal: UP, speed: -R.v.y, wall: false });
      R.v.y *= -0.28; R.v.x *= 0.7; R.v.z *= 0.7; R.w.multiplyScalar(0.6);
    } else {
      R.v.y = 0; R.ground = true;
      const fr = Math.max(0, 1 - 5.5 * dt); R.v.x *= fr; R.v.z *= fr; // atrito com o asfalto
    }
  } else R.ground = false;
  // ---- giro
  if (R.ground) R.w.multiplyScalar(Math.max(0, 1 - 7 * dt));
  const wl = R.w.length();
  if (wl > 1e-4) { _q.setFromAxisAngle(_c.copy(R.w).divideScalar(wl), wl * dt); R.q.multiply(_q).normalize(); }
  // no chão e quase parado: assenta deitado (de bruços ou de costas, o que estiver mais perto)
  const slow = R.ground && Math.hypot(R.v.x, R.v.z) < 0.6 && wl < 1.2;
  if (slow) {
    R.rest += dt;
    const up = _v.set(0, 1, 0).applyQuaternion(R.q); // para onde a "cabeça" aponta
    const flat = new THREE.Vector3(up.x, 0, up.z); if (flat.lengthSq() < 1e-4) flat.set(0, 0, 1); flat.normalize();
    const target = new THREE.Quaternion().setFromUnitVectors(up.clone().normalize(), flat).multiply(R.q);
    R.q.slerp(target, Math.min(1, dt * 4));
  }
  // ---- aplica no modelo: gira o corpo em volta do quadril
  const hc = R.hc;
  m.body.quaternion.copy(R.q);
  _c.set(0, hc, 0); m.body.position.set(0, hc, 0).sub(_c.applyQuaternion(R.q));
  m.root.position.set(a.pos.x, R.y - hc * R.sy, a.pos.z);
  // ---- braços e pernas: debatem no ar, relaxam na pose final no chão
  const k = R.ground ? Math.min(1, dt * 6) : Math.min(1, dt * 3);
  for (const l of a._limbs || []) {
    if (!R.ground) { _q.setFromEuler(new THREE.Euler(l.w.x * dt * 0.3, l.w.y * dt * 0.3, l.w.z * dt * 0.3)); l.o.quaternion.multiply(_q); if (Math.random() < dt * 3) l.w.negate(); }
    l.o.quaternion.slerp(l.rest, R.ground ? k : k * 0.25);
  }
  // ---- sobrevivente: depois de 1,5 s deitado, levanta e foge
  if (!a.dead && R.rest > 1.5) {
    a.rag = null; m.body.quaternion.identity(); m.body.position.set(0, 0, 0);
    for (const l of a._limbs || []) l.o.quaternion.copy(l.base);
    a._limbs = undefined; a.pos.y = gy;
    if (a.kind === 'civil') { a.state = 'flee'; a.fleeFrom = G.player.pos.clone(); }
    if (m.mixer && m.actions?.Run) { m.actions.Run.reset().play(); m.current = 'Run'; }
  }
}

// ---------------------------------------------------------------- liga nas classes do jogo
const _damage = Actor.prototype.damage;
Actor.prototype.damage = function (amount, source) {
  if (this.dead && !this.rag) return _damage.call(this, amount, source);
  const imp = canRag(this) ? impulseFor(this, amount, source) : null;
  const wasDead = this.dead;
  _damage.call(this, amount, source);
  if (!imp) {
    // morreu sem impulso conhecido (queda, carro caindo do céu...): só desaba no lugar
    if (!wasDead && this.dead && canRag(this)) startRag(this, { vel: new THREE.Vector3(rnd(-1, 1), 0.5, rnd(-1, 1)), spin: 2.5, hard: false });
    return;
  }
  if (this.dead && wasDead && !this.rag) return;
  // vivo e o golpe não foi forte (tiro de raspão): só um tranco, sem cair
  if (!this.dead && !imp.hard) { this._flinch = 0.25; return; }
  startRag(this, imp);
};

const _update = Actor.prototype.update;
Actor.prototype.update = function (dt) {
  if (this.rag) {
    stepRag(this, dt);
    if (this.dead) {
      this.deadT += dt;
      if (this.deadT > 18) this.model.root.position.y -= (this.deadT - 18) * 0.02; // afunda devagar antes de sumir
    }
    return;
  }
  _update.call(this, dt);
  // tranco de tiro: o tronco joga para trás por um instante
  if (this._flinch > 0 && !this.dead) {
    this._flinch -= dt;
    this.model.body.rotation.x = -Math.max(0, this._flinch) * 1.2;
    if (this._flinch <= 0) this.model.body.rotation.x = 0;
  }
};

export const Ragdoll = { start: startRag };
