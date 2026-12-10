// Battle Boys — ENTRAR NO CARRO como no GTA: o personagem anda até a porta do motorista, vira para o carro,
// estica a mão na maçaneta (animação Interact), ouve-se a porta abrir e bater, o carro balança e só então ele senta.
// Carro andando com motorista NPC: puxa o motorista para fora (como antes). Moto, helicóptero, lancha e tanque continuam diretos.
import { G, THREE, angleDiff } from '../engine.js';
import { Player } from '../player.js';
import { playClip } from '../models.js';
import { collideCircle } from '../world.js';

const V = THREE.Vector3;
let ac = null;
function clack(open) { // porta: estalo da maçaneta + batida abafada
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); const a = ac, t = a.currentTime, v = (G.muted ? 0 : 1) * (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
    const n = Math.floor(a.sampleRate * 0.25), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * (open ? 0.015 : 0.05)));
    const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = open ? 3200 : 420; const g = a.createGain(); g.gain.value = (open ? 0.25 : 0.6) * v;
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
    if (!open) { const o = a.createOscillator(), og = a.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); og.gain.setValueAtTime(0.35 * v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + 0.2); }
  } catch {}
}
const direct = c => c.heli || c.boat || c.T.bike || c.T.tank || c.T.bus || Math.abs(c.speed) > 3;
const _enter = Player.prototype.enterCar;
Player.prototype.enterCar = function (car) {
  if (this._entering || direct(car) || G.interior || !this.model?.actions?.Interact || G.settings?.entradaRapida) return _enter.call(this, car);
  this._entering = { car, t: 0, phase: 'walk' };
};
const _upd = Player.prototype.update;
Player.prototype.update = function (dt) {
  const E = this._entering; if (!E) return _upd.call(this, dt);
  const c = E.car, m = this.model, f = c.forward, side = new V(f.z, 0, -f.x);
  const door = c.pos.clone().addScaledVector(side, c.T.w / 2 + 0.5).addScaledVector(f, c.T.l * 0.06); door.y = this.pos.y;
  // cancela: carro sumiu, explodiu, saiu andando ou o jogador apertou para andar para trás
  if (c.wreck || !G.cars.includes(c) || Math.abs(c.speed) > 4 || this.dead || this.pos.distanceTo(door) > 9 || G.keys.KeyS) { this._entering = null; return _upd.call(this, dt); }
  E.t += dt;
  // câmera continua com o mouse
  const M = G.mouse, sens = G.settings?.sensibilidade || 1; G.camYaw -= M.dx * 0.0025 * sens; G.camPitch = Math.max(-0.35, Math.min(1.1, G.camPitch + M.dy * 0.002 * sens * (G.settings?.inverterY ? -1 : 1))); M.dx = M.dy = 0; // respeita "inverter mouse"
  if (E.phase === 'walk') {
    const to = door.clone().sub(this.pos); to.y = 0; const d = to.length();
    if (d > 0.12 && E.t < 1.4) {
      const step = Math.min(d, 5.2 * dt); to.normalize(); this.pos.addScaledVector(to, step); collideCircle(this.pos, 0.35, this.pos.y + 0.05);
      this.yaw += angleDiff(this.yaw, Math.atan2(to.x, to.z)) * (1 - Math.exp(-dt * 14));
      if (!playClip(m, 'Run', 0.15, 1.1)) playClip(m, 'Walk', 0.15);
    } else { E.phase = 'open'; E.t = 0; }
  } else if (E.phase === 'open') {
    this.yaw += angleDiff(this.yaw, Math.atan2(-side.x, -side.z)) * (1 - Math.exp(-dt * 16)); // de frente para a porta
    playClip(m, 'Interact', 0.12, 1.6);
    if (!E.clicked && E.t > 0.18) { E.clicked = true; clack(true); }
    if (E.t > 0.5) {
      this._entering = null; clack(false);
      c.pitch = (c.pitch || 0) + 0.012; c.roll = (c.roll || 0) - 0.03; // o carro balança quando ele senta
      return _enter.call(this, c);
    }
  }
  m.root.position.copy(this.pos); m.root.rotation.set(0, this.yaw, 0); m.root.visible = !G.fp;
  this.updateCamera(dt);
};
