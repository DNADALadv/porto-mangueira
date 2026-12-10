// ACROBACIA (inspirado em Marvel's Spider-Man): efeitos do pouso e do mergulho.
// A física fica no player.js (marcada com [acrobacia]); aqui ficam poeira, rachado no chão, som e vento.
import { G, THREE } from '../engine.js';
import { FX, onFrame, rnd } from './fx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- som próprio (pancada do pouso e vento do mergulho) ----------
let ac = null, ruido = null, vento = null;
function A() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  ruido = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = ruido.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}
const volume = () => (G.muted ? 0.0001 : Math.max(0.0001, ((G.settings?.volumeGeral ?? 0.8) / 0.8) * (G.settings?.volumeEfeitos ?? 1))); // respeita as configurações de volume
function pancada(k) {
  const c = A(), t = c.currentTime, g = 0.25 + 0.55 * k;
  const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
  og.gain.setValueAtTime(g * volume(), t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(og); og.connect(c.destination); o.start(t); o.stop(t + 0.4);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), sg = c.createGain(); s.buffer = ruido; f.type = 'lowpass'; f.frequency.value = 700 + 900 * k;
  sg.gain.setValueAtTime(g * 0.6 * volume(), t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.3); s.connect(f); f.connect(sg); sg.connect(c.destination); s.start(t); s.stop(t + 0.35);
}
function ventoLiga(on) {
  const c = A();
  if (on && !vento) {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = ruido; s.loop = true;
    f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6; g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(); vento = { s, f, g };
  } else if (!on && vento) { const v = vento; vento = null; v.g.gain.setTargetAtTime(0, c.currentTime, 0.15); setTimeout(() => v.s.stop(), 600); }
}

// ---------- pouso ----------
G.onLand = (pos, v, k, roll) => {
  if (ac?.state === 'suspended') ac.resume();
  pancada(roll ? k * 0.5 : k);
  // anel de poeira saindo pelos lados
  const n = Math.round(10 + 22 * k), floorY = pos.y + 0.1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-0.15, 0.15), sp = 3 + 7 * k;
    FX.smoke({ pos: V(pos.x + Math.cos(a) * 0.4, floorY, pos.z + Math.sin(a) * 0.4), vel: V(Math.cos(a) * sp, rnd(0.2, 1.2), Math.sin(a) * sp), drag: 3.2, size: 0.5, endSize: 1.8 + 1.5 * k, life: 0.8 + 0.7 * k, alpha: 0.62, color: 0xb3a894, lift: 0.3, keep: i % 2 === 0 });
  }
  // pouso de herói (queda de prédio): rachado no chão e o povo foge
  if (k > 0.7 && !roll) {
    FX.decal('scorch', V(pos.x, pos.y, pos.z), undefined, 2.2 + 1.2 * k, 0x2a2622);
    FX.sparks(V(pos.x, floorY, pos.z), null, 10, 0xcfc4b0, 6);
    for (const a of G.actors) if (!a.dead && a.kind === 'civil' && Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) < 12) { a.state = 'flee'; a.fleeFrom = pos.clone(); }
  }
};

// ---------- mergulho ----------
G.onDive = (p, on) => { if (ac?.state === 'suspended') ac.resume(); ventoLiga(on); };
onFrame(dt => {
  const P = G.player;
  if (vento && ac) {
    const s = Math.min(1, Math.max(0, ((P?.spd3 || 0) - 10) / 45));
    vento.g.gain.setTargetAtTime(0.35 * s * volume(), ac.currentTime, 0.1);
    vento.f.frequency.setTargetAtTime(400 + 1400 * s, ac.currentTime, 0.1);
  }
  // riscos de vento passando pela câmera durante o mergulho
  if (P?.diving && G.camera && Math.random() < dt * 40) {
    const cam = G.camera, fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    const p = cam.position.clone().addScaledVector(fwd, rnd(3, 7)).add(V(rnd(-2.5, 2.5), rnd(-2, 2), rnd(-2.5, 2.5)));
    FX.smoke({ pos: p, vel: V(-P.hv.x, 30, -P.hv.z), size: 0.05, endSize: 0.12, life: 0.25, alpha: 0.35, color: 0xffffff, keep: true });
  }
});
