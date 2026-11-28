// Battle Boys — etapa 1: buzina, cavalo de pau, helicóptero que bate de verdade.
import { G, THREE, sfx, spawnParticle } from '../engine.js';
import { Car } from '../vehicles.js';
import { Heli } from '../heli.js';

// ---------- buzina (H dentro do veículo): som de duas notas, gente sai da frente, carros à frente freiam ----------
let actx = null;
function ctx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; }
function hornSound(big) {
  const a = ctx(), t = a.currentTime, out = a.createGain(), filt = a.createBiquadFilter();
  filt.type = 'lowpass'; filt.frequency.value = big ? 1400 : 2400; filt.Q.value = 2;
  const vol = (G.muted ? 0 : 0.22) * (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(vol, t + 0.02); out.gain.setValueAtTime(vol, t + 0.42); out.gain.linearRampToValueAtTime(0, t + 0.5);
  for (const f of big ? [233, 294] : [392, 494]) { // duas notas juntas = buzina de carro
    const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = a.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.005;
    o.connect(filt); o2.connect(filt); o.start(t); o2.start(t); o.stop(t + 0.52); o2.stop(t + 0.52);
  }
  filt.connect(out); out.connect(a.destination);
}
let hornCd = 0;
G.buzina = car => {
  if (hornCd > G.t) return; hornCd = G.t + 0.45;
  hornSound(!!(car.T.bus || car.T.l > 5.5));
  const f = car.forward;
  for (const p of G.actors || []) {
    if (p.dead || p.kind !== 'civil') continue;
    const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z, d = Math.hypot(dx, dz);
    if (d < 18) { p.state = 'flee'; p.fleeFrom = car.pos.clone(); if (d < 9 && Math.random() < 0.5) p.say?.(['CALMA AÍ!', 'JÁ VAI!', 'EITA!', 'BARULHO, HEIN'][Math.floor(Math.random() * 4)], 2); }
  }
  for (const c of G.cars || []) { // carro da frente acelera para sair do caminho
    if (c === car || c.driver !== 'npc') continue;
    const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z, d = Math.hypot(dx, dz);
    if (d < 25 && (dx * f.x + dz * f.z) / (d || 1) > 0.7) c.speed = Math.min((c.T.max || 20) * 0.8, c.speed + 6);
  }
};

// ---------- cavalo de pau: Espaço + virar + acelerar com o carro devagar = gira em volta da roda da frente ----------
const _upd = Car.prototype.update;
Car.prototype.update = function (dt) {
  _upd.call(this, dt);
  if (this.driver !== 'player' || this.wreck || this.T.bike || this.T.tank || this.T.bus || this.falling) return;
  const k = G.keys || {}, steer = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0), gas = k.KeyW || k.ArrowUp;
  if (k.Space && gas && steer && Math.abs(this.speed) < 16) {
    this.donut = Math.min(1, (this.donut || 0) + dt * 2.5);
    this.yaw += steer * this.donut * 2.6 * dt;         // gira forte
    this.speed += (5.5 - this.speed) * Math.min(1, dt * 3); // roda patinando: velocidade baixa e constante
    G.shake = Math.max(G.shake || 0, 0.05);
    if (Math.random() < dt * 40) { // fumaça branca dos pneus de trás
      const f = this.forward, side = new THREE.Vector3(f.z, 0, -f.x);
      for (const sx of [-1, 1]) spawnParticle({ pos: this.pos.clone().addScaledVector(f, -this.T.l * 0.32).addScaledVector(side, sx * this.T.w * 0.42).setY(this.pos.y + 0.25), vel: new THREE.Vector3((Math.random() - 0.5) * 2, 0.6 + Math.random(), (Math.random() - 0.5) * 2), color: 0xe6e6e6, size: 0.6, life: 2.2, grow: 3.5, emissive: false, drag: 1.2 });
    }
    if ((this._donutSnd = (this._donutSnd || 0) - dt) <= 0) { this._donutSnd = 0.26; sfx.skid?.(); }
  } else this.donut = Math.max(0, (this.donut || 0) - dt * 3);
};

// ---------- helicóptero: batida forte em prédio, rocha ou chão = quebra e explode (como carro e moto) ----------
const _hupd = Heli.prototype.update;
Heli.prototype.update = function (dt) {
  const before = this.vel?.length() || 0, vyBefore = this.vy || 0;
  _hupd.call(this, dt);
  if (this.wreck) return;
  const after = this.vel?.length() || 0;
  const lost = before - after;
  if (lost > 14 && before > 18) { // bateu de lado em alta velocidade
    this.damage(lost * 22); G.shake = Math.max(G.shake || 0, 0.9);
    for (let i = 0; i < 20; i++) G.spawnSpark?.(this.pos.clone().setY(this.pos.y + 1.5));
  }
  if (vyBefore < -14 && this.vy >= 0) this.damage(-vyBefore * 25); // caiu de bico no chão
};
