// RÁDIO DO CARRO — 6 estações (BATTLE FM = músicas livres para a live), tecla T troca (1→2→3→4→5→desligado).
// Ordem de prioridade de cada estação:
//  1) as músicas da pasta assets/radio/<estação>/ (MP3, OGG ou M4A colocados por você);
//  2) AO VIVO: rádios brasileiras reais do gênero, tocando pela internet (diretório público radio-browser.info);
//  3) sem internet: batida instrumental gerada na hora no estilo da estação.
import { G } from '../engine.js';

export const ESTACOES = [
  { id: 'livre', nome: 'BATTLE FM', estilo: 'funk', cor: '#30d158', tags: [], livre: true }, // [battle] 15 músicas liberadas para live (Kevin MacLeod, CC BY 4.0) — não derruba a live por direitos autorais
  // [sons] músicas brasileiras liberadas do jogo da Unity (só CC0/CC BY/CC BY-ND/domínio público, sem alteração; nenhuma NC)
  { id: 'unity', nome: 'BRASIL LIVRE FM', estilo: 'sertanejo', cor: '#0a84ff', tags: [], livre: true, creditos: {
    'bill-brasil-meu-brasil': ['Meu Brasil', 'Bill Brasil', 'CC BY-ND 2.5 BR'], 'bill-brasil-na-praia': ['Na Praia', 'Bill Brasil', 'CC BY-ND 2.5 BR'],
    'bill-brasil-quem-e-voce': ['Quem É Você', 'Bill Brasil', 'CC BY-ND 2.5 BR'], 'bill-brasil-roda-gigante': ['Roda Gigante', 'Bill Brasil', 'CC BY-ND 2.5 BR'],
    'bill-brasil-o-grande-poeta': ['O Grande Poeta (instrumental)', 'Bill Brasil', 'domínio público'],
    'zezinho-fernandes-samba-brazil': ['Samba Brazil', 'Zezinho Fernandes', 'CC BY 4.0'],
    'marcos-oliva-brasileiro': ['Brasileiro', 'Marcos Oliva', 'CC BY-ND 2.0'], 'marcos-oliva-free-bossa-jazz': ['Free Bossa Jazz', 'Marcos Oliva e Free Bossa Jazz Trio', 'CC BY-ND 2.0'],
    'joao-viola-e-juliano-lampiaozinho': ['Lampiãozinho', 'João Viola e Juliano', 'CC BY 3.0'], 'joao-viola-e-juliano-tempo-de-avanco': ['Tempo de Avanço', 'João Viola e Juliano', 'CC BY 3.0'],
  } },
  { id: 'funk', nome: 'PANCADÃO FM', estilo: 'funk', cor: '#ff2d55', tags: ['funk', 'funk carioca', 'baile funk', 'hits'] },
  { id: 'piseiro', nome: 'PISEIRO PRESSÃO', estilo: 'piseiro', cor: '#ffd60a', tags: ['piseiro', 'forró', 'forro', 'arrocha'] },
  { id: 'sertanejo', nome: 'SERTANEJO BRUTO', estilo: 'sertanejo', cor: '#ff9f0a', tags: ['sertanejo', 'sertanejo universitário'] },
  { id: 'trap', nome: 'TRAP DA QUEBRADA', estilo: 'trap', cor: '#bf5af2', tags: ['trap', 'rap', 'hip hop', 'hip-hop'] },
  { id: 'tecnobrega', nome: 'TECNOBREGA DO PARÁ', estilo: 'tecnobrega', cor: '#25f4ee', tags: ['tecnobrega', 'brega', 'brega funk', 'aparelhagem'] },
];

// ---------- áudio ----------
let ac = null, master = null, out = null;
function audio() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  out = ac.createGain(); out.gain.value = 0;
  master = ac.createGain(); master.gain.value = 0.9;
  master.connect(comp); comp.connect(out); out.connect(ac.destination);
  return ac;
}
const vol = () => (G.muted ? 0 : (G.settings?.volRadio ?? 0.7) * ((G.settings?.volumeGeral ?? 0.8) / 0.8)); // rádio também segue o volume geral

// ---------- etiqueta na tela ----------
let tag = null, tagT = 0;
function mostrar(linha1, linha2, cor) {
  if (!tag) {
    tag = document.createElement('div'); tag.id = 'radioTag';
    tag.style.cssText = 'position:fixed;top:22px;left:50%;transform:translateX(-50%);z-index:12;pointer-events:none;text-align:center;font:800 20px/1.25 "Segoe UI",Arial;letter-spacing:.22em;color:#fff;text-shadow:0 2px 8px #000;opacity:0;transition:opacity .35s';
    document.body.appendChild(tag);
  }
  tag.innerHTML = `<span style="color:${cor || '#fff'}">${linha1}</span>${linha2 ? `<br><span style="font:500 13px 'Segoe UI',Arial;letter-spacing:.12em;color:#ddd">${linha2}</span>` : ''}`;
  tag.style.opacity = 1; tagT = 3.2;
}

// ---------- músicas da pasta ----------
const listas = {};
async function lista(id) {
  if (listas[id]) return listas[id];
  let arq = [];
  try { const r = await fetch('/api/radio/' + id); if (r.ok) arq = (await r.json()).files || []; } catch {}
  if (!arq.length) try { const r = await fetch(`/jogo/assets/radio/${id}/lista.json`); if (r.ok) arq = await r.json(); } catch {}
  arq = arq.filter(f => /\.(mp3|ogg|m4a|wav|opus)$/i.test(f));
  for (let i = arq.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arq[i], arq[j]] = [arq[j], arq[i]]; } // embaralha
  return (listas[id] = { arq, i: 0 });
}
let el = null, elSrc = null;
function tocarArquivo(est, L) {
  audio();
  if (!el) { el = new Audio(); el.crossOrigin = 'anonymous'; elSrc = ac.createMediaElementSource(el); elSrc.connect(master); }
  const f = L.arq[L.i % L.arq.length];
  el.src = `/jogo/assets/radio/${est.id}/${encodeURIComponent(f)}`;
  el.onended = () => { L.i++; if (atual === est) tocarArquivo(est, L); };
  el.onerror = () => { L.i++; if (atual === est && L.i < L.arq.length * 2) tocarArquivo(est, L); };
  el.play().catch(() => {});
  const cr = est.creditos?.[f.replace(/\.[^.]+$/, '')]; // [sons] título, autor e licença de cada música
  mostrar('📻 ' + est.nome, cr ? `${cr[0]} — ${cr[1]} (${cr[2]})` : f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) + (est.livre ? ' — Kevin MacLeod (CC BY 4.0)' : ''), est.cor);
}

// ---------- rádios reais ao vivo (diretório público radio-browser.info) ----------
const API = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
const vivos = {};
async function radiosDe(est) {
  if (vivos[est.id]) return vivos[est.id];
  const achadas = new Map();
  for (const tag of est.tags) {
    for (const base of API) {
      try {
        const r = await fetch(`${base}/json/stations/search?countrycode=BR&tag=${encodeURIComponent(tag)}&order=votes&reverse=true&limit=8&hidebroken=true`, { signal: AbortSignal.timeout(6000) });
        if (!r.ok) continue;
        for (const s of await r.json()) if (s.url_resolved && !achadas.has(s.url_resolved)) achadas.set(s.url_resolved, { nome: s.name.trim(), url: s.url_resolved, votos: (s.votes || 0) + (s.clickcount || 0), https: s.url_resolved.startsWith('https') });
        break;
      } catch {}
    }
  }
  // as mais ouvidas primeiro; https antes (funciona também no jogo online)
  const lista = [...achadas.values()].sort((a, b) => (b.https - a.https) || (b.votos - a.votos)).slice(0, 10);
  return (vivos[est.id] = { lista, i: 0 });
}
let vivo = null; // elemento <audio> da rádio ao vivo (fora do WebAudio: as rádios não liberam CORS)
function tocarVivo(est, R) {
  return new Promise(res => {
    if (atual !== est || R.i >= R.lista.length) return res(false);
    const st = R.lista[R.i];
    vivo ||= new Audio(); vivo.volume = 0;
    let ok = false;
    const falha = () => { if (ok) return; ok = true; R.i++; vivo.onplaying = vivo.onerror = null; tocarVivo(est, R).then(res); };
    const t = setTimeout(falha, 9000); // rádio que não responde em 9 s: pula para a próxima
    vivo.onerror = () => { clearTimeout(t); falha(); };
    vivo.onplaying = () => { if (ok) return; ok = true; clearTimeout(t); vivo.onerror = () => { R.i++; if (atual === est) sintonizar(est); }; mostrar('📻 ' + est.nome, 'ao vivo • ' + st.nome.slice(0, 40), est.cor); res(true); };
    vivo.src = st.url; vivo.play().catch(() => { clearTimeout(t); falha(); });
  });
}

// ---------- batida gerada na hora ----------
// cada estilo: andamento, escala, progressões e o desenho de 16 passos de cada instrumento
const ESTILO = {
  funk:       { bpm: 130, menor: true,  kick: [0, 6, 8, 14], clap: [4, 12], tom: [3, 7, 10, 11, 13], hat: [2, 6, 10, 14], baixo: [0, 6, 8, 14], lead: 'stab', voz: 'vox' },
  piseiro:    { bpm: 152, menor: false, kick: [0, 8], clap: [4, 12], shaker: true, hat: [], baixo: [0, 3, 8, 11], lead: 'teclado' },
  sertanejo:  { bpm: 96,  menor: false, kick: [0, 7, 8], clap: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], baixo: [0, 6, 8, 14], lead: 'sanfona', violao: true },
  trap:       { bpm: 140, menor: true,  kick: [0, 7, 10], clap: [8], hat: 'rolo', baixo: [0, 10], lead: 'sino', b808: true },
  tecnobrega: { bpm: 136, menor: false, kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], baixo: [2, 6, 10, 14], lead: 'arpejo', laser: true },
};
const PROG_MAIOR = [[0, 5, 3, 4], [0, 4, 5, 3], [5, 3, 0, 4], [0, 3, 4, 3]];
const PROG_MENOR = [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 6], [0, 0, 5, 6]];
const ESC_MAIOR = [0, 2, 4, 5, 7, 9, 11], ESC_MENOR = [0, 2, 3, 5, 7, 8, 10];
const NOMES = ['Calor de Belém', 'Rolê na Orla', 'Avenida Doca', 'Baile do Porto', 'Pôr do Sol no Ver-o-Peso', 'Madrugada no Centro', 'Vai Descendo', 'Sextou', 'Tá Pegando Fogo', 'Na Garupa', 'Grave no Talo', 'Paredão', 'Chuva de Março', 'Sem Freio'];

let gen = null; // { est, st, passo, prox, timer, ... }
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
let ruidoBuf = null;
function ruido() {
  if (ruidoBuf) return ruidoBuf;
  ruidoBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = ruidoBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return ruidoBuf;
}
function env(g, t, a, peak, dec, sus = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + dec); }
function osc(tipo, f, t, dur, peak, dest, a = 0.005, det = 0) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = tipo; o.frequency.setValueAtTime(f, t); o.detune.value = det;
  env(g, t, a, peak, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + dur + 0.05); return o;
}
function kick(t, dest, forte = 1) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); env(g, t, 0.002, 0.95 * forte, 0.32); o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.45); }
function chiado(t, dest, f, q, peak, dur, tipo = 'bandpass') { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = ruido(); fl.type = tipo; fl.frequency.value = f; fl.Q.value = q; env(g, t, 0.002, peak, dur); s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); }
function clap(t, dest) { for (let i = 0; i < 3; i++) chiado(t + i * 0.011, dest, 1500, 0.9, 0.45, 0.09); chiado(t + 0.03, dest, 1300, 0.7, 0.3, 0.2); }
function tom(t, dest, f) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); env(g, t, 0.002, 0.5, 0.16); o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.25); }

function novaFaixa(st) {
  const raiz = 45 + Math.floor(Math.random() * 7); // A2..D#3
  const esc = st.menor ? ESC_MENOR : ESC_MAIOR;
  const prog = (st.menor ? PROG_MENOR : PROG_MAIOR)[Math.floor(Math.random() * 4)];
  // motivo de melodia: 2 compassos (32 passos), repetido com variação
  const ritmos = [[0, 3, 6, 8, 11, 14], [0, 2, 4, 7, 10, 12], [0, 4, 6, 8, 12, 14], [0, 3, 6, 10, 12]];
  const motivo = []; let grau = 4;
  for (let c = 0; c < 2; c++) for (const p of ritmos[Math.floor(Math.random() * ritmos.length)]) { grau = Math.max(0, Math.min(9, grau + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)])); motivo.push({ p: c * 16 + p, g: grau, d: Math.random() < 0.3 ? 2 : 1 }); }
  return { raiz, esc, prog, motivo, compassos: 40, nome: NOMES[Math.floor(Math.random() * NOMES.length)] };
}
const nota = (F, grau, oit = 0) => F.raiz + 12 * (oit + Math.floor(grau / 7)) + F.esc[((grau % 7) + 7) % 7];

function agendar(g) {
  const st = g.st, F = g.faixa, T = 60 / st.bpm / 4; // duração de 1 passo (semicolcheia)
  while (g.prox < ac.currentTime + 0.18) {
    const t = g.prox, p = g.passo % 16, comp = Math.floor(g.passo / 16), d = g.bus;
    const sec = comp < 4 ? 'intro' : comp >= 24 && comp < 28 ? 'quebra' : comp >= F.compassos - 2 ? 'fim' : 'cheio';
    const acorde = F.prog[Math.floor(comp / 1) % 4], r = nota(F, acorde);
    const swing = st.estilo === 'sertanejo' || st.estilo === 'piseiro' ? (p % 2 ? T * 0.12 : 0) : 0, tt = t + swing;
    // bateria
    if (sec !== 'quebra' && st.kick.includes(p)) kick(tt, d, sec === 'intro' ? 0.7 : 1);
    if (sec === 'cheio' && st.clap.includes(p)) clap(tt, d);
    if (st.tom && sec !== 'intro' && st.tom.includes(p)) tom(tt, d, [180, 150, 120][p % 3]);
    if (st.hat === 'rolo') { if (sec !== 'intro' && (p % 2 === 0 || (comp % 4 === 3 && p >= 12))) chiado(tt, d, 9000, 0.6, p % 4 ? 0.12 : 0.2, 0.03, 'highpass'); }
    else if (st.hat.includes(p)) chiado(tt, d, 8500, 0.7, 0.16, st.estilo === 'tecnobrega' ? 0.12 : 0.04, 'highpass');
    if (st.shaker) chiado(tt, d, 6000, 1.2, p % 4 === 2 ? 0.16 : 0.08, 0.05, 'highpass');
    // baixo
    if (sec !== 'intro' && st.baixo.includes(p)) {
      if (st.b808) { const o = osc('sine', hz(r - 12), tt, T * 7, 0.9, d, 0.003); o.frequency.exponentialRampToValueAtTime(hz(r - 12) * 0.97, tt + T * 7); }
      else { const f2 = st.estilo === 'sertanejo' && p >= 8 ? nota(F, acorde + 4) : r; osc(st.estilo === 'tecnobrega' ? 'sawtooth' : 'triangle', hz(f2 - 12), tt, T * 1.6, st.estilo === 'tecnobrega' ? 0.22 : 0.55, g.grave); }
    }
    // harmonia
    if (st.violao && p % 2 === 0 && sec !== 'quebra') [0, 2, 4].forEach((k, i) => osc('triangle', hz(nota(F, acorde + k, 1)), tt + i * 0.012, T * 1.2, 0.09, d));
    if (st.lead === 'stab' && [0, 3, 6, 10].includes(p) && sec === 'cheio') [0, 2, 4].forEach(k => osc('square', hz(nota(F, acorde + k, 1)), tt, T * 0.7, 0.05, g.brilho));
    if (st.voz === 'vox' && sec === 'cheio' && comp % 2 === 1 && [8, 11].includes(p)) chiado(tt, d, 900, 6, 0.35, 0.12); // "vocal" picotado
    if (st.laser && p === 0 && comp % 4 === 0 && sec !== 'intro') { const o = osc('sawtooth', 1800, tt, 0.35, 0.08, g.brilho); o.frequency.exponentialRampToValueAtTime(220, tt + 0.35); }
    // melodia (só no "cheio": as partes repetem o motivo de 2 compassos)
    if (sec === 'cheio' || (sec === 'quebra' && st.lead !== 'arpejo')) {
      const pos = g.passo % 32;
      for (const n of F.motivo) if (n.p === pos) {
        const m = nota(F, n.g + (comp % 8 >= 4 ? 2 : 0), 1);
        if (st.lead === 'teclado') { osc('sawtooth', hz(m), tt, T * 1.5 * n.d, 0.09, g.brilho, 0.01, 6); osc('square', hz(m), tt, T * 1.5 * n.d, 0.05, g.brilho, 0.01, -6); }
        else if (st.lead === 'sanfona') { osc('sawtooth', hz(m), tt, T * 2 * n.d, 0.07, g.brilho, 0.03, 8); osc('sawtooth', hz(m), tt, T * 2 * n.d, 0.07, g.brilho, 0.03, -8); }
        else if (st.lead === 'sino') osc('sine', hz(m + 12), tt, T * 4, 0.16, d, 0.002);
        else if (st.lead === 'stab') osc('triangle', hz(m + 12), tt, T * 1.2, 0.1, d);
      }
      if (st.lead === 'arpejo' && p % 2 === 0) osc('sawtooth', hz(nota(F, acorde + [0, 2, 4, 7][(p / 2) % 4], 1)), tt, T * 0.9, 0.06, g.brilho, 0.003);
    }
    g.passo++; g.prox += T;
    if (g.passo >= F.compassos * 16) { g.passo = 0; g.faixa = novaFaixa(st); if (atual === g.est) mostrar('📻 ' + g.est.nome, g.faixa.nome + ' • instrumental', g.est.cor); }
  }
}
function tocarGerado(est) {
  audio();
  if (gen) { clearInterval(gen.timer); try { gen.bus.disconnect(); } catch {} gen = null; } // [battle] não deixa gerador antigo órfão
  const st = { ...ESTILO[est.estilo], estilo: est.estilo };
  const bus = ac.createGain(); bus.gain.value = 0.55; bus.connect(master);
  const grave = ac.createBiquadFilter(); grave.type = 'lowpass'; grave.frequency.value = 420; grave.connect(bus);
  const brilho = ac.createBiquadFilter(); brilho.type = 'lowpass'; brilho.frequency.value = 3200; brilho.connect(bus);
  gen = { est, st, bus, grave, brilho, passo: 0, prox: ac.currentTime + 0.08, faixa: novaFaixa(st) };
  gen.timer = setInterval(() => gen && agendar(gen), 25);
  mostrar('📻 ' + est.nome, gen.faixa.nome + ' • instrumental', est.cor);
}

// ---------- controle ----------
let atual = null, carro = null;
function parar() {
  if (el) { el.pause(); el.onended = el.onerror = null; }
  if (vivo) { vivo.pause(); vivo.onplaying = vivo.onerror = null; vivo.removeAttribute('src'); vivo.load(); }
  if (gen) { clearInterval(gen.timer); const b = gen.bus; b.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => b.disconnect(), 400); gen = null; }
}
async function sintonizar(est) {
  parar(); atual = est;
  if (!est) { mostrar('📻 RÁDIO DESLIGADO', 'T liga e troca a estação', '#888'); return; }
  mostrar('📻 ' + est.nome, 'sintonizando…', est.cor);
  const L = await lista(est.id);
  if (atual !== est) return;
  if (L.arq.length) return tocarArquivo(est, L);
  if (G.settings?.radioAoVivo !== false) {
    const R = await radiosDe(est);
    if (atual !== est) return;
    if (R.lista.length && R.i >= R.lista.length) R.i = 0;
    if (R.lista.length && await tocarVivo(est, R)) return;
    if (atual !== est) return;
  }
  tocarGerado(est);
}
export function proximaEstacao() {
  if (!G.player?.inCar) return;
  const i = atual ? ESTACOES.indexOf(atual) : -1, n = i + 1 >= ESTACOES.length ? null : ESTACOES[i + 1];
  if (carro) carro.radio = n ? n.id : 'off';
  sintonizar(n);
}

// tecla T (só dentro de veículo)
addEventListener('keydown', e => { if (e.code === 'KeyT' && !e.repeat && G.started && !G.paused && !e.ctrlKey && document.activeElement?.tagName !== 'INPUT') proximaEstacao(); });

let dicaDada = false;
function tick() {
  requestAnimationFrame(tick);
  const P = G.player, c = P?.inCar && !P.inCar.T?.tank ? P.inCar : null;
  // entrou num veículo: liga a rádio dele (cada carro "lembra" a estação; carro novo começa numa aleatória)
  if (c !== carro) {
    carro = c;
    if (c) {
      { const op = G.settings?.radioAoVivo ? ESTACOES : ESTACOES.filter(e => e.livre); c.radio ??= op[Math.floor(Math.random() * op.length)].id; } // [hud] carro novo começa numa estação livre (sem direitos autorais na live)
      sintonizar(c.radio === 'off' ? null : ESTACOES.find(e => e.id === c.radio));
      if (!dicaDada) { dicaDada = true; setTimeout(() => G.feed?.('📻 <b>T</b> troca a estação de rádio', 'help'), 1500); }
    } else { parar(); atual = null; }
  }
  // volume: abaixa no pause/mapa, some fora do carro
  if (ac) {
    const alvo = carro && atual && !G.paused && !G.mapOpen ? vol() : 0;
    out.gain.setTargetAtTime(alvo, ac.currentTime, 0.12);
    if (alvo > 0 && ac.state === 'suspended') ac.resume();
  }
  if (vivo) { const alvo = carro && atual && !G.paused && !G.mapOpen ? vol() * 0.85 : 0; vivo.volume += (alvo - vivo.volume) * 0.15; }
  if (tag && tagT > 0 && (tagT -= 1 / 60) <= 0) tag.style.opacity = 0;
}
requestAnimationFrame(tick);
window.__radio = { ESTACOES, proximaEstacao, get atual() { return atual?.id || null; }, get vivo() { return vivo && !vivo.paused ? vivo.src : null; } };
