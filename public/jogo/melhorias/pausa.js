// [battle] MENU DE PAUSA COM ABAS (do PauseMenu.cs da Unity): JOGO • CONTROLES • CONFIGURAÇÕES • CRÉDITOS.
// A marcação fica no index.html (#pause .pz); aqui só a troca de abas e o conteúdo. main.js chama G.pausaAbrir()
// ao pausar e G.pausaAba(±1) com Q/E. No celular é só tocar nas abas (o ⋯ → Pausa dispara KeyP, que chega aqui igual).
// Console: G.pausaAba('creditos') • G.pausaAbrir()
import { G, QUALITY, applyQuality, setVolume } from '../engine.js';
import { saveSettings } from '../settings.js';

const ABAS = ['jogo', 'controles', 'config', 'creditos'];
let aba = 'jogo';
const $ = id => document.getElementById(id);

function mostrar(nova) {
  aba = ABAS.includes(nova) ? nova : 'jogo';
  for (const b of document.querySelectorAll('#pause .pz-tab')) b.classList.toggle('on', b.dataset.aba === aba);
  for (const p of document.querySelectorAll('#pause .pz-page')) p.classList.toggle('on', p.dataset.aba === aba);
  if (aba === 'jogo') estatisticas();
  if (aba === 'controles') controles();
  if (aba === 'config') rapidas();
  if (aba === 'creditos') creditos();
}

// ---------------------------------------------------------------- JOGO: resumo da partida
const t0 = performance.now();
function estatisticas() {
  const el = $('pzStats'); if (!el) return;
  const s = G.stats || {}, min = Math.floor((performance.now() - t0) / 60000);
  const tempo = min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
  el.innerHTML = `<div><b>R$ ${Math.floor(G.money || 0).toLocaleString('pt-BR')}</b>dinheiro</div><div><b>${s.kills || 0}</b>abates</div><div><b>${s.deaths || 0}</b>mortes</div><div><b>${tempo}</b>jogando</div>` + (G.missoes?.diario ? `<button class="pz-diario" style="grid-column:1/-1;margin-top:8px;padding:10px;font-weight:800;cursor:pointer" onclick="G.missoes.diario()">📜 DIÁRIO DE MISSÕES (F2)</button>` : '');
}

// ---------------------------------------------------------------- CONTROLES: os mesmos da tela inicial
// (no celular o celular.js já trocou esse texto pelo dos controles de toque)
function controles() {
  const el = $('pzControles'), src = document.querySelector('#title .bb-foot details .controls');
  if (el && src) el.innerHTML = src.innerHTML;
}

// ---------------------------------------------------------------- CONFIGURAÇÕES: atalhos rápidos + menu completo
const NOME_Q = { baixo: 'BAIXO', medio: 'MÉDIO', alto: 'ALTO', ultra: 'ULTRA' };
function rapidas() {
  const el = $('pzRapidas'); if (!el) return;
  const S = G.settings || {};
  const itens = [
    ['som', '🔊 Som', G.muted ? 'DESLIGADO' : 'LIGADO'],
    ['camera', '🎥 Câmera', G.fp ? '1ª PESSOA' : '3ª PESSOA'],
    ['qualidade', '🎨 Gráficos', NOME_Q[S.qualidade] || String(S.qualidade || '').toUpperCase()],
    ['minimapa', '🗺️ Minimapa', S.mostrarMinimapa ? 'VISÍVEL' : 'ESCONDIDO'],
    ['presentes', '🎁 Tabela de presentes', G.legenda?.nome?.() || 'COMPLETA'],
    ['fps', '📈 Mostrar FPS', S.mostrarFps ? 'SIM' : 'NÃO'],
  ];
  el.innerHTML = itens.map(([k, n, v]) => `<button data-k="${k}"><span>${n}</span><b>${v}</b></button>`).join('');
}
function trocar(k) {
  const S = G.settings || {};
  if (k === 'som') setVolume(G.muted ? 1 : 0); // mesmo valor da tecla K
  if (k === 'camera') { G.fp = !G.fp; G.camPitch = G.fp ? 0 : 0.25; }
  if (k === 'qualidade') { S.qualidade = QUALITY[(QUALITY.indexOf(S.qualidade) + 1) % QUALITY.length]; saveSettings(); applyQuality(); }
  if (k === 'minimapa') { S.mostrarMinimapa = !S.mostrarMinimapa; saveSettings(); const m = $('minimap'); if (m) m.style.display = S.mostrarMinimapa ? '' : 'none'; }
  if (k === 'presentes') { if (G.legenda) G.legenda.ciclo(); else $('legend')?.classList.toggle('hide'); } // completa → compacta → escondida
  if (k === 'fps') { S.mostrarFps = !S.mostrarFps; saveSettings(); const f = $('fps'); if (f) f.style.display = S.mostrarFps ? '' : 'none'; }
  rapidas();
}

// ---------------------------------------------------------------- CRÉDITOS: os mesmos da tela inicial
function creditos() {
  const el = $('pzCreditos'), src = document.querySelector('#title .bb-cred');
  if (el && src && !el.innerHTML) el.innerHTML = src.innerHTML;
}

// ---------------------------------------------------------------- eventos (clique e toque)
function ligar() {
  const pz = document.querySelector('#pause .pz'); if (!pz) return setTimeout(ligar, 300);
  pz.addEventListener('click', e => {
    const t = e.target.closest?.('.pz-tab'); if (t) { mostrar(t.dataset.aba); return; }
    const r = e.target.closest?.('#pzRapidas button'); if (r) trocar(r.dataset.k);
  });
}
ligar();

G.pausaAbrir = () => mostrar('jogo');
G.pausaAba = d => {
  if (typeof d === 'string') return mostrar(d);
  mostrar(ABAS[(ABAS.indexOf(aba) + d + ABAS.length) % ABAS.length]);
};
