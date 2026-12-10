// ESCAPAMENTO ESPORTIVO dos carros de potência (fastback, esportivo, cupê e viatura):
//  - fogo saindo do escapamento ao trocar de marcha, ao tirar o pé do acelerador em giro alto e no corte de giro;
//  - estalos (pipocos) do escapamento;
//  - ronco esportivo sintetizado com marchas de verdade (o giro sobe, troca e cai), no lugar do motor comum.
import { G, THREE } from '../engine.js';
import { Car } from '../vehicles.js';
import { FX, camDist, rnd } from './fx.js';

const POTENCIA = new Set(['fastback', 'esportivo', 'cupe', 'policia']);
const ehPotente = c => c && POTENCIA.has(c.type) && !c.wreck;
const MARCHAS = [0, 0.13, 0.28, 0.45, 0.63, 0.82, 1.02]; // fração da velocidade máxima no fim de cada marcha
const GIRO_MIN = 900, GIRO_MAX = 7200;

// ---------- som ----------
let ac = null, ruido = null, motor = null;
function A() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  ruido = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = ruido.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}
function distorcao(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }
function criarMotor() {
  const c = A();
  const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
  o1.type = 'sawtooth'; o2.type = 'square'; o3.type = 'sawtooth'; o3.detune.value = 14;
  const mix = c.createGain(), sh = c.createWaveShaper(), lp = c.createBiquadFilter(), ganho = c.createGain(), am = c.createGain(), lfo = c.createOscillator(), lfoG = c.createGain();
  sh.curve = distorcao(6); lp.type = 'lowpass'; lp.Q.value = 3;
  o1.connect(mix); o2.connect(mix); o3.connect(mix);
  const g2 = c.createGain(); g2.gain.value = 0.6; o2.disconnect(); o2.connect(g2); g2.connect(mix);
  mix.connect(sh); sh.connect(lp); lp.connect(am); am.connect(ganho); ganho.connect(c.destination);
  // "borbulhar" de marcha lenta: oscila o volume em baixa rotação
  lfo.frequency.value = 9; lfoG.gain.value = 0; lfo.connect(lfoG); lfoG.connect(am.gain); am.gain.value = 1;
  ganho.gain.value = 0; [o1, o2, o3, lfo].forEach(o => o.start());
  return { o1, o2, o3, lp, ganho, lfoG };
}
function pipoco(forte, longe = 0) {
  if (G.muted) return; const c = A(); if (c.state === 'suspended') c.resume();
  const t = c.currentTime + rnd(0, 0.02), g = (forte ? 0.5 : 0.28) * (1 - longe) * ((G.settings?.volumeGeral ?? 0.8) / 0.8) * (G.settings?.volumeEfeitos ?? 1); // segue o volume dos efeitos
  if (g < 0.02) return;
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), e = c.createGain();
  s.buffer = ruido; bp.type = 'bandpass'; bp.frequency.value = rnd(900, 2200); bp.Q.value = 1.2;
  e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + rnd(0.04, 0.09));
  s.connect(bp); bp.connect(e); e.connect(c.destination); s.start(t, Math.random() * 0.5); s.stop(t + 0.12);
  const o = c.createOscillator(), oe = c.createGain(); o.frequency.setValueAtTime(rnd(90, 140), t); o.frequency.exponentialRampToValueAtTime(40, t + 0.08);
  oe.gain.setValueAtTime(g * 0.9, t); oe.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(oe); oe.connect(c.destination); o.start(t); o.stop(t + 0.12);
}

// ---------- fogo ----------
const _v = new THREE.Vector3();
function ponteiras(c) {
  const T = c.T, f = c.forward, side = new THREE.Vector3(f.z, 0, -f.x), out = [];
  const xs = c.type === 'fastback' ? [-0.45, 0.45] : [-T.w * 0.3, T.w * 0.3], y = c.type === 'fastback' ? 0.5 : 0.36;
  for (const x of xs) out.push(c.pos.clone().addScaledVector(f, -T.l / 2 - 0.08).addScaledVector(side, x).setY(c.pos.y + y));
  return out;
}
let luzI = 0;
function fogo(c, forte) {
  const f = c.forward, vel = f.clone().multiplyScalar(c.speed * 0.9);
  for (const p of ponteiras(c)) {
    const n = forte ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const v = vel.clone().addScaledVector(f, -rnd(4, 9)).add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.2, 0.5), rnd(-0.6, 0.6)));
      const azul = i < 2;
      FX.glow({ pos: p.clone(), vel: v, size: azul ? 0.12 : rnd(0.18, 0.3), endSize: azul ? 0.2 : rnd(0.45, 0.7) * (forte ? 1.3 : 1), life: azul ? 0.05 : rnd(0.07, 0.14), color: azul ? 0x5aa0ff : (i % 2 ? 0xff7a18 : 0xffc040), alpha: 0.95, keep: true });
    }
    FX.smoke({ pos: p.clone(), vel: vel.clone().addScaledVector(f, -2).setY(0.4), size: 0.15, endSize: 0.7, life: 0.5, alpha: 0.25, color: 0x333333, keep: true });
  }
  // clarão: usa uma das luzes de efeito do jogo por um instante
  const L = G.fxLights?.[luzI++ % (G.fxLights?.length || 1)];
  if (L) { L.position.copy(ponteiras(c)[0]); L.color.setHex(0xff8a30); L.intensity = forte ? 14 : 8; L.distance = 10; setTimeout(() => { L.intensity = 0; }, 60); }
}

// ---------- simulação de marchas e eventos ----------
const up0 = Car.prototype.update;
Car.prototype.update = function (dt) {
  up0.call(this, dt);
  if (!ehPotente(this) || this.falling) return;
  const mine = this.driver === 'player';
  const d = camDist(this.pos); if (!mine && d > 60) return;
  const k = G.keys || {};
  const acel = mine ? ((k.KeyW || k.ArrowUp) ? 1 : 0) : (this.driver === 'npc' ? 0.35 : 0);
  const v = Math.abs(this.speed) / this.T.max;
  // marcha atual e giro
  let m = this._marcha || 1;
  while (m < MARCHAS.length - 1 && v > MARCHAS[m]) m++;
  while (m > 1 && v < MARCHAS[m - 1] * 0.92) m--;
  const lo = MARCHAS[m - 1], hi = MARCHAS[m];
  const alvo = GIRO_MIN + Math.max(0, (v - lo * 0.85) / (hi - lo * 0.85)) * (GIRO_MAX - GIRO_MIN) * (acel ? 1 : 0.8);
  const trocou = this._marcha && m > this._marcha;
  this._marcha = m;
  this._giro = (this._giro ?? GIRO_MIN) + (alvo - (this._giro ?? GIRO_MIN)) * Math.min(1, dt * (trocou ? 30 : 6));
  const longe = mine ? 0 : Math.min(1, d / 60);
  // eventos de fogo/estalo
  this._cd = (this._cd || 0) - dt;
  const soltou = this._acel > 0.5 && acel < 0.5 && this._giro > 4200 && Math.abs(this.speed) > 8;
  if (trocou && acel && Math.abs(this.speed) > 6) { fogo(this, true); pipoco(true, longe); this._giro *= 0.62; }
  if (soltou) { this._estalos = Math.round(rnd(3, 6)); this._cd = 0; }
  if (this._estalos > 0 && this._cd <= 0) { this._estalos--; this._cd = rnd(0.07, 0.16); fogo(this, false); pipoco(false, longe); }
  if (acel && v > 0.97 && this._cd <= 0) { this._cd = rnd(0.12, 0.3); fogo(this, false); pipoco(false, longe); } // corte de giro na final
  this._acel = acel;
  // ronco (só do carro do jogador)
  if (mine) atualizarRonco(this, acel, dt);
};

function atualizarRonco(c, acel, dt) {
  if (!motor) motor = criarMotor();
  const t = ac.currentTime, giro = c._giro || GIRO_MIN;
  const f = giro / 60 * 2; // 4 cilindros: 2 explosões por volta
  motor.o1.frequency.setTargetAtTime(f, t, 0.03); motor.o2.frequency.setTargetAtTime(f / 2, t, 0.03); motor.o3.frequency.setTargetAtTime(f * 1.5, t, 0.03);
  motor.lp.frequency.setTargetAtTime(380 + giro * (acel ? 0.32 : 0.16), t, 0.05);
  motor.lfoG.gain.setTargetAtTime(giro < 1800 ? 0.35 : 0.05, t, 0.2);
  motor.ganho.gain.setTargetAtTime(G.muted || G.paused ? 0 : (0.05 + (acel ? 0.09 : 0.03)) * (G.settings?.volumeMotor ?? 0.8) / 0.8 * ((G.settings?.volumeGeral ?? 0.8) / 0.8), t, 0.06); // chave certa: volumeMotor
}
// o motor comum do jogo fica mudo nos carros de potência (o ronco esportivo assume)
G.motorEsportivo = c => ehPotente(c);
// desligou o carro / saiu: silencia o ronco
setInterval(() => {
  if (!motor || !ac) return;
  const c = G.player?.inCar;
  if (!ehPotente(c)) motor.ganho.gain.setTargetAtTime(0, ac.currentTime, 0.1);
}, 150);
