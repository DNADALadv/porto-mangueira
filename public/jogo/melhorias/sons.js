// =====================================================================================
// SONS DO JOGO DA UNITY (SoundBank.cs / AudioFx.cs / Footsteps.cs / AmbientAudio.cs)
//
//  • TIROS REAIS por arma, com 2 variações e versão "de longe" (> 45 m): pistola, submetralhadora,
//    fuzil AK, escopeta, fuzil de precisão; minigun em som contínuo enquanto atira.
//    Gravações do Freesound e da "Free Firearm Sound Library" — CC0 (domínio público).
//  • KATANA (golpe e corte), GRANADAS (pino, quique, estouro da granada de luz + zumbido).
//  • PASSOS por superfície: água rasa (respingo) e areia da praia (mais abafado).
//  • AMBIENTE: ondas perto do mar (sul) e vento no alto/em alta velocidade.
//  • SIRENE da polícia, dinheiro e pegar item; impactos de bala (metal/concreto/madeira).
// Tudo é baixado DEPOIS da tela de carregamento (não atrasa a entrada); até lá valem os sons antigos.
// Arquivos: assets/sons/unity/*.mp3 (96 kbps mono, ~1 MB no total).
// =====================================================================================
import { G, THREE, playSample, setLoop, loadSoundFiles, hasSound, sfx } from '../engine.js';
import { terrainH, WATER_Y, HALF } from '../world.js';
import { bus } from './fx.js';

const D = 'unity/';
/* (tiros de pistola/SMG/fuzil/escopeta/sniper da Unity ficaram de fora: origem não documentada — essas armas usam os sons de antes) */
const ARQ = ['lmg', 'minigun_loop', 'flashbang',
  'faca_swing', 'faca_corte', 'impacto_concreto', 'impacto_metal', 'impacto_madeira', 'clique_vazio', 'pegar', 'dinheiro', 'ui_clique', 'pente',
  'ondas_loop', 'vento_loop', 'sirene_loop', 'passo_agua1', 'passo_agua2', 'passo_agua3', 'whoosh'];
let pronto = false;
(function esperar() {
  if (G.started) { loadSoundFiles(ARQ, 'unity').then(() => { pronto = true; }); return; }
  setTimeout(esperar, 1500);
})();

const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const tem = n => pronto && hasSound(D + n);
const toca = (n, o) => tem(n) && playSample(D + n, o);
function longe(pos, m) { return pos && G.camera && Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z) > m; }

// ---------------------------------------------------------------- tiros
const TIRO = {
  minigun: { perto: ['lmg'], longe: ['lmg'], vol: 0.55, wet: 0.12, var: 0.08 }, // NPC/outro jogador; o seu usa o som contínuo
};
let miniAte = 0;
function shot(kind, pos) {
  if (!pronto) return false;
  if (kind === 'minigun' && !pos && tem('minigun_loop')) { miniAte = performance.now() + 110; setLoop(D + 'minigun_loop', 0.55, 1, 'fx'); return true; }
  const T = TIRO[kind]; if (!T) return false;
  const far = longe(pos, 45), n = pick(far ? T.longe : T.perto);
  return !!toca(n, { pos, vol: T.vol * (far ? 0.75 : 1), rate: rnd(1 - (T.var || 0.04), 1 + (T.var || 0.04)), wet: far ? T.wet * 0.5 : T.wet, maxD: T.maxD || 240 });
}
setInterval(() => { if (miniAte && performance.now() > miniAte) { miniAte = 0; setLoop(D + 'minigun_loop', 0, 1, 'fx'); } }, 50);

// ---------------------------------------------------------------- passos por superfície
let passoI = 0;
function step() {
  if (!pronto) return false;
  const P = G.player; if (!P || G.interior) return false;
  const x = P.pos.x, z = P.pos.z;
  if (z > HALF + 17 && terrainH(x, z) < WATER_Y + 0.02 && P.pos.y < WATER_Y + 0.35) return !!toca('passo_agua' + (1 + (passoI++ % 3)), { vol: 0.32, rate: rnd(0.9, 1.1), wet: 0 });
  if (z > HALF + 17) { playSample(pick(['passo1', 'passo2', 'passo3', 'passo4']), { vol: 0.17, rate: rnd(0.72, 0.82), wet: 0 }); return true; } // areia: mais grave e abafado
  return false;
}

// ---------------------------------------------------------------- ambiente: ondas e vento
let ultimo = new THREE.Vector3(), vel = 0;
setInterval(() => {
  if (!pronto || !G.camera) return;
  const c = G.camera.position, v = Math.min(80, c.distanceTo(ultimo) / 0.2); ultimo.copy(c); vel += (v - vel) * 0.25;
  const on = G.started && !G.paused && !G.mapOpen && !G.interior && !G.muted ? 1 : 0;
  const praia = Math.min(1, Math.max(0, 1 - (HALF + 40 - c.z) / 140));
  const alto = Math.min(1, Math.max(0, (c.y - 25) / 60));
  setLoop(D + 'ondas_loop', on * praia * 0.5);
  setLoop(D + 'vento_loop', on * Math.min(1, alto + vel / 70) * 0.3);
}, 200);

// ---------------------------------------------------------------- impactos de bala (por cima do som sintetizado do som.js)
let ultImp = 0;
bus.on('surfaceHit', s => {
  const now = performance.now(); if (!pronto || now - ultImp < 45) return; ultImp = now;
  const n = s.kind === 'metal' ? 'impacto_metal' : s.kind === 'concreto' || s.kind === 'asfalto' ? 'impacto_concreto' : s.kind === 'vidro' ? null : 'impacto_madeira';
  if (n) toca(n, { pos: s.pos, vol: 0.3, rate: rnd(0.85, 1.15), wet: 0.05, maxD: 70 });
});

// ---------------------------------------------------------------- zumbido no ouvido (granada de luz)
let zac = null;
function zumbido(k) {
  if (G.muted) return;
  try {
    zac ||= new (window.AudioContext || window.webkitAudioContext)(); if (zac.state === 'suspended') zac.resume();
    const t = zac.currentTime, dur = 2 + k * 4, vg = (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
    for (const [f, g] of [[3900, 0.06], [4350, 0.025]]) {
      const o = zac.createOscillator(), e = zac.createGain(); o.frequency.value = f;
      e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g * k * vg + 0.0002, t + 0.05); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(e); e.connect(zac.destination); o.start(t); o.stop(t + dur + 0.1);
    }
  } catch {}
}

G.somExtra = {
  get temCorte() { return tem('faca_swing'); },
  shot,
  step,
  reload(id) { if (id === 'granada' || id === 'flashbang') { toca('pegar', { vol: 0.6, wet: 0 }) || sfx.click?.(); return true; } return false; },
  siren(pos) { return !!toca('sirene_loop', { pos, vol: 0.45, wet: 0.15, maxD: 160 }); },
  cash() { return !!toca('dinheiro', { vol: 0.55, wet: 0 }); },
  pickup() { return !!toca('pegar', { vol: 0.6, wet: 0 }); },
  golpe(pos) { return !!toca('faca_swing', { pos, vol: 0.75, rate: rnd(0.78, 0.9), wet: 0 }); },
  corte(pos) { return !!toca('faca_corte', { pos, vol: 0.9, rate: rnd(0.85, 1), wet: 0.05 }); },
  pino(pos) { toca('ui_clique', { pos, vol: 0.5, wet: 0, maxD: 20 }); toca('whoosh', { pos, vol: 0.35, rate: 1.3, wet: 0, maxD: 25 }); },
  quique(pos, k) { toca('impacto_metal', { pos, vol: 0.15 + 0.4 * k, rate: rnd(1.3, 1.6), wet: 0, maxD: 40 }); },
  flash(pos) { if (!toca('flashbang', { pos, vol: 1.2, wet: 0.35, maxD: 260 })) playSample('explosao_longe', { pos, vol: 1, rate: 1.6, wet: 0.3 }); },
  zumbido,
};
