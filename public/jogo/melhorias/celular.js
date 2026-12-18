// [celular] Controles de toque (celular / tablet, na horizontal), no estilo dos GTA de celular.
// Analógico virtual à esquerda (aparece onde o dedão encosta) = WASD (empurrar até o fim = correr) •
// arrastar na metade direita = câmera • botões à direita: ATIRAR (segurar, e arrastar o dedo também mira), MIRAR,
// PULAR, RECARREGAR, ARMA (toque = próxima, segurar = roda de armas), GRANADA, ENTRAR/SAIR, E (acende quando
// há algo para interagir) • no carro: FREIO DE MÃO, NITRO, BUZINA/EMPINAR • helicóptero: SUBIR/DESCER •
// botão ⋯ abre as ações raras (mapa, rádio, herói, dragão...). Os menus (lojas, mapa) ganham um ✕ para fechar.
// Tudo vira as MESMAS teclas e cliques do jogo (eventos sintéticos), igual ao gamepad.js: nenhum módulo precisa mudar.
// Liga sozinho em celular/tablet; para testar no PC: ?celular=1 (e ?celular=0 desliga à força).
import { G } from '../engine.js';

const Q = new URLSearchParams(location.search).get('celular');
const mm = q => { try { return matchMedia(q).matches; } catch { return false; } };
const EH_TOQUE = Q === '1' ? true : Q === '0' ? false
  : (mm('(pointer: coarse)') && mm('(hover: none)')) || (navigator.maxTouchPoints > 0 && !mm('(any-pointer: fine)'));
// (o "iniciar()" é chamado no fim do arquivo, depois que todas as constantes existem)

function iniciar() {
  G.toque = true;
  document.documentElement.classList.add('toque'); document.body.classList.add('toque');

  // ---------------------------------------------------------------- sem trava do mouse no celular
  // Não existe pointer lock no toque: o jogo passa a se considerar sempre "travado" (o engine só aceita clique assim)
  // e pedir a trava vira nada. Assim o main.js nunca recebe "pointerlockchange" e não pausa sozinho.
  try { Element.prototype.requestPointerLock = function () { return Promise.resolve(); }; } catch {}
  try { Document.prototype.exitPointerLock = function () {}; } catch {} // [celular] sem trava do mouse: não deixa o jogo achar que soltou
  G.locked = true;
  // mouse de verdade (testando no PC com ?celular=1, ou eventos de compatibilidade do toque) não mexe na câmera nem atira:
  // só os eventos que este arquivo cria (isTrusted = false) chegam ao jogo
  for (const t of ['mousedown', 'mouseup', 'mousemove']) addEventListener(t, e => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  // gestos do navegador: pinça (iPhone ignora user-scalable=no), toque duplo, menu do toque longo
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest?.('#bigmapCv')) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault());
  // app em segundo plano (trocou de app, bloqueou a tela): pausa, como acontecia ao soltar o mouse no PC
  document.addEventListener('visibilitychange', () => { soltarTudo(); if (document.hidden && G.started && !G.paused && !G.shopOpen && !G.mapOpen) tocar('KeyP'); });

  css(); montar(); mapaToque(); telaInicial();
  document.getElementById('legend')?.classList.add('hide'); // tabela de presentes começa fechada (⋯ → Presentes abre)
  requestAnimationFrame(quadro);
}

// ---------------------------------------------------------------- eventos sintéticos (teclado e mouse do jogo)
function tecla(code, tipo, extra) {
  dispatchEvent(new KeyboardEvent(tipo, { code, key: code.replace(/^Key|^Digit/, ''), bubbles: true, cancelable: true, ...extra }));
}
// toque rápido: aperta e solta um pouco depois (partes do jogo leem G.keys no quadro: precisa durar pelo menos 1 quadro)
function tocar(code, extra) { tecla(code, 'keydown', extra); setTimeout(() => tecla(code, 'keyup', extra), 90); }
const canvas = () => G.renderer?.domElement || document.querySelector('#game canvas');
function mouse(tipo, button) {
  const c = canvas(); if (!c) return;
  c.dispatchEvent(new MouseEvent(tipo, { button, buttons: tipo === 'mousedown' ? [1, 4, 2][button] : 0, bubbles: true, cancelable: true, view: window, clientX: innerWidth / 2, clientY: innerHeight / 2 }));
}
const segurando = new Set(); // teclas seguradas pelos botões (ex.: Shift do NITRO)

// ---------------------------------------------------------------- câmera
const SENS_BASE = 2.6;
let sensToque = (() => { try { return +localStorage.getItem('bb_toque_sens') || 1; } catch { return 1; } })();
function olhar(dx, dy) {
  const s = SENS_BASE * sensToque, M = G.mouse;
  M.dx += dx * s; M.dy += dy * s * 0.85;
  M.swayX = (M.swayX || 0) + dx * s * 0.5; M.swayY = (M.swayY || 0) + dy * s * 0.5;
}

// ---------------------------------------------------------------- botões (posição fixa, ação muda com o modo)
// geometria dentro do bloco do canto inferior direito: [tamanho, right, bottom]
const SLOTS = {
  atirar: [84, 6, 8], pular: [62, 100, 0], mirar: [60, 14, 104], recarregar: [54, 104, 74], granada: [54, 82, 140],
  arma: [56, 172, 4], extra: [54, 172, 70], carro: [58, 14, 176], e: [54, 84, 206],
};
const A = { // ações
  tiro: { tipo: 'tiro', ico: '🔫', txt: 'ATIRAR' },
  mira: { tipo: 'mira', ico: '🎯', txt: 'MIRAR' },
  pular: { tecla: 'Space', seg: 1, ico: '⤒', txt: 'PULAR' },
  recarregar: { tecla: 'KeyR', ico: '🔄', txt: 'RECARR.' },
  granada: { tipo: 'granada', ico: '💣', txt: 'GRANADA' },
  arma: { tipo: 'arma', ico: '🔁', txt: 'ARMA' },
  entrar: { tecla: 'KeyF', ico: '🚗', txt: 'ENTRAR' },
  sair: { tecla: 'KeyF', ico: '🚪', txt: 'SAIR' },
  e: { tecla: 'KeyE', ico: '✋', txt: 'E' },
  freio: { tecla: 'Space', seg: 1, ico: '🅿️', txt: 'FREIO' },
  nitro: { tecla: 'ShiftLeft', seg: 1, ico: '🚀', txt: 'NITRO' },
  buzina: { tecla: 'KeyH', ico: '📯', txt: 'BUZINA' },
  empinar: { tecla: 'KeyQ', seg: 1, ico: '🏍️', txt: 'EMPINAR' },
  descerVoo: { tecla: 'KeyQ', seg: 1, ico: '⬇', txt: 'DESCER' },
  subir: { tecla: 'Space', seg: 1, ico: '⬆', txt: 'SUBIR' },
  descer: { tecla: 'ShiftLeft', seg: 1, ico: '⬇', txt: 'DESCER' },
  descerOnibus: { tecla: 'KeyG', ico: '🚏', txt: 'DESCER' },
};
function modoAtual() {
  const P = G.player; if (!P) return { k: 'pe' };
  if (P.ride || P.carona) return { k: 'passageiro', atirar: A.tiro, arma: A.arma, carro: A.descerOnibus };
  const c = P.inCar;
  if (c?.heli) return { k: 'heli', atirar: A.tiro, pular: A.subir, mirar: A.descer, arma: A.arma, carro: A.sair };
  if (c) {
    const moto = !!c.T?.bike;
    return { k: 'carro' + (moto ? 'm' : ''), atirar: A.tiro, pular: A.freio, mirar: A.nitro, recarregar: A.recarregar, granada: A.granada, arma: A.arma, extra: moto ? A.empinar : A.buzina, carro: A.sair, e: A.e };
  }
  return { k: 'pe' + (P.flying ? 'v' : ''), atirar: A.tiro, pular: A.pular, mirar: A.mira, recarregar: A.recarregar, granada: A.granada, arma: A.arma, extra: P.flying ? A.descerVoo : null, carro: A.entrar, e: A.e };
}

const botoes = {}; // slot -> { el, cfg, pid, t0, lx, ly, roda, timer }
let bloco, zona, joyBase, joyPino, maisBtn, maisPainel, fecharBtn, girarBox, gire;

function montar() {
  const mk = (tag, id, cls, html, pai = document.body) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html) e.innerHTML = html; pai.appendChild(e); return e; };
  zona = mk('div', 'tqZona');
  joyBase = mk('div', 'tqJoy', '', '', zona); joyPino = mk('div', 'tqPino', '', '', joyBase);
  bloco = mk('div', 'tqBotoes');
  for (const [slot, [s, r, b]] of Object.entries(SLOTS)) {
    const el = mk('div', '', 'tqBtn', '<i></i><b></b>', bloco);
    el.style.cssText = `--s:${s}px;right:${r}px;bottom:${b}px`;
    const bt = botoes[slot] = { el, cfg: null, pid: null };
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (bt.pid != null || !bt.cfg) return;
      try { el.setPointerCapture(e.pointerId); } catch {}
      bt.pid = e.pointerId; bt.lx = e.clientX; bt.ly = e.clientY; bt.t0 = performance.now(); bt.ativa = bt.cfg;
      el.classList.add('on'); apertar(bt);
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerId !== bt.pid) return;
      const dx = e.clientX - bt.lx, dy = e.clientY - bt.ly; bt.lx = e.clientX; bt.ly = e.clientY;
      if (bt.ativa?.tipo === 'tiro') olhar(dx, dy); // atirando e mirando com o mesmo dedo
      else if (bt.ativa?.tipo === 'arma' && bt.roda) { G.mouse.dx += dx * 2.2; G.mouse.dy += dy * 2.2; } // escolhe na roda
    });
    const fim = e => { if (e.pointerId !== bt.pid) return; bt.pid = null; el.classList.remove('on'); soltar(bt); };
    el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim); el.addEventListener('lostpointercapture', fim);
  }
  // ⋯ ações raras
  maisBtn = mk('div', 'tqMaisBtn', 'tqBtn', '<i>⋯</i>');
  maisPainel = mk('div', 'tqMais');
  const ITENS = [
    ['🗺️', 'Mapa', 'KeyM'], ['📻', 'Rádio', 'KeyT'], ['👁️', '1ª pessoa', 'KeyC'], ['⚡', 'Herói', 'KeyU'], ['🦸', 'Escolher herói', 'KeyU', { shiftKey: true }],
    ['🐉', 'Dragão', 'Digit0'], ['🪝', 'Gancho / teia (segure)', 'KeyX', null, 1], ['💨', 'Esquiva / turbo', 'KeyZ'], ['🏍️', 'Empinar / descer (segure)', 'KeyQ', null, 1],
    ['🚌', 'Ônibus / carona', 'KeyG'], ['🔧', 'Oficina', 'KeyJ'], ['🎣', 'Pesca / loja de armas', 'KeyB'], ['🎁', 'Presentes', 'KeyL'],
    ['🌧️', 'Chuva', 'KeyY'], ['🕒', 'Hora do dia', 'KeyN'], ['🔊', 'Som', 'KeyK'], ['🎙️', 'Microfone', 'KeyI'], ['💬', 'Chat', 'Enter'],
    ['⚙️', 'Configurações', 'KeyO'], ['⏸️', 'Pausa', 'KeyP'],
  ];
  maisPainel.innerHTML = `<div class="tqGrade">${ITENS.map(([ic, t], i) => `<div class="tqItem" data-i="${i}"><i>${ic}</i><b>${t}</b></div>`).join('')}</div>
    <div class="tqSens"><span>📷 Sensibilidade da câmera</span><div class="tqItem" data-s="-1"><i>−</i></div><b id="tqSensV"></b><div class="tqItem" data-s="1"><i>+</i></div><div class="tqItem" data-fechar="1"><i>✕</i></div></div>`;
  const mostrarSens = () => { const v = document.getElementById('tqSensV'); if (v) v.textContent = sensToque.toFixed(1) + 'x'; };
  mostrarSens();
  const abrirMais = on => { maisPainel.classList.toggle('show', on); maisBtn.classList.toggle('ativo', on); };
  maisBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); abrirMais(!maisPainel.classList.contains('show')); });
  maisPainel.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const it = e.target.closest('.tqItem'); if (!it) return;
    it.classList.add('on'); setTimeout(() => it.classList.remove('on'), 150);
    if (it.dataset.fechar) return abrirMais(false);
    if (it.dataset.s) { sensToque = Math.max(0.3, Math.min(5, Math.round((sensToque + 0.2 * it.dataset.s) * 10) / 10)); try { localStorage.setItem('bb_toque_sens', sensToque); } catch {} mostrarSens(); return; }
    const [, , code, extra, seg] = ITENS[+it.dataset.i];
    if (seg) { // segurar (gancho, empinar): solta quando o dedo sai
      tecla(code, 'keydown', extra || {}); segurando.add(code);
      try { it.setPointerCapture(e.pointerId); } catch {}
      const sol = ev => { if (ev.pointerId !== e.pointerId) return; it.removeEventListener('pointerup', sol); it.removeEventListener('pointercancel', sol); it.removeEventListener('lostpointercapture', sol); segurando.delete(code); tecla(code, 'keyup', extra || {}); };
      it.addEventListener('pointerup', sol); it.addEventListener('pointercancel', sol); it.addEventListener('lostpointercapture', sol);
      return;
    }
    abrirMais(false); tocar(code, extra || {});
  });
  G.toqueFecharMais = () => abrirMais(false);

  // ✕ para menus que só fechavam pelo teclado (lojas, oficina, heróis, aparência, mapa)
  fecharBtn = mk('div', 'tqFechar', 'tqBtn', '<i>✕</i>');
  fecharBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); tocar('Escape'); });
  // aparência (roupas/salão/tatuagem): girar o boneco
  girarBox = mk('div', 'tqGirar', '', '<div class="tqBtn" data-k="KeyA"><i>⟲</i></div><div class="tqBtn" data-k="KeyD"><i>⟳</i></div>');
  girarBox.addEventListener('pointerdown', e => { const b = e.target.closest('[data-k]'); if (!b) return; e.preventDefault(); e.stopPropagation(); tocar(b.dataset.k); });

  // minimapa: tocar abre o mapa grande
  document.getElementById('minimap')?.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (G.started && !G.paused) tocar('KeyM'); });

  // aviso de celular em pé
  gire = mk('div', 'tqGire', '', '<div><div class="tqGireIco">📱</div><b>Gire o celular</b><span>o jogo é na horizontal</span></div>');

  // ------------------------------------------------ zona de toque: analógico (esquerda) e câmera (direita)
  zona.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (maisPainel.classList.contains('show')) abrirMais(false);
    const esquerda = e.clientX < innerWidth * 0.42;
    if (esquerda && joy.pid == null) {
      joy.pid = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.nx = joy.ny = joy.mag = 0;
      joyBase.classList.add('ativo'); posJoy();
    } else if (olho.pid == null) { olho.pid = e.pointerId; olho.lx = e.clientX; olho.ly = e.clientY; }
    else return;
    try { zona.setPointerCapture(e.pointerId); } catch {}
  });
  zona.addEventListener('pointermove', e => {
    if (e.pointerId === joy.pid) {
      const R = raioJoy(); let dx = e.clientX - joy.x0, dy = e.clientY - joy.y0, d = Math.hypot(dx, dy);
      if (d > R * 1.35) { const k = (d - R * 1.35) / d; joy.x0 += dx * k; joy.y0 += dy * k; dx = e.clientX - joy.x0; dy = e.clientY - joy.y0; d = Math.hypot(dx, dy); } // a base segue o dedo
      const m = Math.min(1, d / R); joy.mag = d / R; joy.nx = d ? dx / d * m : 0; joy.ny = d ? dy / d * m : 0; posJoy();
    } else if (e.pointerId === olho.pid) {
      olhar(e.clientX - olho.lx, e.clientY - olho.ly); olho.lx = e.clientX; olho.ly = e.clientY;
    }
  });
  const fimZona = e => {
    if (e.pointerId === joy.pid) { joy.pid = null; joy.nx = joy.ny = joy.mag = 0; joyBase.classList.remove('ativo'); posJoy(); }
    else if (e.pointerId === olho.pid) olho.pid = null;
  };
  zona.addEventListener('pointerup', fimZona); zona.addEventListener('pointercancel', fimZona); zona.addEventListener('lostpointercapture', fimZona);
}

// ---------------------------------------------------------------- apertar / soltar um botão
function apertar(bt) {
  const c = bt.ativa;
  if (c.tecla) { if (c.seg) { tecla(c.tecla, 'keydown'); segurando.add(c.tecla); } else tocar(c.tecla); }
  else if (c.tipo === 'tiro') mouse('mousedown', 0);
  else if (c.tipo === 'granada') mouse('mousedown', 1);
  else if (c.tipo === 'mira') mouse(G.mouse.right ? 'mouseup' : 'mousedown', 2); // liga/desliga
  else if (c.tipo === 'arma') { bt.roda = false; clearTimeout(bt.timer); bt.timer = setTimeout(() => { if (bt.pid != null) { bt.roda = true; tecla('Tab', 'keydown'); } }, 320); }
}
function soltar(bt) {
  const c = bt.ativa; bt.ativa = null; if (!c) return;
  const f = () => {
    if (c.tecla && c.seg) { segurando.delete(c.tecla); tecla(c.tecla, 'keyup'); }
    else if (c.tipo === 'tiro') mouse('mouseup', 0);
    else if (c.tipo === 'granada') mouse('mouseup', 1);
    else if (c.tipo === 'arma') { clearTimeout(bt.timer); if (bt.roda) { bt.roda = false; tecla('Tab', 'keyup'); } else G.mouse.wheel += 1; }
  };
  const resto = 70 - (performance.now() - (bt.t0 || 0)); // toque muito rápido: segura ao menos uns quadros
  if (resto > 0 && c.tipo !== 'arma') setTimeout(f, resto); else f();
}
function soltarTudo() {
  for (const bt of Object.values(botoes)) if (bt.ativa) { bt.pid = null; bt.el.classList.remove('on'); bt.t0 = 0; soltar(bt); }
  for (const code of [...segurando]) { segurando.delete(code); tecla(code, 'keyup'); }
  joy.pid = olho.pid = null; joy.nx = joy.ny = joy.mag = 0; joyBase?.classList.remove('ativo'); if (joyBase) posJoy();
  // o analógico escreve direto em G.keys: sem isto W/A/S/D ficavam presos com o menu aberto (oficina, lojas: o carro seguia andando)
  if (joy.escreveu && G.keys) { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) G.keys[k] = false; joy.escreveu = false; joy.pwm = 0; }
  if (G.mouse) { G.mouse.down = false; }
}

// ---------------------------------------------------------------- analógico
const joy = { pid: null, x0: 0, y0: 0, nx: 0, ny: 0, mag: 0, escreveu: false, pwm: 0 };
const olho = { pid: null, lx: 0, ly: 0 };
const raioJoy = () => Math.max(42, Math.min(70, innerHeight * 0.17));
function posJoy() {
  const R = raioJoy();
  if (joy.pid == null) { joyBase.style.left = ''; joyBase.style.top = ''; joyPino.style.transform = ''; return; } // volta ao lugar de descanso (CSS)
  joyBase.style.left = (joy.x0 - R) + 'px'; joyBase.style.top = (joy.y0 - R) + 'px';
  joyPino.style.transform = `translate(${joy.nx * R}px, ${joy.ny * R}px)`;
}
// aplica o analógico nas teclas (uma vez por quadro). No carro a direção é "analógica": liga A/D numa fração
// dos quadros proporcional ao quanto o dedo empurrou (o carro já suaviza o volante, então fica proporcional).
function aplicarJoy() {
  const K = G.keys; if (!K) return;
  const ativo = joy.pid != null;
  if (!ativo && !joy.escreveu) return; // não atrapalha o teclado de quem testa no PC
  const nx = joy.nx, ny = joy.ny, car = G.player?.inCar;
  if (car && !car.heli) {
    K.KeyW = ny < -0.3; K.KeyS = ny > 0.3;
    const ax = Math.max(0, (Math.abs(nx) - 0.12) / 0.88);
    joy.pwm += Math.min(1, ax * 1.15); let liga = false; if (joy.pwm >= 1) { joy.pwm -= 1; liga = true; }
    K.KeyA = liga && nx < 0; K.KeyD = liga && nx > 0;
  } else {
    const L = 0.38; K.KeyW = ny < -L; K.KeyS = ny > L; K.KeyA = nx < -L; K.KeyD = nx > L;
  }
  const correr = ativo && !car && joy.mag > 0.95; // empurrou até a borda = correr
  K.ShiftLeft = correr || segurando.has('ShiftLeft');
  joy.escreveu = ativo;
  if (!ativo) joy.pwm = 0;
}

// ---------------------------------------------------------------- por quadro
let jogandoAntes = false, modoAntes = '', destaqueT = 0;
function quadro() {
  requestAnimationFrame(quadro);
  try {
    const cfgAberta = document.getElementById('settings')?.classList.contains('show');
    const jogando = !!(G.started && !G.paused && !G.shopOpen && !G.mapOpen && !cfgAberta);
    if (jogando !== jogandoAntes) { if (!jogando) { soltarTudo(); G.toqueFecharMais?.(); } document.body.classList.toggle('tq-jogando', jogando); jogandoAntes = jogando; }
    document.body.classList.toggle('tq-menu', !!(G.started && (G.shopOpen || G.mapOpen)));
    document.body.classList.toggle('tq-aparencia', !!G._aparenciaAberta);
    if (!jogando) return;
    aplicarJoy();
    // troca as ações dos botões conforme o modo (a pé, carro, moto, helicóptero, passageiro)
    const m = modoAtual();
    if (m.k !== modoAntes) {
      modoAntes = m.k;
      for (const [slot, bt] of Object.entries(botoes)) {
        const cfg = m[slot] || null;
        if (bt.ativa && bt.ativa !== cfg) { bt.pid = null; bt.el.classList.remove('on'); soltar(bt); }
        if (bt.cfg?.tipo === 'mira' && cfg?.tipo !== 'mira' && G.mouse.right) mouse('mouseup', 2); // MIRAR ligado ao entrar no carro: o botão vira NITRO e não dava mais para desligar a mira
        bt.cfg = cfg; bt.el.classList.toggle('oculto', !cfg);
        if (cfg) { bt.el.querySelector('i').textContent = cfg.ico; bt.el.querySelector('b').textContent = cfg.txt; }
      }
    }
    botoes.mirar.el.classList.toggle('ativo', botoes.mirar.cfg?.tipo === 'mira' && !!G.mouse.right);
    // E e ENTRAR acendem quando há algo para interagir (texto de ajuda na tela / carro perto)
    const agora = performance.now();
    if (agora - destaqueT > 150) {
      destaqueT = agora;
      const hb = document.getElementById('help-box'), txt = hb?.classList.contains('show') ? hb.innerHTML : '';
      const temE = /<kbd>E<\/kbd>/.test(txt), temF = /<kbd>F<\/kbd>/.test(txt) || !!G.nearCar;
      botoes.e.el.classList.toggle('destaque', temE); botoes.e.el.classList.toggle('fraco', !temE);
      const ehEntrar = botoes.carro.cfg === A.entrar;
      botoes.carro.el.classList.toggle('destaque', ehEntrar && temF); botoes.carro.el.classList.toggle('fraco', ehEntrar && !temF);
    }
  } catch (e) { if (!quadro._avisou) { quadro._avisou = true; console.warn('[celular]', e); } }
}

// ---------------------------------------------------------------- mapa grande com o dedo
// arrastar = mover • pinça = zoom • toque = marcar destino (vira os mesmos eventos de mouse que o bigmap.js entende)
function mapaToque() {
  const cv = document.getElementById('bigmapCv'); if (!cv) return;
  const pts = new Map(); let pinca = false, base = 0, mov = 0, ux = 0, uy = 0;
  const movOK = (() => { try { return new MouseEvent('mousemove', { movementX: 3 }).movementX === 3; } catch { return false; } })();
  const semEfeito = fn => { const M = G.mouse, s = [M.dx, M.dy, M.swayX, M.swayY, M.wheel]; fn(); [M.dx, M.dy, M.swayX, M.swayY, M.wheel] = s; }; // o mapa não pode girar a câmera nem trocar a arma
  const ev = (alvo, tipo, x, y, extra) => semEfeito(() => alvo.dispatchEvent(new MouseEvent(tipo, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, view: window, ...extra })));
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { pinca = false; mov = 0; ux = e.clientX; uy = e.clientY; ev(cv, 'mousedown', ux, uy); }
    else if (pts.size === 2) { pinca = true; base = dist(); }
  });
  cv.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1 && !pinca) { const dx = e.clientX - ux, dy = e.clientY - uy; mov += Math.abs(dx) + Math.abs(dy); ux = e.clientX; uy = e.clientY; ev(cv, 'mousemove', ux, uy, { movementX: dx, movementY: dy }); }
    else if (pts.size >= 2) {
      const d = dist(), r = d / (base || d);
      if (r > 1.15 || r < 1 / 1.15) {
        const [a, b] = [...pts.values()];
        semEfeito(() => cv.dispatchEvent(new WheelEvent('wheel', { deltaY: r > 1 ? -100 : 100, clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2, bubbles: true, cancelable: true })));
        base = d;
      }
    }
  });
  const fim = e => {
    if (!pts.delete(e.pointerId) || pts.size) return;
    // soltou: toque marca o destino; arrasto/pinça não (sem movementX no navegador, não manda o "soltar": o próximo toque recomeça)
    if (!pinca && (movOK || mov < 6)) ev(cv, 'mouseup', ux, uy);
  };
  cv.addEventListener('pointerup', fim); cv.addEventListener('pointercancel', fim);
  const ajuda = document.querySelector('#bigmap .mhelp'); if (ajuda) ajuda.textContent = 'arrastar = mover • pinça = zoom • toque = marcar destino • ✕ = fechar';
}

// ---------------------------------------------------------------- tela inicial: tela cheia + horizontal
function telaCheia() {
  try {
    const d = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return travarHorizontal();
    const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen?.();
    Promise.resolve(p).then(travarHorizontal, () => {});
  } catch {}
}
function travarHorizontal() { try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch {} }
function telaInicial() {
  for (const id of ['play', 'resume']) document.getElementById(id)?.addEventListener('click', telaCheia);
  // instruções de toque no lugar das de teclado
  const ctl = document.querySelector('#title .bb-foot details .controls');
  if (ctl) ctl.innerHTML = `<span><b>Analógico</b> (dedão esquerdo) andar / dirigir • empurre até o fim para correr</span><span><b>Arrastar à direita</b> mover a câmera</span>
    <span><b>🔫 ATIRAR</b> segure (arraste o dedo para mirar junto) • <b>🎯 MIRAR</b> liga/desliga</span><span><b>🔁 ARMA</b> toque = próxima • segure e arraste = roda de armas</span>
    <span><b>🚗 ENTRAR</b> carro, dragão e animais • <b>✋ E</b> acende perto de portas e lojas</span><span><b>No carro:</b> 🅿️ freio de mão • 🚀 nitro • 📯 buzina</span>
    <span><b>⋯</b> mapa, rádio, herói, dragão, gancho, pausa e mais • toque no minimapa abre o mapa</span><span>Jogue com o celular <b>deitado</b> (horizontal)</span>`;
}

// ---------------------------------------------------------------- estilos (só com body.toque)
function css() {
  const st = document.createElement('style'); st.id = 'celularCss';
  st.textContent = `
  html.toque, body.toque { touch-action: none; overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
  body.toque input, body.toque textarea { -webkit-user-select: text; user-select: text; font-size: 16px !important; } /* 16px: o iPhone não dá zoom ao digitar */
  body.toque .list, body.toque #settings .panel, body.toque #oficina, body.toque #menuHeroi, body.toque #title, body.toque #aparencia .list, body.toque #help { touch-action: pan-y; overscroll-behavior: contain; }
  body.toque #bigmapCv { touch-action: none; }

  /* zona do analógico e da câmera (embaixo do HUD, que não recebe toque) */
  #tqZona { position: fixed; inset: 0; z-index: 5; display: none; touch-action: none; }
  body.tq-jogando #tqZona { display: block; }
  #tqJoy { position: absolute; left: calc(9vw + env(safe-area-inset-left)); top: calc(100% - 17vh - 28vh); width: calc(2 * max(42px, min(70px, 17vh))); height: calc(2 * max(42px, min(70px, 17vh)));
    border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.08), rgba(255,255,255,.16)); border: 2px solid rgba(255,255,255,.28); opacity: .45; pointer-events: none; transition: opacity .15s; }
  #tqJoy.ativo { opacity: 1; transition: none; }
  #tqPino { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%; background: rgba(255,255,255,.55); box-shadow: 0 2px 10px rgba(0,0,0,.5); }

  /* botões */
  #tqBotoes { position: fixed; right: calc(10px + env(safe-area-inset-right)); bottom: calc(8px + env(safe-area-inset-bottom)); width: 232px; height: 262px; z-index: 15; display: none; pointer-events: none; transform-origin: bottom right; }
  body.tq-jogando #tqBotoes { display: block; }
  @media (max-height: 340px) { #tqBotoes { transform: scale(.84); } }
  @media (min-height: 520px) { #tqBotoes { transform: scale(1.2); } }
  .tqBtn { position: absolute; width: var(--s, 56px); height: var(--s, 56px); border-radius: 50%; box-sizing: border-box; pointer-events: auto; touch-action: none;
    background: rgba(18,18,26,.38); border: 2px solid rgba(255,255,255,.5); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
    font: 800 9.5px/1 'Segoe UI', Arial, sans-serif; letter-spacing: .03em; text-shadow: 0 1px 2px #000; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
    -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); transition: transform .07s, background .07s, opacity .2s; }
  .tqBtn i { font-style: normal; font-size: calc(var(--s, 56px) * .36); line-height: 1; }
  .tqBtn b { white-space: nowrap; }
  .tqBtn.on { transform: scale(.88); background: rgba(255,255,255,.38); }
  .tqBtn.ativo { border-color: #ffd60a; background: rgba(255,214,10,.32); }
  .tqBtn.fraco { opacity: .45; }
  .tqBtn.destaque { opacity: 1; border-color: #30d158; background: rgba(48,209,88,.3); animation: tqPulsa 1s infinite; }
  .tqBtn.oculto { display: none; }
  @keyframes tqPulsa { 50% { box-shadow: 0 0 18px 4px rgba(48,209,88,.75); } }
  #tqBotoes .tqBtn:first-child { background: rgba(200,30,50,.35); border-color: rgba(255,120,130,.75); } /* ATIRAR */

  /* ⋯ e painel de ações raras */
  #tqMaisBtn { position: fixed; --s: 46px; left: calc(172px + env(safe-area-inset-left)); top: calc(6px + env(safe-area-inset-top)); z-index: 15; display: none; }
  body.tq-jogando #tqMaisBtn { display: flex; }
  #tqMais { position: fixed; left: 50%; top: calc(6px + env(safe-area-inset-top)); transform: translateX(-50%); z-index: 16; display: none; width: min(560px, 74vw); max-height: calc(100% - 12px); overflow-y: auto;
    background: rgba(10,10,18,.9); border: 1px solid rgba(255,255,255,.15); border-radius: 14px; padding: 8px; touch-action: pan-y; }
  body.tq-jogando #tqMais.show { display: block; }
  .tqGrade { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; }
  .tqItem { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 56px; padding: 5px 3px; border-radius: 10px; background: rgba(255,255,255,.08); color: #fff; text-align: center; touch-action: none; }
  .tqItem i { font-style: normal; font-size: 22px; line-height: 1; } .tqItem b { font: 700 10.5px/1.1 'Segoe UI', Arial; }
  .tqItem.on { background: rgba(255,255,255,.3); }
  .tqSens { display: flex; align-items: center; gap: 8px; margin-top: 8px; font: 700 12px 'Segoe UI', Arial; color: #ccc; }
  .tqSens span { flex: 1; } .tqSens .tqItem { min-height: 44px; width: 52px; } .tqSens b { min-width: 38px; text-align: center; color: #ffd60a; font-size: 14px; }

  /* ✕ dos menus e girar o boneco na aparência */
  #tqFechar { position: fixed; --s: 54px; right: calc(12px + env(safe-area-inset-right)); top: calc(10px + env(safe-area-inset-top)); z-index: 60; display: none; background: rgba(200,30,50,.6); }
  body.tq-menu #tqFechar { display: flex; }
  #tqGirar { position: fixed; right: calc(12px + env(safe-area-inset-right)); bottom: calc(12px + env(safe-area-inset-bottom)); z-index: 60; display: none; width: 124px; height: 56px; }
  #tqGirar .tqBtn { --s: 56px; top: 0; } #tqGirar .tqBtn:first-child { left: 0; } #tqGirar .tqBtn:last-child { right: 0; }
  body.tq-aparencia #tqGirar { display: block; }

  /* celular em pé */
  #tqGire { position: fixed; inset: 0; z-index: 99999; display: none; align-items: center; justify-content: center; text-align: center; background: #000; color: #fff; font: 600 16px 'Segoe UI', Arial; }
  #tqGire b { display: block; font-size: 24px; margin: 14px 0 6px; letter-spacing: .08em; } #tqGire span { color: #999; }
  .tqGireIco { font-size: 64px; animation: tqGira 1.6s ease-in-out infinite; } @keyframes tqGira { 0%, 20% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
  @media (orientation: portrait) { body.toque #tqGire { display: flex; } }

  /* ---------- HUD em tela pequena (~800x380 deitado) ---------- */
  body.toque #bottomleft { left: calc(8px + env(safe-area-inset-left)); top: calc(6px + env(safe-area-inset-top)); bottom: auto; }
  body.toque #minimap { width: 156px; height: 98px; border-radius: 8px; pointer-events: auto; }
  body.toque .bars { width: 156px; } body.toque .bar { height: 6px; }
  body.toque #live { font-size: 10px; margin-top: 3px; }
  body.toque #legend { left: calc(8px + env(safe-area-inset-left)); top: calc(132px + env(safe-area-inset-top)); width: 200px; max-height: calc(100% - 290px); min-height: 0; font-size: 10px; padding: 6px 9px; border-radius: 10px; line-height: 1.35; }
  body.toque #legend b { min-width: 34px; }
  body.toque #topright { top: calc(4px + env(safe-area-inset-top)); right: calc(8px + env(safe-area-inset-right)); transform: scale(.55); transform-origin: top right; }
  body.toque #feed { top: calc(6px + env(safe-area-inset-top)); left: 50%; right: auto; transform: translateX(-50%); width: min(36vw, 320px); align-items: center; gap: 3px; }
  body.toque .feed-item { font-size: 11px; padding: 3px 9px; border-radius: 8px; max-width: 100%; text-align: center; border-right-width: 3px; }
  body.toque #feed .feed-item:nth-child(n+4) { display: none; }
  body.toque #help-box, body.toque #help-box.show { left: 50%; top: auto; bottom: calc(8px + env(safe-area-inset-bottom)); transform: translateX(-50%); max-width: 38vw; font-size: 12px; padding: 6px 10px; text-align: center; }
  body.toque #help-box:not(.show) { transform: translate(-50%, 6px); }
  body.toque #help-box kbd { padding: 0 5px; }
  body.toque #mpList { top: calc(92px + env(safe-area-inset-top)) !important; right: calc(10px + env(safe-area-inset-right)) !important; font-size: 10px !important; }
  body.toque #zone { left: 0; right: 0; bottom: auto; top: 38%; text-align: center; font-size: 20px; }
  body.toque #announce { top: 22%; width: 70vw; } /* [hud] abaixo do feed (que fica no topo central no celular) */
  body.toque #mpList span, body.toque #mpList small, body.toque #mpList br { display: none; } /* [hud] só a linha "ONLINE • N jogando": a lista inteira descia por cima dos botões */ body.toque #announce .t { font-size: 28px; -webkit-text-stroke: 1px #000; } body.toque #announce .s { font-size: 13px; }
  body.toque #boss { width: 46vw; top: 44px; } body.toque #bossName { font-size: 12px; } body.toque #boss .bb { height: 10px; }
  body.toque #wheel { transform: scale(.55); }
  body.toque #fps { left: calc(8px + env(safe-area-inset-left)); right: auto; bottom: auto; top: calc(116px + env(safe-area-inset-top)); font-size: 11px; }
  body.toque #dead .big { font-size: 48px; } body.toque #deadBy { font-size: 16px; }
  body.toque #cross { transform: scale(.85); }

  /* menus */
  body.toque #shop, body.toque #aparencia { padding: calc(8px + env(safe-area-inset-top)) 8px 8px calc(8px + env(safe-area-inset-left)); }
  body.toque #shop .panel, body.toque #aparencia .panel { width: min(520px, 62vw); max-height: calc(100% - 16px); }
  body.toque #shop .hd, body.toque #aparencia .hd { font-size: 19px; padding: 9px 14px; }
  body.toque #shop .sub, body.toque #aparencia .sub { padding: 5px 14px; font-size: 11px; }
  body.toque #shop .it, body.toque #aparencia .it { grid-template-columns: 54px 1fr auto; gap: 8px; padding: 7px 12px; min-height: 50px; }
  body.toque #shop .it img { height: 26px; } body.toque #shop .it .emo, body.toque #aparencia .it .emo { font-size: 22px; }
  body.toque #shop .it .nm, body.toque #aparencia .it .nm { font-size: 13px; } body.toque #shop .it .ds, body.toque #aparencia .it .ds { font-size: 10.5px; }
  body.toque #shop .it .pr, body.toque #aparencia .it .pr { font-size: 14px; }
  body.toque #shop .sec, body.toque #aparencia .sec { padding: 5px 12px 3px; }
  body.toque #shop .ft, body.toque #aparencia .ft { display: none; }
  body.toque #oficina { left: calc(8px + env(safe-area-inset-left)); width: min(380px, 58vw); max-height: calc(100% - 16px); font-size: 13px; }
  body.toque #oficina h2 { font-size: 20px; padding: 10px 14px 2px; } body.toque #oficina .it { padding: 9px 14px; min-height: 40px; }
  body.toque #menuHeroi { overflow-y: auto; align-items: flex-start; padding: 12px 70px 12px 12px; } body.toque #menuHeroi .box { margin: auto; }
  body.toque #menuHeroi h1 { font-size: 20px; } body.toque #menuHeroi p.s { font-size: 11px; margin-bottom: 10px; }
  body.toque #menuHeroi .cards { gap: 10px; } body.toque #menuHeroi .card { width: 150px; padding: 10px; } body.toque #menuHeroi .card .e { font-size: 38px; } body.toque #menuHeroi .card b { font-size: 15px; margin: 6px 0 4px; }
  body.toque #settings .panel { width: 96vw; max-height: 94%; padding: 12px 14px; border-radius: 12px; }
  body.toque #settings .ttl { font-size: 20px; margin-bottom: 8px; }
  body.toque #settings .tab { padding: 9px 13px; font-size: 13px; }
  body.toque #settings .row { grid-template-columns: 1fr 170px 46px; gap: 8px; padding: 7px 0; font-size: 13px; }
  body.toque #settings .row input[type=checkbox] { width: 26px; height: 26px; }
  body.toque #settings .row input[type=range] { height: 28px; }
  body.toque #pause .logo { font-size: 40px !important; } body.toque #pause .btn { font-size: 18px; padding: 10px 30px; }
  body.toque #pause br { line-height: .5; }
  body.toque #help .controls { font-size: 12px !important; max-height: 92vh; overflow-y: auto; }
  body.toque #bigmap .mhd { font-size: 18px; padding: 10px 16px; } body.toque #bigmapInfo { left: 16px; top: 44px; font-size: 13px; }
  body.toque #bigmap .mleg { right: auto; left: 12px; top: auto; bottom: 44px; font-size: 11px; padding: 6px 10px; gap: 3px; }
  body.toque #bigmap .mleg i { width: 16px; height: 16px; font-size: 9px; }
  body.toque #bigmap .mhelp { font-size: 12px; padding: 8px; }

  /* tela inicial em tela baixa */
  body.toque #title { justify-content: flex-start; overflow-y: auto; padding: 3vh 0; }
  body.toque .bb-wrap { margin: auto 0; gap: 6px; }
  body.toque .bb-logo { font-size: clamp(34px, 7.5vw, 90px); }
  body.toque .bb-line { margin: 8px 0 12px; }
  body.toque .bb-btn { padding: 11px 20px; }
  body.toque .bb-btn.bb-main { padding: 14px 54px; }
  body.toque .bb-foot { position: static; margin-top: 10px; }
  body.toque .bb-foot summary { padding: 8px; }
  `;
  document.head.appendChild(st);
}

if (EH_TOQUE) iniciar();
