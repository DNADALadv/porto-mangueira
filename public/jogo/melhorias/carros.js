// =====================================================================================
// SUGESTÃO 3 — CARROS: FUMAÇA, FOGO, PNEU, ESCAPAMENTO, FAÍSCA E EXPLOSÃO DE CINEMA
//
// Referência: GTA V. Antes eram bolinhas cinza. Agora:
//  • estágios de dano no capô: vapor branco (60%) → fumaça cinza grossa (35%) →
//    fumaça preta + FOGO no motor (18%). Pegando fogo, o carro explode sozinho em ~5 s
//    (dá tempo de sair correndo — o aviso "🔥 SAIA DO CARRO!" aparece na tela);
//  • escapamento soltando fumacinha (mais forte ao acelerar parado, e no frio da noite);
//  • fumaça de pneu de verdade em freada, cavalo-de-pau e arrancada (Shift + W parado);
//  • batida: faíscas de metal raspando, cacos e poeira no ponto do choque;
//  • na chuva, os pneus levantam spray de água;
//  • explosão: bola de fogo que sobe, coluna de fumaça preta que dura, marca queimada no
//    chão, destroços, e o carro É ARREMESSADO para cima girando antes de cair;
//  • carcaça continua queimando ~12 s e depois só fumega.
// =====================================================================================
import { G, THREE } from '../engine.js';
import { Car } from '../vehicles.js';
import { collideCircle } from '../world.js';
import { FX, bus, rnd, camDist, floorAt } from './fx.js';

const _v = new THREE.Vector3();
const NEAR = 140; // só gasta partícula com carro perto da câmera

function local(c, x, y, z) { // ponto no espaço do carro (x = lado, z = frente)
  const f = c.forward, s = _v.set(f.z, 0, -f.x);
  return new THREE.Vector3(c.pos.x + s.x * x + f.x * z, (c.pos.y || 0) + y, c.pos.z + s.z * x + f.z * z);
}

function damageFx(c, dt) {
  const k = c.hp / c.maxHp, T = c.T;
  if (k >= 0.6 || T.bike) return;
  const hood = local(c, rnd(-0.3, 0.3), T.h * 0.85, T.l * 0.36);
  const back = c.forward.multiplyScalar(-c.speed * 0.6);
  const wind = new THREE.Vector3(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3)).add(back);
  if (k < 0.18) { // preta + fogo
    if (Math.random() < dt * 22) FX.smoke({ pos: hood, vel: wind.clone().setY(rnd(2.5, 4)), color: 0x151515, endColor: 0x2e2e2e, size: 0.7, endSize: rnd(3.5, 5.5), life: rnd(3, 4.5), alpha: 0.85, lift: 0.5, drag: 0.5 });
    if (Math.random() < dt * 40) FX.glow({ pos: hood.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), -0.15, rnd(-0.4, 0.4))), vel: wind.clone().setY(rnd(1.5, 3)), color: 0xffb040, endColor: 0xff3000, size: rnd(0.5, 0.9), endSize: 0.15, life: rnd(0.3, 0.55), alpha: 0.9 });
  } else if (k < 0.35) {
    if (Math.random() < dt * 14) FX.smoke({ pos: hood, vel: wind.clone().setY(rnd(1.8, 3)), color: 0x4a4a4a, endColor: 0x6a6a6a, size: 0.45, endSize: rnd(2, 3), life: rnd(2, 3), alpha: 0.65, lift: 0.4 });
  } else if (Math.random() < dt * 9) {
    FX.smoke({ pos: hood, vel: wind.clone().setY(rnd(1.2, 2.2)), color: 0xdadada, endColor: 0xffffff, size: 0.3, endSize: rnd(1.2, 1.8), life: rnd(1.2, 1.8), alpha: 0.4, lift: 0.3 });
  }
}

function exhaust(c, dt, throttle) {
  if (!c.driver || c.T.bike && Math.random() < 0.5) return;
  const rate = 3 + throttle * (Math.abs(c.speed) < 8 ? 14 : 4);
  if (Math.random() > dt * rate) return;
  const p = local(c, c.T.w * 0.3, 0.35, -c.T.l / 2 - 0.1);
  const cold = 0.3 + 0.5 * (G.night || 0) + (G.raining ? 0.25 : 0); // condensação no frio/chuva
  FX.smoke({ pos: p, vel: c.forward.multiplyScalar(-1.5 - Math.abs(c.speed) * 0.2).add(new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.2, 0.6), rnd(-0.2, 0.2))), color: 0xb0b0b0, endColor: 0xdddddd, size: 0.12, endSize: 0.9, life: rnd(0.8, 1.4), alpha: 0.12 + cold * 0.25 * (0.5 + throttle), lift: 0.3, drag: 1.5 });
}

function tires(c, dt, skid, burnout) {
  const T = c.T, rear = [-1, 1].map(sx => local(c, sx * T.w * 0.42, 0.2, -T.l * 0.32));
  if (skid || burnout) {
    for (const p of rear) if (Math.random() < dt * (burnout ? 30 : 18)) FX.smoke({ pos: p, vel: new THREE.Vector3(rnd(-1, 1), rnd(0.3, 1.2), rnd(-1, 1)).addScaledVector(c.forward, burnout ? -4 : -c.speed * 0.15), color: 0xe8e8e8, endColor: 0xf4f4f4, size: 0.5, endSize: rnd(3, 5), life: rnd(2, 3.2), alpha: burnout ? 0.55 : 0.4, lift: 0.25, drag: 1.2 });
  }
  if (G.raining && Math.abs(c.speed) > 8) {
    for (const p of rear) if (Math.random() < dt * 20) FX.drop({ pos: p.setY(0.15), vel: c.forward.multiplyScalar(-c.speed * 0.15).add(new THREE.Vector3(rnd(-1, 1), rnd(1.5, 3.5), rnd(-1, 1))), color: 0x9fb8cc, size: rnd(0.02, 0.05), life: 0.8, gravity: 14, alpha: 0.6 });
  }
}

function crashFx(c, lost) {
  const p = local(c, rnd(-0.6, 0.6), 0.7, c.T.l * 0.5 * Math.sign(c.speed || 1));
  FX.sparks(p, null, Math.min(30, 6 + lost * 1.5), 0xffd080, 6 + lost * 0.3);
  for (let i = 0; i < Math.min(14, lost); i++) FX.drop({ pos: p, vel: new THREE.Vector3(rnd(-4, 4), rnd(1, 5), rnd(-4, 4)), color: i % 3 ? 0x8fb6c8 : 0x222222, size: rnd(0.03, 0.08), life: 2, gravity: 16, alpha: 0.9 });
  for (let i = 0; i < 4; i++) FX.smoke({ pos: p, vel: new THREE.Vector3(rnd(-2, 2), rnd(0, 1.5), rnd(-2, 2)), color: 0x9a9080, size: 0.5, endSize: 2.4, life: 1.4, alpha: 0.35 });
  bus.emit('carImpact', { car: c, pos: p, strength: lost });
}

// ---------------------------------------------------------------- explosão + carcaça voando
function blowFx(c) {
  // a explosão em si (fogo, fumaça, faíscas, marca no chão) vem do FX.explosion — pelo engine.js
  // com o patch opcional, ou daqui mesmo se o patch não foi aplicado
  if (G._fxExpT !== G.t) FX.explosion(c.pos.clone().setY(1), c.T.tank ? 1.6 : 1.1);
  // carcaça voa (GTA): sobe girando e cai
  if (!c.T.tank && !c.T.bus) c._fly = { vy: rnd(7, 10), y: c.pos.y || 0, rx: 0, rz: 0, wx: rnd(-2.5, 2.5), wz: rnd(-3, 3), vx: rnd(-2, 2), vz: rnd(-2, 2) };
  c._burn = 12; c._smolder = 70;
}

function wreckStep(c, dt) {
  const m = c.model;
  if (c._fly) {
    const F = c._fly;
    F.vy -= 22 * dt; F.y += F.vy * dt; c.pos.x += F.vx * dt; c.pos.z += F.vz * dt;
    if (collideCircle(c.pos, c.T.w * 0.5, F.y, true)) { F.vx *= -0.3; F.vz *= -0.3; } // [battle] carcaça voando não entra na parede
    F.rx += F.wx * dt; F.rz += F.wz * dt;
    const gy = floorAt(c.pos.x, c.pos.z, F.y + 1);
    if (F.y <= gy) {
      F.y = gy;
      if (F.vy < -4) { F.vy *= -0.25; F.wx *= 0.4; F.wz *= 0.4; F.vx *= 0.5; F.vz *= 0.5; bus.emit('carImpact', { car: c, pos: c.pos.clone(), strength: 12 }); FX.sparks(c.pos.clone().setY(0.3), null, 16); }
      else { // assenta: de rodas para baixo ou capotado, o que estiver mais perto
        F.vy = 0; F.vx = F.vz = 0;
        const snap = a => Math.round(a / Math.PI) * Math.PI;
        F.rx += (snap(F.rx) - F.rx) * Math.min(1, dt * 6); F.rz += (snap(F.rz) - F.rz) * Math.min(1, dt * 6);
        F.wx = F.wz = 0;
        if (Math.abs(F.rx - snap(F.rx)) < 0.01 && Math.abs(F.rz - snap(F.rz)) < 0.01) { F.done = true; }
      }
    }
    const flipped = Math.cos(F.rx) * Math.cos(F.rz) < 0 ? c.T.h : 0; // capotado: o teto encosta no chão
    m.rotation.order = 'YXZ'; m.rotation.set(F.rx, c.yaw, F.rz);
    m.position.set(c.pos.x, F.y + flipped, c.pos.z);
    if (F.done) c._fly = null;
  }
  if (camDist(c.pos) > NEAR * 1.5) return;
  const top = c.pos.clone().setY((c._fly?.y || 0) + c.T.h * 0.7);
  if (c._burn > 0) {
    c._burn -= dt;
    if (Math.random() < dt * 35) FX.glow({ pos: top.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.3, 0.3), rnd(-1.5, 1.5))), vel: new THREE.Vector3(rnd(-0.5, 0.5), rnd(2, 4), rnd(-0.5, 0.5)), color: 0xffb040, endColor: 0xff2000, size: rnd(0.7, 1.3), endSize: 0.2, life: rnd(0.4, 0.8), alpha: 0.9 });
    if (Math.random() < dt * 22) FX.smoke({ pos: top.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), 0.8, rnd(-0.8, 0.8))), vel: new THREE.Vector3(rnd(-1, 1), rnd(2, 3.5), rnd(-1, 1)), color: 0x111111, endColor: 0x3a3836, size: 1.4, endSize: rnd(6, 10), life: rnd(5, 7), alpha: 0.85, lift: 0.5, drag: 0.35, fadeIn: 0.05 });
  } else if (c._smolder > 0) {
    c._smolder -= dt;
    if (Math.random() < dt * 5) FX.smoke({ pos: top, vel: new THREE.Vector3(rnd(-0.3, 0.3), rnd(1, 2), rnd(-0.3, 0.3)), color: 0x3a3a3a, endColor: 0x777777, size: 0.6, endSize: rnd(3, 4), life: rnd(3, 4), alpha: 0.45 * Math.min(1, c._smolder / 20), lift: 0.5 });
  }
}

// ---------------------------------------------------------------- liga na classe Car
const _blow = Car.prototype.blowUp;
Car.prototype.blowUp = function () {
  const was = this.wreck; _blow.call(this);
  if (!was && this.wreck) { blowFx(this); this._onFire = 0; }
};

const _update = Car.prototype.update;
Car.prototype.update = function (dt) {
  if (this.falling || this.heli || this.boat) return _update.call(this, dt);
  if (this.wreck) { _update.call(this, dt); wreckStep(this, dt); return; }
  const before = this.speed;
  _update.call(this, dt);
  if (this.wreck) return; // explodiu neste quadro
  const near = camDist(this.pos) < NEAR;
  const k = G.keys || {}, mine = this.driver === 'player';
  const throttle = mine ? ((k.KeyW || k.ArrowUp) ? 1 : 0) : (this.driver ? 0.3 : 0);
  // batida: perdeu velocidade de repente sem estar freando
  const lost = Math.abs(before) - Math.abs(this.speed);
  if (lost > 6 && !(mine && k.Space) && Math.abs(before) > 8) crashFx(this, lost);
  // pegando fogo: explode sozinho em ~5 s (GTA)
  const hk = this.hp / this.maxHp;
  if (hk < 0.18 && !this.T.tank && !this.T.bike) {
    if (!this._onFire) { this._onFire = G.t; if (mine) G.announce?.('🔥 O CARRO ESTÁ PEGANDO FOGO!', 'saia agora — F', '#ff6a00'); }
    this.hp -= this.maxHp * 0.035 * dt;
    if (this.hp <= 0) this.blowUp();
  }
  if (!near) return;
  damageFx(this, dt);
  exhaust(this, dt, throttle);
  if (mine && !this.T.tank) {
    const skid = (k.Space && Math.abs(this.speed) > 9) || (Math.abs(this.steer) > 0.65 && Math.abs(this.speed) > 16);
    const burnout = throttle > 0 && this.speed >= 0 && this.speed < 6 && (k.ShiftLeft || k.ShiftRight);
    tires(this, dt, skid, burnout);
  } else tires(this, dt, false, false);
};

export const Carros = { blowFx };
