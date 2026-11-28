// Proteções de teclado durante a partida.
// O Ctrl agora é usado no jogo (empinar a moto). O navegador tem atalhos com Ctrl:
//  - Ctrl+S (salvar página), Ctrl+D (favoritos), Ctrl+F (buscar)... são bloqueados aqui;
//  - Ctrl+W (fechar aba) o Chrome NÃO deixa bloquear: em vez de fechar direto, ele pergunta "Sair do site?".
import { G } from '../engine.js';

const BLOQ = new Set(['KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyE', 'KeyR', 'KeyP', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyB', 'KeyO', 'KeyY', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyM', 'KeyQ', 'KeyI', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => {
  if (G.started && (e.ctrlKey || e.metaKey) && BLOQ.has(e.code)) e.preventDefault();
}, true);
addEventListener('beforeunload', e => {
  if (G.started && !G.player?.dead) { e.preventDefault(); e.returnValue = ''; }
});
