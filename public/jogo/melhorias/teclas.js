// Proteções de teclado durante a partida.
// Empinar a moto agora é Q (o Ctrl foi abandonado). O navegador tem atalhos com Ctrl:
//  - Ctrl+S (salvar página), Ctrl+D (favoritos), Ctrl+F (buscar)... são bloqueados aqui;
//  - Ctrl+W (fechar aba) o Chrome NÃO deixa bloquear: em vez de fechar direto, ele pergunta "Sair do site?".
import { G } from '../engine.js';

const BLOQ = new Set(['KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyE', 'KeyR', 'KeyP', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyB', 'KeyO', 'KeyY', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyM', 'KeyQ', 'KeyI', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => {
  if (G.started && (e.ctrlKey || e.metaKey) && BLOQ.has(e.code)) e.preventDefault();
}, true);

// Empinar/descer agora é a tecla Q (antes era Ctrl, e Ctrl + W fechava a aba no meio da live).
// Q segurado liga o mesmo "Ctrl" interno do jogo (moto empina, voo/dragão desce). Shift+Q continua trocando a qualidade.
// O Ctrl de verdade deixa de fazer efeito na partida, para ninguém apertar Ctrl com o W pressionado.
const ehCampo = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
addEventListener('keydown', e => {
  if (!G.started) return;
  if (e.code === 'ControlLeft' || e.code === 'ControlRight') { e.stopImmediatePropagation(); if (G.keys) G.keys[e.code] = false; return; }
  if (e.code === 'KeyQ' && !e.shiftKey && !ehCampo() && !G.paused && !G.shopOpen && G.keys) G.keys.ControlLeft = true;
}, true);
addEventListener('keyup', e => {
  if (e.code === 'KeyQ' && G.keys) G.keys.ControlLeft = false;
  if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && G.started) e.stopImmediatePropagation();
}, true);
addEventListener('blur', () => { if (G.keys) G.keys.ControlLeft = false; });

// Em tela cheia, pede ao navegador para entregar ao jogo teclas que viram atalhos (ex.: Ctrl+W)
document.addEventListener('fullscreenchange', () => {
  try { if (document.fullscreenElement) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyT', 'KeyN', 'KeyR', 'KeyF', 'Tab'])?.catch?.(() => {}); else navigator.keyboard?.unlock?.(); } catch {}
});
addEventListener('beforeunload', e => {
  if (G.started && !G.player?.dead) { e.preventDefault(); e.returnValue = ''; }
});
