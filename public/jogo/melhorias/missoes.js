// [missoes] CAMPANHA "OS DONOS DO PORTO" (8 missões com história) + NÍVEL/REPUTAÇÃO + DESAFIOS DO DIA.
//
// Personagens (originais) esperando pela cidade, com letra no minimapa e no mapa grande:
//   C = Dona Cida (bar perto do começo) • T = Tico Faísca (oficina) • M = Madá Rádio (perto da loja de roupas)
// Chegue perto da pessoa e aperte E para pegar a missão. Cada missão usa coisas que o jogo já tem: perseguição de
// carro, gangue, entregar carro na oficina, proteger alguém, assalto + fuga da polícia, contra o tempo de moto,
// helicóptero e lancha. Falhou (morreu, carro destruído, tempo, alvo fugiu)? Aperte E nos 30 s seguintes (ou use
// o diário) para tentar de novo do último checkpoint. Progresso salvo no localStorage "pm_missoes".
//
// NÍVEL: XP por missão, bico, corrida, fuga da polícia, inimigo derrubado e desafio do dia. Mostrado embaixo do dinheiro.
// Recompensas por nível: dinheiro a cada nível; NV 3 renasce com colete; NV 5 +10% nos prêmios; NV 8 renasce com SMG;
// NV 10 +25% nos prêmios; NV 15 título "Lenda do Porto".
// DESAFIOS DO DIA: 3 por dia (sorteados pela data), prêmio em R$ e XP; completar os 3 dá bônus.
// DIÁRIO: tecla F2 (no celular, botão 📜): missões, nível, desafios, GPS, repetir e abandonar.
// Console: G.missoes.lista() • G.missoes.iniciar('caminhonete') • G.missoes.etapa(2) (pula etapa, testes)
//          G.missoes.xp(500) • G.missoes.estado() • G.missoes.zerar() (apaga o progresso)
import { G, THREE, rand, randInt, pick, sfx, makeLabel, angleDiff, clamp } from '../engine.js';
import { terrainH, randomSidewalkPoint, freePointNear, collideCircle, isRoad, groundAt, HALF, ROAD, STEP, N, WATER_Y } from '../world.js';
import { spawnActor } from '../actors.js';
import { spawnCar } from '../vehicles.js';
import { spawnHeli } from '../heli.js';
import { feed, announce, addMoney } from '../hud.js';
import { onFrame } from './fx.js';

// ================================================================ utilidades
const fmt = n => 'R$ ' + Math.floor(n).toLocaleString('pt-BR');
const tempo = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pPos = () => { const P = G.player; return P.inCar ? P.inCar.pos : P.pos; };
const dP = p => dist(p, pPos());
const roadC = i => -HALF + ROAD / 2 + i * STEP;
const idxDe = v => clamp(Math.round((v - roadC(0)) / STEP), 0, N);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function chao(x, z) {
  let y = Math.max(terrainH(x, z), G.pisoTopo?.(x, z) || 0);
  if (y < WATER_Y) { const I = G.ilhas?.ilhaEm?.(x, z); if (I) y = Math.max(y, G.ilhas.alturaIlha(I, x, z)); else y = Math.max(y, groundAt(x, z, 3)); }
  return y;
}
const vivoAtor = a => !!a && !a.dead && G.actors.includes(a);
const vivoCarro = c => !!c && !c.wreck && G.cars.includes(c);
function tirarAtor(a) { if (!a) return; try { a.remove(); } catch {} const i = G.actors.indexOf(a); if (i >= 0) G.actors.splice(i, 1); }
function tirarCarro(c) {
  if (!c) return; const P = G.player;
  if (P?.inCar === c) P.exitCar(true);
  if (G.lastCar === c) G.lastCar = null;
  try { c.remove(); } catch {} const i = G.cars.indexOf(c); if (i >= 0) G.cars.splice(i, 1);
}
function rotular(c, txt, cor = '#ffd60a') {
  if (c.label) c.model.remove(c.label);
  if (!txt) { c.label = null; return; }
  c.label = makeLabel(txt, cor, 'rgba(0,0,0,.7)', 1.1); c.label.position.y = (c.T?.h || 1.5) + 2.2; c.model.add(c.label); c.labelT = 1e9;
}
let ac = null;
function bip(freq = 880, dur = 0.08, tipo = 'square', vol = 0.06) {
  if (G.muted) return;
  try {
    ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume();
    const S0 = G.settings || {}, v = vol * (S0.volumeGeral ?? 0.8) * (S0.volumeEfeitos ?? 1);
    const o = ac.createOscillator(), g = ac.createGain(); o.type = tipo; o.frequency.value = freq;
    g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur + 0.02);
  } catch {}
}
function teleportar(x, z, yaw) {
  const P = G.player; if (P.inCar) P.exitCar(true);
  P.pos.set(x, chao(x, z) + 0.2, z); P.vy = 0; if (yaw != null) G.camYaw = yaw + Math.PI;
}

// ---------------------------------------------------------------- marcador 3D (anel + coluna de luz + seta)
let GEO = null;
function marcador(cor = 0xffd60a, raio = 4) {
  GEO ||= { anel: new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), feixe: new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), seta: new THREE.ConeGeometry(0.7, 1.4, 4).rotateX(Math.PI) };
  const g = new THREE.Group(); g.visible = false;
  const mat = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const matF = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const anel = new THREE.Mesh(GEO.anel, mat), feixe = new THREE.Mesh(GEO.feixe, matF), seta = new THREE.Mesh(GEO.seta, mat);
  anel.position.y = 0.18; anel.renderOrder = feixe.renderOrder = 3; g.add(anel, feixe, seta); G.scene.add(g);
  const K = {
    g, r: raio, c: cor,
    raio(r) { if (K.r !== r || !K._ok) { K.r = r; K._ok = 1; anel.scale.setScalar(r); feixe.scale.set(r * 0.92, 32, r * 0.92); } return K; },
    em(x, z, y) { g.position.set(x, y ?? chao(x, z), z); g.visible = true; return K; },
    some() { g.visible = false; return K; },
    cor(c) { if (K.c !== c) { K.c = c; mat.color.setHex(c); matF.color.setHex(c); } return K; },
    tick(dt) { if (!g.visible) return; seta.position.y = 3 + anel.scale.x * 0.6 + Math.sin(G.t * 3) * 0.5; seta.rotation.y += dt * 2; },
  };
  return K.raio(raio);
}

// ================================================================ progresso salvo
const KEY = 'pm_missoes';
const PADRAO = () => ({ v: 1, feitas: [], xp: 0, cds: {}, desafios: null, ganhos: 0, kills: 0, fugas: 0 });
let S = PADRAO();
try {
  const o = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (o && typeof o === 'object') {
    S = Object.assign(PADRAO(), o);
    if (!Array.isArray(S.feitas)) S.feitas = [];
    S.xp = Math.max(0, +S.xp || 0);
    if (!S.cds || typeof S.cds !== 'object') S.cds = {};
    if (S.desafios && (!Array.isArray(S.desafios.lista) || typeof S.desafios.dia !== 'string')) S.desafios = null;
  }
} catch {}
function salvar() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }

// ---------------------------------------------------------------- nível / XP
const XP_PROX = n => 200 + 150 * (n - 1); // XP para ir do nível n para o n+1
function nivelDe(xp) { let n = 1; while (n < 50 && xp >= XP_PROX(n)) { xp -= XP_PROX(n); n++; } return { n, resto: xp, prox: XP_PROX(n) }; }
const nivel = () => nivelDe(S.xp).n;
const mult = () => nivel() >= 10 ? 1.25 : nivel() >= 5 ? 1.1 : 1;
const VANTAGENS = [
  [2, 'Prêmio em dinheiro a cada nível'], [3, 'Renasce com colete (50)'], [5, '+10% nos prêmios de missões e desafios'],
  [8, 'Renasce com uma SMG'], [10, '+25% nos prêmios de missões e desafios'], [15, 'Título: LENDA DO PORTO'],
];
function ganharXP(n, motivo = '') {
  n = Math.round(n); if (!(n > 0)) return;
  const antes = nivel(); S.xp += n; const depois = nivel();
  popXP(`+${n} XP${motivo ? ' ' + motivo : ''}`);
  for (let k = antes + 1; k <= depois; k++) {
    const din = 250 * k; addMoney(din, 'subiu de nível');
    const v = VANTAGENS.find(x => x[0] === k && k !== 2);
    announce(`⭐ NÍVEL ${k}!`, v ? `desbloqueado: ${v[1]}` : `reputação no porto subiu • ${fmt(din)}`, '#ffd60a');
    feed(`⭐ O streamer chegou ao <b>nível ${k}</b> de reputação no Porto!`, 'legend');
    bip(784, 0.12, 'triangle', 0.08); setTimeout(() => bip(1175, 0.2, 'triangle', 0.08), 140);
  }
  salvar(); atualizarNivel();
}

// ================================================================ personagens (quem dá as missões)
const PERS = {
  cida: { nome: 'Dona Cida', letra: 'C', cor: '#ff9f0a', hex: 0xff9f0a, papel: 'dona do bar', perto: ['lanchonete', -84, 48] },
  tico: { nome: 'Tico Faísca', letra: 'T', cor: '#ff4f8b', hex: 0xff2d7a, papel: 'mecânico', perto: ['oficina', -25, -83] },
  mada: { nome: 'Madá Rádio', letra: 'M', cor: '#25f4ee', hex: 0x25f4ee, papel: 'radialista e hacker', perto: ['roupas', 228, 36] },
};
const FALA_COR = { cida: '#ff9f0a', tico: '#ff4f8b', mada: '#25f4ee', jair: '#c8e6c9', corvo: '#ff6b6b', barao: '#ffd60a', voce: '#ffffff' };
const FALA_NOME = { cida: 'Dona Cida', tico: 'Tico Faísca', mada: 'Madá Rádio', jair: 'Seu Jair', corvo: 'Corvo', barao: 'Barão do Asfalto', voce: 'Você' };

// ================================================================ CAMPANHA
// etapa: { txt(M) -> html, ini?(M), tick(M, dt) -> true (próxima) | 'motivo da falha' | undefined, cp?: true (checkpoint), volta?(M) }
const MISSOES = [
  // ------------------------------------------------------------ 1. perseguição
  {
    id: 'caminhonete', de: 'cida', nome: 'A Caminhonete do Bar', premio: 1000, xp: 150,
    resumo: 'Os Corvos roubaram a caminhonete do bar com a féria da semana.',
    desbloq: '🍲 Bar da Cida: prato feito grátis (vida cheia) a cada 2 min',
    falaIni: [['cida', 'Ô, meu filho! Os Corvos levaram a caminhonete do bar com a féria da semana dentro!'], ['cida', 'Vai atrás deles antes que sumam. Marquei no teu GPS.']],
    falaFim: [['cida', 'Minha caixinha! Você é dos bons.'], ['cida', 'Esses Corvos trabalham pra um tal de BARÃO DO ASFALTO. Ele quer a orla inteira...'], ['cida', 'Passa aqui quando tiver fome. E fala com o Tico, na oficina.']],
    prep(M) {
      const q = pontoRua(PERS.cida.pos, 170, 330) || pontoRua(pPos(), 120, 400, false);
      if (!q) return 'sem rua livre por perto';
      const c = carroMissao(M, 'picape', q, 0x5d4037, '🐦‍⬛ CAMINHONETE DA CIDA', '#ff9f0a');
      c.driver = 'missao'; M.d.carro = c;
    },
    etapas: [
      {
        txt: M => `Encontre a <b>caminhonete roubada</b> (${Math.round(dP(M.d.carro.pos))} m)`,
        tick(M) {
          const c = M.d.carro; if (!G.cars.includes(c)) return 'a caminhonete sumiu';
          mk(M, c.pos, 0xff3b30, 4.5); rota(c.pos, 'Caminhonete');
          if (dP(c.pos) < 80 || c.hp < c.maxHp || c.wreck) { if (!c.wreck) iniciarRota(c); falar([['corvo', 'Sujou! Pisa fundo!']]); announce('🐦‍⬛ ELES TE VIRAM!', 'pare a caminhonete: atire ou bata', '#ff3b30'); return true; }
        },
      },
      {
        txt: M => `Pare a caminhonete! Atire ou bata ${barra(M.d.carro.hp / M.d.carro.maxHp, 0.3)}${M.longe > 0 ? ` <b style="color:#ff5c5c">fugindo… ${Math.ceil(10 - M.longe)} s</b>` : ''}`,
        tick(M, dt) {
          const c = M.d.carro; if (!G.cars.includes(c)) return 'a caminhonete sumiu';
          if (c.driver === 'missao') dirigir(c, dt, 'fuga', 25);
          mk(M, c.pos, 0xff3b30, 4.5); rota(c.pos, 'Caminhonete');
          M.longe = dP(c.pos) > 320 ? (M.longe || 0) + dt : 0;
          if (M.longe > 10) return 'o Corvo fugiu com a caminhonete';
          if (c.wreck || c.hp <= c.maxHp * 0.3 || c.driver === 'player') {
            pararCarro(c);
            const s = lado(c, 3.2); M.d.caixa = { x: s.x, z: s.z };
            if (!c.wreck) { const g = inimigo(M, s.x - c.forward.x * 3, s.z - c.forward.z * 3, '🐦‍⬛ CORVO'); g.say('Isso é do Barão, otário!', 4); }
            announce('🚗 PAROU!', 'pegue a caixa da féria', '#30d158'); return true;
          }
        },
      },
      {
        txt: () => 'Pegue a <b>caixa da féria</b> 📦',
        ini(M) { M.d.obj = caixa3d(M, M.d.caixa.x, M.d.caixa.z, 0x8d6e63); },
        tick(M) { mk(M, M.d.caixa, 0x30d158, 1.8); rota(M.d.caixa, 'Caixa'); if (dP(M.d.caixa) < (G.player.inCar ? 4.5 : 2.4)) { tirarObj(M, M.d.obj); sfx.pickup?.(); return true; } },
      },
      { txt: () => 'Leve a caixa para a <b>Dona Cida</b> (C)', tick: M => irAtePessoa(M, 'cida') },
    ],
  },
  // ------------------------------------------------------------ 2. roubar e entregar na oficina
  {
    id: 'encomenda', de: 'tico', nome: 'Encomenda Especial', premio: 1500, xp: 200,
    resumo: 'Um cliente do Tico quer um esportivo amarelo. Inteiro.',
    desbloq: '🚗 Garagem do Tico: E pega um carro grátis a cada 3 min',
    falaIni: [['tico', 'Fala, chegado! A Cida disse que você é rápido.'], ['tico', 'Tem um esportivo amarelo parado do outro lado da cidade. Cliente meu quer ele INTEIRO.'], ['tico', 'O alarme vai tocar. Despista os home antes de entrar na oficina, beleza?']],
    falaFim: [['tico', 'Olha essa belezinha! Quase sem arranhão.'], ['tico', 'Agora a garagem é tua também: passa aqui e leva um carro quando precisar.']],
    prep(M) {
      const of = PERS.tico.pos, q = pontoRua(of, 360, 560) || pontoRua(of, 200, 700, false);
      if (!q) return 'sem rua livre por perto';
      const c = carroMissao(M, 'esportivo', q, 0xffd60a, '🎯 ENCOMENDA DO TICO', '#ffd60a'); M.d.carro = c;
    },
    etapas: [
      {
        txt: M => `Roube o <b>esportivo amarelo</b> marcado (${Math.round(dP(M.d.carro.pos))} m)`,
        tick(M) {
          const c = M.d.carro; if (!vivoCarro(c)) return 'o esportivo foi destruído';
          mk(M, c.pos, 0xffd60a, 4); rota(c.pos, 'Esportivo');
          if (G.player.inCar === c) { if (G.wanted < 1) G.addWanted(1); announce('🚨 ALARME!', 'leve o carro inteiro até a oficina do Tico', '#ff9f0a'); bip(1200, 0.3, 'sawtooth', 0.05); return true; }
        },
      },
      {
        txt: M => G.player.inCar !== M.d.carro ? `Volte para o esportivo! <b>${Math.ceil(45 - (M.fora || 0))} s</b>` : `Leve o esportivo à <b>oficina do Tico</b> (T) ${barra(M.d.carro.hp / M.d.carro.maxHp, 0.4)}${G.wanted > 0 ? '<br><small>despiste a polícia antes de entrar ★</small>' : ''}`,
        tick(M, dt) {
          const c = M.d.carro, of = PERS.tico.porta;
          if (!vivoCarro(c)) return 'o esportivo foi destruído';
          if (c.hp < c.maxHp * 0.4) return 'o carro ficou detonado demais';
          if (G.player.inCar !== c) { M.fora = (M.fora || 0) + dt; mk(M, c.pos, 0xffd60a, 4); rota(c.pos, 'Esportivo'); if (M.fora > 45) return 'você largou o carro'; return; }
          M.fora = 0; mk(M, of, 0xff2d7a, 6); rota(of, 'Oficina do Tico');
          if (dist(c.pos, of) < 13 && Math.abs(c.speed) < 3 && G.wanted <= 0) { M.d.bonus = Math.round(1000 * clamp((c.hp / c.maxHp - 0.4) / 0.6, 0, 1)); return true; }
        },
      },
    ],
    fimExtra(M) { tirarCarro(M.d.carro); if (M.d.bonus) { addMoney(M.d.bonus, 'carro inteiro'); } },
  },
  // ------------------------------------------------------------ 3. eliminar gangue
  {
    id: 'ninho', de: 'cida', nome: 'O Ninho dos Corvos', premio: 2000, xp: 260,
    resumo: 'Os Corvos guardam armas num galpão do Porto. Hora de fechar o ninho.',
    desbloq: '📦 Bar da Cida: também dá munição (a cada 2 min)',
    falaIni: [['cida', 'Os Corvos tão ameaçando os feirantes. Querem que todo mundo venda o ponto pro Barão.'], ['cida', 'O ninho deles é um galpão lá no Porto. O chefe é o Bico-de-Ferro.'], ['cida', 'Vai preparado, meu filho. E volta inteiro.']],
    falaFim: [['cida', 'O povo da feira tá soltando foguete!'], ['cida', 'Leva umas balas daqui de vez em quando. E procura a Madá, ela tem informação.']],
    prep(M) {
      const B = (G.world.blocks || []).filter(b => b.district === 'porto' && b.type === 'galpao');
      const ref = { x: 484, z: 386 }, b = B.sort((a, b2) => dist(centro(a), ref) - dist(centro(b2), ref))[0];
      M.d.base = b ? centro(b) : ref;
    },
    etapas: [
      {
        txt: M => `Vá até o <b>galpão dos Corvos</b> no Porto (${Math.round(dP(M.d.base))} m)`,
        ini(M) {
          const B = M.d.base, L = M.d.inimigos = [];
          for (let k = 0; k < 7; k++) { const q = pontoLivre(B, 6, 26); L.push(inimigo(M, q.x, q.z, '🐦‍⬛ CORVO', { arma: k % 3 === 0 ? 'smg' : 'pistola' })); }
          const q = pontoLivre(B, 2, 10); L.push(M.d.chefe = inimigo(M, q.x, q.z, '👑 BICO-DE-FERRO', { hp: 5, arma: 'smg', cor: '#ff2d55' }));
        },
        tick(M) { mk(M, M.d.base, 0xff3b30, 10); rota(M.d.base, 'Galpão dos Corvos'); if (dP(M.d.base) < 75) { falar([['corvo', 'Olha o enxerido! Passa fogo!']]); return true; } },
      },
      {
        txt: M => `Elimine os Corvos: <b>${M.d.inimigos.filter(vivoAtor).length}</b> restantes${vivoAtor(M.d.chefe) ? ' • 👑 chefe vivo' : ''}`,
        tick(M) {
          const vivos = M.d.inimigos.filter(vivoAtor);
          if (!vivos.length) { announce('🐦‍⬛ NINHO FECHADO!', 'volte para a Dona Cida', '#30d158'); return true; }
          let cx = 0, cz = 0; for (const a of vivos) { cx += a.pos.x; cz += a.pos.z; } cx /= vivos.length; cz /= vivos.length;
          if (dP({ x: cx, z: cz }) > 40) { rota({ x: cx, z: cz }, 'Corvos'); mk(M, { x: cx, z: cz }, 0xff3b30, 8); } else if (G.waypoint?._ms) G.waypoint = null;
        },
      },
      { txt: () => 'Volte para a <b>Dona Cida</b> (C)', tick: M => irAtePessoa(M, 'cida') },
    ],
    fimExtra() { G.player.give?.('smg', 150); announce('🔫 SMG + 150 BALAS', 'presente da Dona Cida', '#bf5af2'); },
  },
  // ------------------------------------------------------------ 4. proteger alguém
  {
    id: 'testemunha', de: 'mada', nome: 'A Testemunha', premio: 2500, xp: 320,
    resumo: 'Seu Jair viu o Barão subornando um fiscal. Os Corvos querem calar ele.',
    desbloq: '🛡️ Madá: colete grátis a cada 3 min',
    falaIni: [['mada', 'Tô na escuta do rádio da polícia faz tempo. Tem coisa feia acontecendo.'], ['mada', 'Seu Jair, o jornaleiro, viu o Barão pagando um fiscal. Os Corvos tão indo atrás dele.'], ['mada', 'Protege ele e leva até a delegacia pra depor. Rápido!']],
    falaFim: [['jair', 'Obrigado, filho. Vou contar tudo pro delegado.'], ['mada', 'Boa! Agora o Barão tá nervoso. Passa aqui quando precisar de colete.']],
    prep(M, cp) {
      let q = M.d.salvo?.jair;
      if (!q) { for (let k = 0; k < 30 && !q; k++) { const p = randomSidewalkPoint(PERS.mada.pos, 360); if (p && dist(p, PERS.mada.pos) > 180) q = p; } q ||= randomSidewalkPoint(PERS.mada.pos, 300) || freePointNear(PERS.mada.pos, 120, 200); }
      M.d.salvo = { jair: { x: q.x, z: q.z } }; M.d.jp = { x: q.x, z: q.z };
      const a = spawnActor('civil', q.x, q.z, { label: '🧓 SEU JAIR', labelColor: '#c8e6c9' }); a.stay = true; M.atores.push(a); M.d.jair = a; M.d.vida = 100;
      if (cp) teleportar(q.x + 9, q.z + 4);
    },
    etapas: [
      {
        txt: M => `Encontre o <b>Seu Jair</b> (${Math.round(dP(M.d.jp))} m)`,
        tick(M) {
          const a = M.d.jair; if (!vivoAtor(a)) return 'Seu Jair não resistiu';
          mk(M, a.pos, 0x30d158, 2.5); rota(a.pos, 'Seu Jair');
          if (dP(a.pos) < 14) { falar([['jair', 'Graças a Deus! Eles tão vindo, tô ouvindo as motos!'], ['mada', 'Segura a onda aí. São três levas de Corvos.']]); return true; }
        },
      },
      {
        cp: true,
        txt: M => M.d.pausa > 0 && !(M.d.inimigos || []).some(vivoAtor) && M.d.onda < 3 ? `Próxima leva em <b>${Math.ceil(M.d.pausa)} s</b>… • Seu Jair ${barra(M.d.vida / 100, 0.3)}` : `Proteja o Seu Jair! Leva <b>${M.d.onda}/3</b> • Corvos: <b>${(M.d.inimigos || []).filter(vivoAtor).length}</b> • vida ${barra(M.d.vida / 100, 0.3)}`,
        ini(M) { M.d.onda = 0; M.d.pausa = 3; M.d.inimigos = []; },
        tick(M, dt) {
          const a = M.d.jair; if (!vivoAtor(a)) return 'Seu Jair não resistiu';
          a.yaw = Math.atan2(G.player.pos.x - a.pos.x, G.player.pos.z - a.pos.z);
          mk(M, a.pos, 0x30d158, 2.5);
          if (dP(a.pos) > 90) return 'você abandonou o Seu Jair';
          const vivos = M.d.inimigos.filter(vivoAtor);
          for (const e of vivos) if (dist(e.pos, a.pos) < 32) { M.d.vida -= dt * 1.1; if (Math.random() < dt * 0.25) { a.say(pick(['AI!', 'Socorro!', 'Tão atirando em mim!', 'Me tira daqui!']), 2); bip(300, 0.05, 'sawtooth', 0.03); } }
          if (M.d.vida <= 0) { a.die?.(null); return 'Seu Jair não resistiu'; }
          if (vivos.length) return;
          if (M.d.onda >= 3) { announce('✅ OS CORVOS RECUARAM', 'leve o Seu Jair até a delegacia', '#30d158'); return true; }
          if ((M.d.pausa -= dt) > 0) return;
          M.d.onda++; M.d.pausa = 5; const n = 2 + M.d.onda;
          for (let k = 0; k < n; k++) { const q = pontoFora(a.pos, 42, 60); M.d.inimigos.push(inimigo(M, q.x, q.z, '🐦‍⬛ CORVO', { arma: M.d.onda === 3 && k < 2 ? 'smg' : 'pistola' })); }
          announce(`🐦‍⬛ LEVA ${M.d.onda}/3`, `${n} Corvos chegando`, '#ff3b30');
        },
      },
      {
        txt: M => !G.player.inCar ? 'Pegue um <b>carro</b> para levar o Seu Jair' : G.player.inCar.T?.bike || G.player.inCar.heli || G.player.inCar.boat ? 'Esse veículo não serve: pegue um <b>carro</b>' : `Pare o carro perto do <b>Seu Jair</b> para ele entrar (${Math.round(dP(M.d.jair.pos))} m)`,
        tick(M) {
          const a = M.d.jair; if (!vivoAtor(a)) return 'Seu Jair não resistiu';
          const c = G.player.inCar; mk(M, a.pos, 0x30d158, 2.5); rota(a.pos, 'Seu Jair');
          if (c && !c.T?.bike && !c.heli && !c.boat && dist(c.pos, a.pos) < 11 && Math.abs(c.speed) < 3) { tirarAtor(a); M.d.jair = null; M.d.vipCar = c; sfx.click?.(); falar([['jair', 'Toca pra delegacia, e cuidado na direção!']]); return true; }
        },
      },
      {
        txt: M => G.player.inCar !== M.d.vipCar ? `Volte para o carro do Seu Jair! <b>${Math.ceil(40 - (M.fora || 0))} s</b>` : 'Leve o Seu Jair até a <b>Delegacia</b> ★',
        tick(M, dt) {
          const c = M.d.vipCar, D = G.world.policia || G.world.spawn;
          if (!vivoCarro(c)) return 'o carro do Seu Jair foi destruído';
          if (G.player.inCar !== c) { M.fora = (M.fora || 0) + dt; mk(M, c.pos, 0x30d158, 4); rota(c.pos, 'Carro do Jair'); return M.fora > 40 ? 'você largou o Seu Jair' : undefined; }
          M.fora = 0; mk(M, D, 0x3a7bff, 7); rota(D, 'Delegacia');
          if (dist(c.pos, D) < 18 && Math.abs(c.speed) < 3) { const s = spawnActor('civil', c.pos.x + Math.cos(c.yaw) * 2.6, c.pos.z - Math.sin(c.yaw) * 2.6); s.say?.('Valeu, filho! Deus te pague.', 5); return true; }
        },
      },
    ],
  },
  // ------------------------------------------------------------ 5. assalto + fuga da polícia
  {
    id: 'carroforte', de: 'mada', nome: 'O Carro-Forte do Barão', premio: 5000, xp: 420,
    resumo: 'O dinheiro sujo do Barão passa hoje num carro-forte. Ele não vai chegar.',
    desbloq: '📻 Madá: avisa no rádio quando a polícia desiste (fuga dá o dobro de XP)',
    falaIni: [['mada', 'Peguei a rota do carro-forte do Barão: é o caixa dois dele.'], ['mada', 'Danifica até ele parar, pega o malote e some da polícia.'], ['mada', 'Depois leva pra garagem do Tico. Ele esconde.']],
    falaFim: [['tico', 'Malote guardado. Ninguém acha aqui nem com cachorro.'], ['mada', 'O Barão vai sentir no bolso. Tá ficando sério, hein?']],
    prep(M, cp) {
      if (cp >= 3) return; // checkpoint da fuga: monta no volta()
      const q = pontoRua(PERS.mada.pos, 260, 420) || pontoRua(pPos(), 150, 500, false);
      if (!q) return 'sem rua livre por perto';
      const c = carroMissao(M, 'entrega', q, 0x8a9199, '💰 CARRO-FORTE', '#30d158', 1700); c.driver = 'missao'; iniciarRota(c); M.d.carro = c;
    },
    etapas: [
      {
        txt: M => `Intercepte o <b>carro-forte</b> (${Math.round(dP(M.d.carro.pos))} m)`,
        tick(M, dt) {
          const c = M.d.carro; if (!G.cars.includes(c)) return 'o carro-forte sumiu';
          if (c.driver === 'missao') dirigir(c, dt, 'calmo', 12);
          mk(M, c.pos, 0x30d158, 5); rota(c.pos, 'Carro-forte');
          if (dP(c.pos) < 55 || c.hp < c.maxHp) return true;
        },
      },
      {
        txt: M => `Danifique o carro-forte até ele parar ${barra(M.d.carro.hp / M.d.carro.maxHp, 0.45)}${M.longe > 0 ? ` <b style="color:#ff5c5c">escapando… ${Math.ceil(12 - M.longe)} s</b>` : ''}`,
        tick(M, dt) {
          const c = M.d.carro; if (!G.cars.includes(c)) return 'o carro-forte sumiu';
          if (c.hp < c.maxHp && !M.d.alarme) { M.d.alarme = true; if (G.wanted < 2) G.addWanted(2 - G.wanted); announce('🚨 ALARME DO CARRO-FORTE', 'a polícia foi chamada', '#ff3b30'); }
          if (c.driver === 'missao') dirigir(c, dt, M.d.alarme ? 'fuga' : 'calmo', M.d.alarme ? 19 : 12);
          mk(M, c.pos, 0x30d158, 5); rota(c.pos, 'Carro-forte');
          M.longe = dP(c.pos) > 350 ? (M.longe || 0) + dt : 0;
          if (M.longe > 12) return 'o carro-forte escapou';
          if (c.wreck || c.hp <= c.maxHp * 0.45 || c.driver === 'player') {
            pararCarro(c); const s = lado(c, -3.5, -2.6); M.d.malote = { x: s.x, z: s.z }; M.d.salvo = { assalto: { x: c.pos.x, z: c.pos.z } };
            if (!c.wreck) for (let k = 0; k < 2; k++) { const q = lado(c, k ? 3 : -3, 2); const g = spawnActor('policia', q.x, q.z, { label: '🛡️ SEGURANÇA', labelColor: '#4a8bff' }); M.atores.push(g); }
            if (G.wanted < 2) G.addWanted(2 - G.wanted);
            announce('💰 PAROU!', 'pegue o malote', '#30d158'); return true;
          }
        },
      },
      {
        txt: () => 'Pegue o <b>malote</b> 💰',
        ini(M) { M.d.obj = caixa3d(M, M.d.malote.x, M.d.malote.z, 0x2e7d32); },
        tick(M) {
          mk(M, M.d.malote, 0x30d158, 1.8); rota(M.d.malote, 'Malote');
          if (dP(M.d.malote) < (G.player.inCar ? 4.5 : 2.4)) { tirarObj(M, M.d.obj); sfx.cash?.(); if (G.wanted < 3) G.addWanted(3 - G.wanted); announce('💰 MALOTE NA MÃO!', 'agora despiste a polícia', '#ffd60a'); return true; }
        },
      },
      {
        cp: true,
        volta(M) {
          const A0 = M.d.salvo?.assalto || pPos(), q = pontoRua(A0, 0, 160, false) || pontoRua(pPos(), 0, 300, false);
          if (q) { const c = carroMissao(M, 'fastback', q, 0x0a0a0b, null); teleportar(q.x + 4, q.z + 4); G.player.enterCar(c); }
          if (G.wanted < 3) G.addWanted(3 - G.wanted);
        },
        txt: () => `Despiste a polícia! ${'★'.repeat(Math.ceil(G.wanted - 0.001))}<br><small>fique longe das viaturas até as estrelas sumirem</small>`,
        tick() { if (G.wanted <= 0) { announce('✅ DESPISTOU!', 'leve o malote para a garagem do Tico', '#30d158'); return true; } },
      },
      {
        txt: () => G.wanted > 0 ? 'A polícia voltou! Despiste antes de chegar ★' : 'Leve o malote para a <b>garagem do Tico</b> (T)',
        tick(M) { const of = PERS.tico.porta; mk(M, of, 0xff2d7a, 6); rota(of, 'Garagem do Tico'); if (dP(of) < 13 && G.wanted <= 0) return true; },
      },
    ],
  },
  // ------------------------------------------------------------ 6. contra o tempo
  {
    id: 'peca', de: 'tico', nome: 'Peça Urgente', premio: 2000, xp: 300,
    resumo: 'O hospital precisa de uma peça do gerador. O tempo é curto.',
    desbloq: '⏱️ Tico: a garagem agora libera um carro a cada 90 s',
    falaIni: [['tico', 'O gerador do hospital pifou e o Barão "esqueceu" de mandar o técnico.'], ['tico', 'A peça tá na garupa da minha moto. Passa por todos os pontos, o caminho é o mais rápido.'], ['tico', 'Se atrasar, desliga tudo lá. Vai!']],
    falaFim: [['tico', 'Chegou! O hospital tá com luz de novo.'], ['tico', 'Agora a garagem libera carro mais rápido pra você.']],
    prep(M) {
      const of = PERS.tico.porta, q = pontoLivre(of, 4, 10);
      const c = carroMissao(M, 'moto', { x: q.x, z: q.z, yaw: rand(0, 6) }, 0xff2d7a, '🏍️ MOTO DO TICO', '#ff4f8b'); M.d.moto = c;
      M.d.cps = rotaCheckpoints(of, G.world.hospital || G.world.spawn);
    },
    etapas: [
      {
        txt: () => 'Suba na <b>moto do Tico</b> 🏍️',
        tick(M) { const c = M.d.moto; if (!vivoCarro(c)) return 'a moto foi destruída'; mk(M, c.pos, 0xff2d7a, 2.5); rota(c.pos, 'Moto'); if (G.player.inCar === c) return true; },
      },
      {
        txt: M => `Leve a peça ao <b>Hospital</b>: ponto ${M.d.i + 1}/${M.d.cps.length} • ⏱ <b style="color:${M.d.t < 10 ? '#ff5c5c' : '#fff'}">${tempo(M.d.t)}</b>${G.player.inCar ? '' : '<br><small>volte para um veículo</small>'}`,
        ini(M) {
          let L = dist(pPos(), M.d.cps[0]); for (let k = 1; k < M.d.cps.length; k++) L += dist(M.d.cps[k - 1], M.d.cps[k]);
          M.d.i = 0; M.d.t = Math.round(L / 15.5 + 14); M.d.t0 = M.d.t; announce('⏱️ VALENDO!', `${tempo(M.d.t)} para chegar`, '#ff4f8b'); bip(1320, 0.3);
        },
        tick(M, dt) {
          if (M.d.moto.wreck && !G.player.inCar) return 'a moto foi destruída';
          M.d.t -= dt; if (M.d.t <= 0) return 'a peça chegou tarde demais';
          const a = M.d.cps[M.d.i], b = M.d.cps[M.d.i + 1], ult = M.d.i === M.d.cps.length - 1;
          mk(M, a, ult ? 0xffffff : 0xff2d7a, ult ? 9 : 8); if (b) mk(M, b, 0xffd6e7, 4);
          rota(a, ult ? 'Hospital' : 'Ponto');
          if (G.player.inCar && dP(a) < (ult ? 16 : 12)) { M.d.i++; bip(ult ? 1320 : 880, 0.12, 'triangle', 0.07); if (M.d.i >= M.d.cps.length) { M.d.bonus = Math.round(M.d.t * 20); return true; } }
        },
      },
    ],
    fimExtra(M) { if (M.d.bonus) addMoney(M.d.bonus, 'tempo de sobra'); },
  },
  // ------------------------------------------------------------ 7. helicóptero
  {
    id: 'ceu', de: 'mada', nome: 'Olho no Céu', premio: 3000, xp: 380,
    resumo: 'Fotografar de cima as propriedades do Barão para provar o esquema.',
    desbloq: '🗺️ Madá: as propriedades do Barão viram provas para o final',
    falaIni: [['mada', 'Preciso de fotos aéreas das propriedades do Barão. Prova pro jornal.'], ['mada', 'Tem um helicóptero no heliponto do parque. Voa por cima de cada ponto e fica um pouco lá em cima.'], ['mada', 'Depois pousa no mesmo heliponto. Sem arranhar, hein?']],
    falaFim: [['mada', 'Fotos perfeitas! Já mandei pro jornal.'], ['mada', 'O Barão tá encurralado. Ele vai fugir pra ilha dele... A Cida tem um plano.']],
    prep(M) {
      const ref = { x: G.world.spawn.x - 14, z: G.world.spawn.z - 12 };
      let h = G.cars.filter(c => c.heli && !c.wreck && c !== G.player.inCar).sort((a, b) => dist(a.pos, ref) - dist(b.pos, ref))[0];
      if (G.player.inCar?.heli && !G.player.inCar.wreck) h = G.player.inCar;
      if (!h || dist(h.pos, ref) > 60 && h !== G.player.inCar) { h = spawnHeli(ref.x, ref.z, 0.26, Math.PI, { color: 0xf2b705, stripe: 0x111111, home: { x: ref.x, z: ref.z, y: 0.26, name: 'Parque' } }); M.carros.push(h); }
      M.d.heli = h; M.d.base = h.home ? { x: h.home.x, z: h.home.z } : { x: h.pos.x, z: h.pos.z };
      const bancoP = G.banco?.porta?.(), pos = G.posto?.marcar ? (() => { const w = G.waypoint; G.posto.marcar(); const r = G.waypoint && { x: G.waypoint.x, z: G.waypoint.z }; G.waypoint = w; return r; })() : null;
      const B = (G.world.blocks || []).filter(b => b.district === 'porto' && b.type === 'galpao')[0];
      M.d.pts = [
        { x: bancoP?.x ?? -48, z: bancoP?.z ?? 156, nome: 'Banco do Barão' },
        { x: pos?.x ?? -36, z: pos?.z ?? -108, nome: 'Posto do Barão' },
        B ? { ...centro(B), nome: 'Galpão do Porto' } : { x: 480, z: 380, nome: 'Galpão do Porto' },
      ].map(p => ({ ...p, ok: false, t: 0 }));
    },
    etapas: [
      {
        txt: () => 'Pegue o <b>helicóptero</b> 🚁 no heliponto do parque',
        tick(M) { const h = M.d.heli; if (h.wreck) return 'o helicóptero foi destruído'; mk(M, h.pos, 0xffd60a, 6); rota(h.pos, 'Helicóptero'); if (G.player.inCar === h) { announce('🚁 DECOLAR', 'Espaço sobe • Shift desce', '#ffd60a'); return true; } },
      },
      {
        txt: M => {
          const f = M.d.pts.filter(p => p.ok).length, a = M.d.pts.find(p => !p.ok && p.t > 0);
          return G.player.inCar !== M.d.heli ? 'Volte para o helicóptero!' : a ? `📸 Fotografando <b>${a.nome}</b>… ${Math.round(a.t / 2.5 * 100)}%` : `Sobrevoe as propriedades do Barão: <b>${f}/3</b><br><small>fique a mais de 15 m de altura bem em cima do ponto</small>`;
        },
        tick(M, dt) {
          const h = M.d.heli; if (h.wreck) return 'o helicóptero foi destruído';
          if (G.player.inCar !== h) { mk(M, h.pos, 0xffd60a, 6); rota(h.pos, 'Helicóptero'); return; }
          const alt = h.pos.y - groundAt(h.pos.x, h.pos.z, h.pos.y - 0.5);
          let alvo = null;
          for (const p of M.d.pts) if (!p.ok) {
            mk(M, p, 0xbf5af2, 22);
            const d = dist(p, h.pos);
            if (d < 30 && alt > 15) { p.t += dt; if (Math.random() < dt * 4) bip(1500, 0.03, 'square', 0.03); if (p.t >= 2.5) { p.ok = true; sfx.click?.(); announce('📸 FOTO!', p.nome, '#bf5af2'); } }
            else p.t = Math.max(0, p.t - dt);
            if (!alvo || d < dist(alvo, h.pos)) alvo = p;
          }
          if (alvo) rota(alvo, alvo.nome); else { announce('📸 TODAS AS FOTOS!', 'pouse no heliponto do parque', '#30d158'); return true; }
        },
      },
      {
        txt: () => 'Pouse no <b>heliponto</b> de onde saiu',
        tick(M) {
          const h = M.d.heli; if (h.wreck) return 'o helicóptero foi destruído';
          mk(M, M.d.base, 0xffd60a, 8); rota(M.d.base, 'Heliponto');
          const alt = h.pos.y - groundAt(h.pos.x, h.pos.z, h.pos.y - 0.2);
          if (dist(h.pos, M.d.base) < 14 && alt < 1.2 && (h.vel?.length?.() ?? 0) < 3) return true;
        },
      },
    ],
  },
  // ------------------------------------------------------------ 8. lancha + chefão final
  {
    id: 'ilha', de: 'cida', nome: 'A Ilha do Barão', premio: 10000, xp: 1000,
    resumo: 'O Barão fugiu para a Ilha das Mansões. Último ato.',
    desbloq: '👑 Título LENDA DO PORTO e a gratidão da cidade',
    falaIni: [['cida', 'O Barão se escondeu na mansão dele, na Ilha das Mansões.'], ['cida', 'Pega uma lancha no píer da praia e acaba com isso. O porto é do povo!'], ['mada', 'Tô no rádio com você. Boa sorte.']],
    falaFim: [['barao', 'Isso... não... acabou...'], ['cida', 'ACABOU SIM! O porto é nosso!'], ['mada', 'A cidade inteira tá comentando. Você virou lenda, parceiro.']],
    prep(M) {
      const I = (G.ilhas?.lista || []).find(i => i.id === 'mansoes') || { x: -420, z: 1058, nome: 'Ilha das Mansões' };
      M.d.ilha = { x: I.x, z: I.z }; const px = G.world.pier?.x ?? -96; M.d.pier = { x: px, z: HALF + 32 };
    },
    etapas: [
      {
        txt: M => G.player.inCar?.boat ? 'Pronto: já está numa lancha!' : `Vá até o <b>píer da praia</b> (${Math.round(dP(M.d.pier))} m)`,
        tick(M) { mk(M, M.d.pier, 0x25f4ee, 6); rota(M.d.pier, 'Píer'); if (dP(M.d.pier) < 30 || G.player.inCar?.boat) return true; },
      },
      {
        txt: () => 'Pegue uma <b>lancha</b> 🚤',
        tick(M) {
          if (G.player.inCar?.boat) return true;
          const b = G.cars.filter(c => c.boat && !c.wreck).sort((a, b2) => dP(a.pos) - dP(b2.pos))[0];
          if (b) { mk(M, b.pos, 0x25f4ee, 4, WATER_Y); if (dP(b.pos) > 12) rota(b.pos, 'Lancha'); }
        },
      },
      {
        txt: M => `Navegue até a <b>Ilha das Mansões</b> (${Math.round(dP(M.d.ilha))} m)`,
        tick(M) { mk(M, M.d.ilha, 0xffd60a, 30); rota(M.d.ilha, 'Ilha das Mansões'); if (dP(M.d.ilha) < 95) return true; },
      },
      {
        cp: true,
        volta() { if (G.ilhas?.ir) { if (G.player.inCar) G.player.exitCar(true); G.ilhas.ir('mansoes'); } },
        txt: M => `Derrube o <b>Barão do Asfalto</b> e os capangas: <b>${M.d.inimigos.filter(vivoAtor).length}</b> de pé${vivoAtor(M.d.barao) ? ` • 🎩 ${barra(M.d.barao.hp / M.d.barao.maxHp, 0)}` : ''}`,
        ini(M) {
          const I = M.d.ilha, L = M.d.inimigos = [];
          for (let k = 0; k < 6; k++) { const q = pontoIlha(I, 8, 34); const a = inimigo(M, q.x, q.z, '🐦‍⬛ CAPANGA', { arma: k % 2 ? 'smg' : 'pistola', hp: 1.3 }); naIlha(a); L.push(a); }
          const q = pontoIlha(I, 0, 12); const b = M.d.barao = inimigo(M, q.x, q.z, '🎩 BARÃO DO ASFALTO', { arma: 'smg', hp: 9, cor: '#ffd60a' }); naIlha(b); L.push(b);
          b.say('Ninguém toma o que é meu!', 5); falar([['barao', 'Você de novo?! Capangas, ACABEM com ele!']]);
        },
        tick(M) {
          const vivos = M.d.inimigos.filter(vivoAtor);
          if (!vivos.length) { announce('🎩 O BARÃO CAIU!', 'o Porto está livre', '#ffd60a'); return true; }
          if (vivoAtor(M.d.barao) && dP(M.d.barao.pos) > 35) { rota(M.d.barao.pos, 'Barão'); mk(M, M.d.barao.pos, 0xffd60a, 3); }
          if (dP(M.d.ilha) > 400) return 'você fugiu da ilha';
        },
      },
    ],
    fimExtra() { feed('👑 <b>FIM DA CAMPANHA:</b> o streamer derrubou o <b>Barão do Asfalto</b> e virou <b>LENDA DO PORTO</b>!', 'legend'); },
  },
];
const MIS = Object.fromEntries(MISSOES.map(m => [m.id, m]));
const feita = id => S.feitas.includes(id);
const proxima = () => MISSOES.find(m => !feita(m.id)) || null;

// ================================================================ peças das missões
function carroMissao(M, tipo, p, cor, rotulo, corRot, hp) {
  const c = spawnCar(tipo, p.x, p.z, p.yaw ?? 0, cor != null ? { color: cor } : {});
  c.especial = true; c._ms = true; if (hp) c.hp = c.maxHp = hp;
  if (rotulo) rotular(c, rotulo, corRot);
  M.carros.push(c); return c;
}
function inimigo(M, x, z, rotulo, o = {}) {
  const a = spawnActor('gangue', x, z, { weapon: o.arma || 'pistola', hpMul: o.hp || 1, label: rotulo, labelColor: o.cor || '#ff6b6b' });
  a._ms = true; M.atores.push(a); return a;
}
function naIlha(a) { // pessoas usam terrainH (mar embaixo das ilhas): acerta a altura depois do passo normal
  const up = a.update;
  a.update = function (dt) {
    up.call(this, dt);
    const I = G.ilhas?.ilhaEm?.(this.pos.x, this.pos.z);
    if (I) { const y = G.ilhas.alturaIlha(I, this.pos.x, this.pos.z); if (y > this.pos.y) { this.pos.y = y; this.model.root.position.y = y; } }
  };
}
function caixa3d(M, x, z, cor) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.45), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.7, emissive: cor, emissiveIntensity: 0.25 }));
  m.position.set(x, chao(x, z) + 0.25, z); m.castShadow = true; G.scene.add(m); M.objs.push(m); return m;
}
function tirarObj(M, m) { if (!m) return; G.scene.remove(m); m.geometry?.dispose(); m.material?.dispose(); const i = M.objs.indexOf(m); if (i >= 0) M.objs.splice(i, 1); }
const centro = b => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });
function lado(c, s, f = 0) { const fw = c.forward; return { x: c.pos.x + fw.z * s + fw.x * f, z: c.pos.z - fw.x * s + fw.z * f }; }
function pontoLivre(p, a, b) {
  for (let k = 0; k < 40; k++) { const ang = rand(0, Math.PI * 2), d = rand(a, b), q = { x: p.x + Math.cos(ang) * d, z: p.z + Math.sin(ang) * d }; if (!collideCircle({ ...q }, 0.9) && terrainH(q.x, q.z) > WATER_Y - 0.3) return q; }
  return freePointNear(p, a, b);
}
function pontoFora(p, a, b) { // fora da vista da câmera quando dá
  let q = null; for (let k = 0; k < 14; k++) { q = pontoLivre(p, a, b); if (!G.noCampoDeVisao?.(q.x, q.z, 160)) return q; } return q;
}
function pontoIlha(I, a, b) {
  for (let k = 0; k < 60; k++) {
    const ang = rand(0, Math.PI * 2), d = rand(a, b), q = { x: I.x + Math.cos(ang) * d, z: I.z + Math.sin(ang) * d };
    const il = G.ilhas?.ilhaEm?.(q.x, q.z, -6); if (!il) continue;
    if (G.ilhas.alturaIlha(il, q.x, q.z) < WATER_Y + 0.4 || collideCircle({ ...q }, 0.9, 3)) continue;
    return q;
  }
  return { x: I.x + rand(-6, 6), z: I.z + rand(-6, 6) };
}
// ponto no meio de um trecho de rua (fora da vista), entre dmin e dmax de "perto"
function pontoRua(perto, dmin, dmax, foraVista = true) {
  for (let k = 0; k < 120; k++) {
    const i = randInt(0, N), j = randInt(0, N - 1), vert = Math.random() < 0.5;
    const p = vert ? { x: roadC(i), z: roadC(j) + STEP / 2, yaw: Math.random() < 0.5 ? 0 : Math.PI } : { x: roadC(j) + STEP / 2, z: roadC(i), yaw: Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2 };
    const d = dist(p, perto); if (d < dmin || d > dmax) continue;
    if (foraVista && G.noCampoDeVisao?.(p.x, p.z, 160)) continue;
    if (G.cars.some(c => dist(c.pos, p) < 9)) continue;
    return p;
  }
  return null;
}
// rota com pontos nos cruzamentos: anda em "L" alternando até o destino
function rotaCheckpoints(de, ate) {
  let i = idxDe(de.x), j = idxDe(de.z); const fi = idxDe(ate.x), fj = idxDe(ate.z), pts = [];
  let eixo = 0, k = 0;
  while ((i !== fi || j !== fj) && k++ < 30) {
    if (eixo === 0 && i !== fi) i += clamp(fi - i, -3, 3); else if (j !== fj) j += clamp(fj - j, -3, 3); else i += clamp(fi - i, -3, 3);
    eixo = 1 - eixo; pts.push({ x: roadC(i), z: roadC(j) });
  }
  if (pts.length < 4) { // perto demais: dá uma volta antes
    const vi = clamp(idxDe(de.x) + 3, 0, N), vj = clamp(idxDe(de.z) - 3, 0, N);
    pts.unshift({ x: roadC(vi), z: roadC(idxDe(de.z)) }, { x: roadC(vi), z: roadC(vj) }, { x: roadC(idxDe(de.x)), z: roadC(vj) });
  }
  pts.push({ x: ate.x, z: ate.z });
  return pts;
}

// ---------------------------------------------------------------- motorista da missão (fuga pelas ruas / passeio)
function iniciarRota(c) {
  const f = c.forward, hor = Math.abs(f.x) > Math.abs(f.z);
  const di = hor ? Math.sign(f.x) || 1 : 0, dj = hor ? 0 : Math.sign(f.z) || 1;
  let ti = idxDe(c.pos.x), tj = idxDe(c.pos.z);
  if (di) ti = clamp(idxDe(c.pos.x + di * STEP * 0.5), 0, N); else tj = clamp(idxDe(c.pos.z + dj * STEP * 0.5), 0, N);
  c._r = { i: ti, j: tj, di, dj, rev: 0, preso: 0, prox: null };
}
function escolher(c, modo) {
  const R = c._r, op = [[R.di, R.dj], [R.dj, -R.di], [-R.dj, R.di]].filter(([a, b]) => R.i + a >= 0 && R.i + a <= N && R.j + b >= 0 && R.j + b <= N);
  if (!op.length) return [-R.di, -R.dj];
  if (modo === 'fuga') {
    const p = pPos(); let best = op[0], bs = -1e9;
    for (const o of op) { const q = { x: roadC(R.i + o[0]), z: roadC(R.j + o[1]) }; const s = dist(q, p) + rand(0, 70) + (o[0] === R.di && o[1] === R.dj ? 25 : 0); if (s > bs) { bs = s; best = o; } }
    return best;
  }
  return Math.random() < 0.55 && op.some(o => o[0] === R.di && o[1] === R.dj) ? [R.di, R.dj] : pick(op);
}
function dirigir(c, dt, modo, vmax) {
  if (!c._r) iniciarRota(c);
  const R = c._r; if (c.wreck || c.driver !== 'missao') return;
  const alvo = { x: roadC(R.i), z: roadC(R.j) }, d = dist(alvo, c.pos);
  if (d < 26 && !R.prox) R.prox = escolher(c, modo);
  if (d < 7) { const [a, b] = R.prox || escolher(c, modo); R.di = a; R.dj = b; R.i = clamp(R.i + a, 0, N); R.j = clamp(R.j + b, 0, N); R.prox = null; return; }
  if (R.rev > 0) { R.rev -= dt; c.speed = -6; c.yaw += 1.2 * dt * (R.lado || 1); return; }
  const want = Math.atan2(alvo.x - c.pos.x, alvo.z - c.pos.z), err = angleDiff(c.yaw, want);
  c.yaw += clamp(err, -2.4 * dt, 2.4 * dt) * clamp(Math.abs(c.speed) / 5, 0.3, 1);
  const vira = R.prox && (R.prox[0] !== R.di || R.prox[1] !== R.dj);
  let alvoV = vmax; if (vira && d < 30) alvoV = Math.min(vmax, 10); if (Math.abs(err) > 0.6) alvoV = Math.min(alvoV, 8);
  c.speed += clamp(alvoV - c.speed, -22 * dt, (c.T.accel || 15) * dt);
  if (Math.abs(c.speed) < 1.5) { if ((R.preso += dt) > 1.2) { R.preso = 0; R.rev = 1; R.lado = Math.random() < 0.5 ? -1 : 1; } } else R.preso = 0;
}
function pararCarro(c) { if (c.driver === 'missao') c.driver = null; c._r = null; c.speed *= 0.3; }

// ================================================================ execução
let A = null;        // missão em andamento
let retry = null;    // { id, cp, salvo, ate }
const MKS = [];
function mk(M, p, cor, raio, y) { const i = M.mkUso++; MKS[i] ||= marcador(cor, raio); MKS[i].cor(cor).raio(raio).em(p.x, p.z, y); (M.alvos ||= []).push({ x: p.x, z: p.z, cor }); }
function rota(p, nome) {
  const q = pPos();
  if (Math.hypot(p.x - q.x, p.z - q.z) < 14) { if (G.waypoint?._ms) G.waypoint = null; return; }
  const W = G.waypoint;
  if (W?._ms && Math.hypot(W.x - p.x, W.z - p.z) < 6) return;
  if (W && !W._ms && !(A && A._rotaMinha)) { /* o jogador marcou outro destino: respeita até a próxima etapa */ if (A && A._wpUsuario === W) return; }
  G.waypoint = { x: p.x, z: p.z, name: nome, _ms: true }; if (A) A._rotaMinha = true;
}
function barra(f, lim) { f = clamp(f, 0, 1); const cor = f <= lim + 0.1 ? '#ff5c5c' : f < 0.6 ? '#ffd60a' : '#30d158'; return `<span style="display:inline-block;vertical-align:middle;width:90px;height:9px;background:rgba(255,255,255,.18);border-radius:5px;overflow:hidden;margin-left:4px"><span style="display:block;height:100%;width:${Math.round(f * 100)}%;background:${cor}"></span></span>`; }
function irAtePessoa(M, k) { const g = PERS[k].pos; mk(M, g, PERS[k].hex, 2.6); rota(g, PERS[k].nome); if (dP(g) < 7) return true; }

function podeComecar(aviso = true) {
  const P = G.player;
  if (!P || P.dead) return false;
  if (A) { if (aviso) announce('⚠️ JÁ TEM UMA MISSÃO', 'termine ou abandone pelo diário (F2)', '#ff9f0a'); return false; }
  if (G.missao) { if (aviso) announce('⚠️ TERMINE O QUE ESTÁ FAZENDO', 'bico ou corrida em andamento', '#ff9f0a'); return false; }
  if (G.interior) { if (aviso) announce('⚠️ SAIA DO LUGAR PRIMEIRO', '', '#ff9f0a'); return false; }
  return true;
}
function iniciar(id, o = {}) {
  const def = MIS[id]; if (!def || !podeComecar()) return false;
  const cp = clamp(o.cp | 0, 0, def.etapas.length - 1);
  A = { def, d: { salvo: o.salvo || null }, atores: [], carros: [], objs: [], mkUso: 0, alvos: [], i: -1, cp: 0, replay: !!o.replay || feita(id), t: 0 };
  G.missao = 'missao:' + id; retry = null;
  let erro = null;
  try { erro = def.prep?.(A, cp); if (!erro && cp > 0) def.etapas[cp].volta?.(A); } catch (e) { console.error('[missoes]', e); erro = 'erro ao montar'; }
  if (erro) { limpar(); announce('⚠️ MISSÃO INDISPONÍVEL', erro + ' • tente de novo', '#ff9f0a'); return false; }
  const P0 = PERS[def.de];
  if (!cp) { falar(def.falaIni || []); announce(`${P0.letra} • ${def.nome.toUpperCase()}`, `missão de ${P0.nome}${A.replay ? ' • repetindo (½ prêmio)' : ''}`, P0.cor); }
  else announce('↻ CHECKPOINT', def.nome, P0.cor);
  feed(`🎬 O streamer começou a missão <b>${esc(def.nome)}</b>!`, 'help');
  sfx.click?.(); bip(523, 0.1, 'triangle'); setTimeout(() => bip(784, 0.16, 'triangle'), 130);
  entrar(cp); return true;
}
function entrar(i) {
  A.i = i; A.longe = 0; A.fora = 0; A._rotaMinha = false;
  const E = A.def.etapas[i]; if (E.cp) A.cp = i;
  try { E.ini?.(A); } catch (e) { console.error('[missoes] ini', e); }
}
function limpar() {
  if (!A) return;
  for (const a of A.atores) { if (!a.dead) tirarAtor(a); else if (a.label) { a.model.root.remove(a.label); a.label = null; } }
  for (const c of A.carros) {
    if (!G.cars.includes(c)) continue;
    if (G.player?.inCar === c || G.lastCar === c || c.wreck) { rotular(c, null); c.especial = c.heli || c.boat ? c.especial : false; c._ms = false; if (c.driver === 'missao') c.driver = null; c._r = null; }
    else tirarCarro(c);
  }
  for (const m of [...A.objs]) tirarObj(A, m);
  for (const m of MKS) m?.some();
  if (G.waypoint?._ms) G.waypoint = null;
  A = null; G.missao = null; objetivo(null);
}
function concluir() {
  const def = A.def, nova = !feita(def.id), M = A;
  const v = Math.round(def.premio * (nova ? 1 : 0.5) * mult() / 10) * 10;
  try { def.fimExtra?.(M); } catch (e) { console.error('[missoes] fimExtra', e); }
  limpar();
  addMoney(v, 'missão'); sfx.cash?.();
  if (nova) S.feitas.push(def.id);
  S.ganhos += v; salvar();
  ganharXP(nova ? def.xp : Math.round(def.xp / 3), 'missão');
  announce(`✅ MISSÃO CUMPRIDA: ${def.nome.toUpperCase()}`, `${fmt(v)}${nova && def.desbloq ? ' • ' + def.desbloq.replace(/^\S+\s/, '') : ''}`, '#30d158');
  falar(def.falaFim || []);
  if (nova && def.desbloq) setTimeout(() => feed(`🔓 Desbloqueado: <b>${esc(def.desbloq)}</b>`, 'legend'), 1200);
  feed(`✅ Missão <b>${esc(def.nome)}</b> cumprida! +<b>${fmt(v)}</b>`, 'legend');
  bip(659, 0.12, 'triangle', 0.08); setTimeout(() => bip(880, 0.12, 'triangle', 0.08), 140); setTimeout(() => bip(1318, 0.3, 'triangle', 0.08), 280);
  const px = proxima(); if (nova && px) setTimeout(() => { if (!A) announce('📜 NOVA MISSÃO', `${PERS[px.de].letra} • ${PERS[px.de].nome}: ${px.nome}`, PERS[px.de].cor); }, 6500);
  if (nova && !px) setTimeout(() => announce('👑 LENDA DO PORTO', 'campanha completa! repita as missões pelo diário (F2)', '#ffd60a'), 6500);
  atualizarDiario();
}
function falhar(motivo) {
  if (!A) return;
  const def = A.def, cp = A.cp || 0, salvo = A.d.salvo || null;
  limpar();
  retry = { id: def.id, cp, salvo, ate: 0 };
  announce('❌ MISSÃO FALHOU', motivo, '#ff3b30');
  feed(`❌ A missão <b>${esc(def.nome)}</b> falhou: ${esc(motivo)}.`, 'sab');
  bip(330, 0.2, 'sawtooth', 0.06); setTimeout(() => bip(220, 0.35, 'sawtooth', 0.06), 200);
  atualizarDiario();
}
function abandonar() { if (A) falhar('você desistiu'); }
function tentarDeNovo() { if (!retry) return false; const r = retry; if (!podeComecar()) return false; return iniciar(r.id, { cp: r.cp, salvo: r.salvo }); }

let interiorAviso = false;
function tickMissao(dt) {
  const P = G.player;
  if (P.dead) return falhar('você caiu');
  if (G.interior) { objetivo(`<b>${esc(A.def.nome)}</b><br><small>missão pausada — saia do lugar para continuar</small>`, A.def.de); if (!interiorAviso) { interiorAviso = true; } return; }
  interiorAviso = false;
  A.t += dt; A.mkUso = 0; A.alvos = [];
  const E = A.def.etapas[A.i];
  let r;
  try { r = E.tick(A, dt); } catch (e) { console.error('[missoes] tick', e); r = undefined; }
  if (!A) return;
  for (let i = A.mkUso; i < MKS.length; i++) MKS[i]?.some();
  if (r === true) {
    if (A.i + 1 >= A.def.etapas.length) return concluir();
    bip(988, 0.08, 'triangle', 0.06); entrar(A.i + 1); return;
  }
  if (typeof r === 'string') return falhar(r);
  let html = ''; try { html = E.txt(A); } catch {}
  objetivo(`<span style="opacity:.75;font-size:.8em">${PERS[A.def.de].letra} • ${esc(A.def.nome.toUpperCase())} • ${A.i + 1}/${A.def.etapas.length}</span><br>${html}`, A.def.de);
}

// ================================================================ UI: objetivo, legenda, nível, diário
const $ = id => document.getElementById(id);
function css() {
  if ($('msCss')) return;
  const s = document.createElement('style'); s.id = 'msCss';
  s.textContent = `
  #msObj{position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:27;pointer-events:none;font:700 clamp(12px,1.9vw,17px)/1.35 'Segoe UI',Arial,sans-serif;color:#fff;text-align:center;text-shadow:0 2px 3px #000;background:rgba(0,0,0,.6);border:2px solid #ffd60a;border-radius:10px;padding:6px 16px;display:none;max-width:min(92vw,640px)}
  #msObj b{color:#ffe27a}
  #msLeg{position:fixed;left:50%;bottom:max(17%,290px);transform:translateX(-50%);z-index:27;pointer-events:none;font:600 clamp(13px,2vw,19px)/1.35 'Segoe UI',Arial,sans-serif;color:#fff;text-align:center;text-shadow:0 2px 3px #000,0 0 8px #000;background:rgba(0,0,0,.45);border-radius:8px;padding:6px 14px;max-width:min(90vw,760px);opacity:0;transition:opacity .25s}
  #msLeg.on{opacity:1}
  #msNivel{font:800 12px/1.2 'Segoe UI',Arial,sans-serif;color:#ffe27a;text-shadow:0 1px 2px #000;margin-top:2px;display:flex;align-items:center;justify-content:flex-end;gap:6px;pointer-events:none}
  #msNivel i{display:inline-block;width:70px;height:5px;background:rgba(255,255,255,.22);border-radius:3px;overflow:hidden}#msNivel i b{display:block;height:100%;background:#ffd60a}
  #msXp{position:fixed;right:30px;top:112px;z-index:27;pointer-events:none;font:800 13px 'Segoe UI',Arial;color:#ffe27a;text-shadow:0 1px 2px #000;opacity:0;transition:opacity .3s,transform .9s;transform:translateY(0)}
  #msDiario{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:'Segoe UI',Arial,sans-serif}
  #msDiario.on{display:flex}
  #msDiario .bx{background:#14181f;color:#eee;border:2px solid #ffd60a;border-radius:12px;width:min(94vw,620px);max-height:88vh;overflow:auto;padding:14px 18px 18px;box-shadow:0 10px 40px #000;-webkit-overflow-scrolling:touch}
  #msDiario h2{margin:0 0 6px;font:italic 900 24px 'Arial Black',Arial;color:#ffd60a}
  #msDiario h3{margin:14px 0 6px;font:900 14px 'Segoe UI',Arial;color:#9fb3c8;letter-spacing:1px}
  #msDiario .ln{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.05);margin:4px 0;font-size:14px}
  #msDiario .lt{flex:1;min-width:0}#msDiario .lt small{display:block;opacity:.7}
  #msDiario .lt-ok{opacity:.6}
  #msDiario .lg{display:inline-flex;width:24px;height:24px;border-radius:6px;align-items:center;justify-content:center;font:900 13px Arial;color:#111;flex:none}
  #msDiario button{background:#ffd60a;color:#111;border:0;border-radius:7px;padding:6px 10px;font:800 12px 'Segoe UI',Arial;cursor:pointer;flex:none}
  #msDiario button.sec{background:#2a3340;color:#fff}
  #msDiario .x{float:right;background:#c62828;color:#fff;font-size:16px;padding:4px 11px}
  #msDiario .pb{height:8px;background:rgba(255,255,255,.15);border-radius:4px;overflow:hidden;margin:4px 0}#msDiario .pb b{display:block;height:100%;background:#ffd60a}
  #msBtn{position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:30;width:40px;height:40px;border-radius:50%;background:rgba(0,0,0,.55);border:2px solid #ffd60a;color:#fff;font-size:20px;display:none;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;user-select:none}
  body.toque #msBtn{display:flex}
  body.toque #msObj{top:52px;font-size:12px;padding:4px 10px}
  body.toque #msLeg{bottom:auto;top:40%;font-size:13px}
  #msMini,#msBig{position:fixed;pointer-events:none}
  `;
  document.head.appendChild(s);
}
function el(id, tag = 'div', pai = document.body) { let e = $(id); if (!e) { e = document.createElement(tag); e.id = id; pai.appendChild(e); } return e; }
function objetivo(html, quem) {
  const e = el('msObj');
  if (html == null) { e.style.display = 'none'; e._h = ''; return; }
  e.style.display = ''; e.style.borderColor = PERS[quem]?.cor || '#ffd60a';
  const bico = $('bicoPainel'); e.style.top = bico && bico.style.display !== 'none' && bico._h ? (document.body.classList.contains('toque') ? '96px' : '112px') : '';
  if (e._h !== html) { e._h = html; e.innerHTML = html; }
}
// legendas (diálogo curto)
let fila = [], falaT = 0;
function falar(linhas) { for (const [q, t] of linhas) fila.push({ q, t, dur: clamp(t.length * 0.055, 2.8, 6.5) }); if (!falaT) proxFala(); }
function proxFala() {
  const e = el('msLeg'), L = fila.shift();
  if (!L) { e.classList.remove('on'); falaT = 0; return; }
  e.innerHTML = `<b style="color:${FALA_COR[L.q] || '#fff'}">${esc(FALA_NOME[L.q] || L.q)}:</b> ${esc(L.t)}`; e.classList.add('on'); falaT = L.dur;
}
function tickFala(dt) { if (falaT > 0 && (falaT -= dt) <= 0) { falaT = 0; proxFala(); } }
// nível embaixo do dinheiro
function atualizarNivel() {
  const tr = $('topright'); if (!tr) return;
  let e = $('msNivel');
  if (!e) { e = document.createElement('div'); e.id = 'msNivel'; const pops = $('moneyPops'); tr.insertBefore(e, pops || null); }
  const n = nivelDe(S.xp), t = n.n >= 15 ? ' • LENDA' : '';
  e.innerHTML = `⭐ NV ${n.n}${t}<i><b style="width:${Math.round(n.resto / n.prox * 100)}%"></b></i>`;
  e.title = `${n.resto}/${n.prox} XP`;
}
let xpT = 0;
function popXP(txt) { const e = el('msXp'); e.textContent = txt; e.style.opacity = '1'; e.style.transform = 'translateY(0)'; xpT = 1.6; const nv = $('msNivel'); if (nv) { const r = nv.getBoundingClientRect(); e.style.top = (r.bottom + 2) + 'px'; e.style.right = (innerWidth - r.right) + 'px'; } }
function tickXP(dt) { if (xpT > 0 && (xpT -= dt) <= 0) { const e = $('msXp'); if (e) { e.style.opacity = '0'; e.style.transform = 'translateY(-14px)'; } } }

// ---------------------------------------------------------------- diário (F2 / botão 📜)
let diarioAberto = false;
function abrirDiario() {
  if (!G.started || G.player?.dead || diarioAberto || G.mapOpen || G.shopOpen) return;
  const pausado = G.paused && $('pause')?.classList.contains('show');
  if (pausado) return; // menu de pausa por cima: não mexe
  diarioAberto = true; G._msPausou = !G.paused; G.paused = true;
  document.exitPointerLock?.();
  $('msDiario').classList.add('on'); atualizarDiario();
}
function fecharDiario() {
  if (!diarioAberto) return;
  diarioAberto = false; $('msDiario').classList.remove('on');
  if (G._msPausou) { G.paused = false; if (!G.celular) document.querySelector('#game canvas')?.requestPointerLock?.(); }
  G._msPausou = false;
}
function atualizarDiario() {
  const box = $('msDiario'); if (!box || !diarioAberto) return;
  const n = nivelDe(S.xp), px = proxima(), D = desafiosHoje();
  const linhaM = (m, i) => {
    const P0 = PERS[m.de], ok = feita(m.id), ativa = A?.def === m, disp = !ok && m === px;
    const bt = ativa ? `<button data-a="abandonar" class="sec">✖ Abandonar</button>` : retry?.id === m.id && !A ? `<button data-a="retry">↻ Tentar de novo</button>` : disp ? `<button data-a="gps" data-p="${m.de}">📍 GPS</button>` : ok && !A && !G.missao ? `<button data-a="replay" data-id="${m.id}" class="sec">↻ Jogar de novo</button>` : '';
    return `<div class="ln"><span class="lg" style="background:${P0.cor}">${P0.letra}</span><div class="lt ${ok ? 'lt-ok' : ''}"><b>${i + 1}. ${esc(m.nome)}</b> ${ok ? '✅' : ativa ? '▶️' : disp ? '🆕' : '🔒'}<small>${ok || disp || ativa ? esc(m.resumo) + (disp ? ` — fale com ${P0.nome}` : '') : 'termine a anterior'}${ok && m.desbloq ? '<br>🔓 ' + esc(m.desbloq) : ''}</small></div>${bt}</div>`;
  };
  const vant = VANTAGENS.map(([lv, t]) => `<div class="ln"><span class="lg" style="background:${n.n >= lv ? '#30d158' : '#555'}">${lv}</span><div class="lt ${n.n >= lv ? '' : 'lt-ok'}">${esc(t)}</div></div>`).join('');
  const des = D.lista.map(d => { const T = DESAFIOS[d.id]; const f = clamp(d.prog / T.meta, 0, 1); return `<div class="ln"><div class="lt"><b>${d.ok ? '✅' : '🎯'} ${esc(T.txt)}</b><div class="pb"><b style="width:${Math.round(f * 100)}%;background:${d.ok ? '#30d158' : '#ffd60a'}"></b></div><small>${T.fmt ? T.fmt(d.prog) : Math.floor(d.prog)} / ${T.fmt ? T.fmt(T.meta) : T.meta} • prêmio ${fmt(600 * mult())} + 150 XP</small></div></div>`; }).join('');
  box.innerHTML = `<div class="bx"><button class="x" data-a="fechar">✕</button><h2>📜 DIÁRIO DO PORTO</h2>
    <div>⭐ <b>Nível ${n.n}</b>${n.n >= 15 ? ' — <b style="color:#ffd60a">LENDA DO PORTO</b>' : ''} • ${n.resto}/${n.prox} XP para o próximo<div class="pb"><b style="width:${Math.round(n.resto / n.prox * 100)}%"></b></div>
    <small style="opacity:.7">XP: missões, bicos, corridas, fugas da polícia, inimigos e desafios • missões cumpridas: ${S.feitas.length}/${MISSOES.length} • ganho em missões: ${fmt(S.ganhos)}</small></div>
    ${A ? `<div class="ln" style="border:1px solid #ffd60a"><div class="lt"><b>▶️ Agora: ${esc(A.def.nome)}</b><small>${(() => { try { return A.def.etapas[A.i].txt(A); } catch { return ''; } })()}</small></div><button data-a="abandonar" class="sec">✖ Abandonar</button></div>` : retry ? `<div class="ln" style="border:1px solid #ff5c5c"><div class="lt"><b>❌ ${esc(MIS[retry.id].nome)} falhou</b><small>tente de novo do último checkpoint</small></div><button data-a="retry">↻ Tentar de novo</button></div>` : ''}
    <h3>CAMPANHA — OS DONOS DO PORTO</h3>${MISSOES.map(linhaM).join('')}
    <h3>DESAFIOS DE HOJE ${D.bonus ? '✅ bônus pego' : '(os 3 = bônus ' + fmt(1500 * mult()) + ')'}</h3>${des}
    <h3>RECOMPENSAS POR NÍVEL</h3>${vant}
    <div style="margin-top:10px;opacity:.6;font-size:12px">F2 ou Esc fecha • os personagens aparecem no mapa com a letra (C, T, M)</div></div>`;
}
function acaoDiario(a, b) {
  if (a === 'fechar') return fecharDiario();
  if (a === 'abandonar') { abandonar(); return atualizarDiario(); }
  if (a === 'gps') { const p = PERS[b.dataset.p]?.pos; if (p) { G.waypoint = { x: p.x, z: p.z, name: PERS[b.dataset.p].nome }; announce('📍 MARCADO NO GPS', PERS[b.dataset.p].nome, PERS[b.dataset.p].cor); } return fecharDiario(); }
  if (a === 'retry') { fecharDiario(); tentarDeNovo(); return; }
  if (a === 'replay') { fecharDiario(); iniciar(b.dataset.id, { replay: true }); return; }
}

// ================================================================ personagens no mundo
let montado = false;
// porta de referência: a do tipo certo mais perto do começo do jogo (o mapa muda com a semente do servidor; as lojas
// e oficinas entram no G.world.doors aos poucos, então isto roda de novo nos primeiros 90 s)
function portaDe(P0) {
  const [tipo, x0, z0] = P0.perto, ref = G.world.spawn || { x: x0, z: z0 };
  const ds = (G.world.doors || []).filter(d => d.type === tipo).sort((a, b) => Math.hypot(a.x - ref.x, a.z - ref.z) - Math.hypot(b.x - ref.x, b.z - ref.z));
  return ds[0] ? { x: ds[0].x, z: ds[0].z, ok: true } : { x: x0, z: z0, ok: false };
}
function posicionar(P0) {
  const porta = portaDe(P0);
  if (P0.porta && Math.hypot(P0.porta.x - porta.x, P0.porta.z - porta.z) < 3) return false;
  let q = null;
  for (let t = 0; t < 40 && !q; t++) { const c = pontoLivre(porta, 5, 9); if (!isRoad(c.x, c.z) && Math.abs(c.x) < HALF && Math.abs(c.z) < HALF) q = c; }
  q ||= pontoLivre(porta, 5, 9);
  P0.porta = porta; P0.pos = { x: q.x, z: q.z };
  if (vivoAtor(P0.ator)) { P0.ator.pos.x = q.x; P0.ator.pos.z = q.z; }
  return true;
}
let montadoT = 0;
function montar() {
  montadoT = G.t;
  montado = true; css();
  for (const [k, P0] of Object.entries(PERS)) {
    posicionar(P0);
    P0.mk = marcador(P0.hex, 1.6); P0.ator = null; P0.voltaT = 0; P0.k = k; P0.resT = 3;
  }
  el('msDiario').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) { e.stopPropagation(); acaoDiario(b.dataset.a, b); } });
  el('msDiario').addEventListener('pointerdown', e => e.stopPropagation());
  const bt = el('msBtn'); bt.textContent = '📜';
  bt.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); diarioAberto ? fecharDiario() : abrirDiario(); });
  atualizarNivel(); desafiosHoje();
  if (!S.feitas.length && !S._dica) setTimeout(() => { if (!A) { announce('📜 MISSÕES NO PORTO', 'procure a letra C no radar: Dona Cida tem trabalho • F2 abre o diário', '#ff9f0a'); S._dica = 1; salvar(); } }, 9000);
}
function tickPessoas(dt) {
  const px = proxima();
  for (const P0 of Object.values(PERS)) {
    if (!A && G.t - montadoT < 90 && (P0.resT -= dt) <= 0) { P0.resT = 3; posicionar(P0); }
    // pessoa em pé no lugar (volta se morrer ou sumir, longe da vista)
    if (!vivoAtor(P0.ator)) {
      if (P0.ator && G.actors.includes(P0.ator) && P0.ator.dead && P0.ator.label) { P0.ator.model.root.remove(P0.ator.label); P0.ator.label = null; }
      if ((P0.voltaT -= dt) <= 0 && !G.noCampoDeVisao?.(P0.pos.x, P0.pos.z, 200) && dP(P0.pos) > 25) {
        const a = spawnActor('civil', P0.pos.x, P0.pos.z, { label: `${P0.letra} • ${P0.nome.toUpperCase()}`, labelColor: P0.cor }); a.stay = true; a._msPessoa = true; P0.ator = a; P0.voltaT = 30;
      }
    } else {
      const a = P0.ator; a.pos.x = P0.pos.x; a.pos.z = P0.pos.z;
      if (dP(P0.pos) < 18) a.yaw += angleDiff(a.yaw, Math.atan2(pPos().x - a.pos.x, pPos().z - a.pos.z)) * Math.min(1, dt * 3);
    }
    const tem = !A && px?.de === P0.k;
    if (tem && !G.interior) P0.mk.em(P0.pos.x, P0.pos.z).tick(dt); else P0.mk.some();
  }
  servicosAuto();
}
// serviços liberados pelas missões (no automático ao chegar perto; o carro do Tico é no E)
function cdOk(k, seg) { return !S.cds[k] || Date.now() - S.cds[k] > seg * 1000; }
function servicosAuto() {
  const P = G.player; if (P.dead || P.inCar || G.interior) return;
  const C = PERS.cida, M0 = PERS.mada;
  if (feita('caminhonete') && dP(C.pos) < 3.5 && cdOk('comida', 120)) {
    S.cds.comida = Date.now(); salvar(); P.hp = 100;
    let txt = 'vida cheia';
    if (feita('ninho')) { for (const w of Object.keys(P.weapons)) if (P.weapons[w] !== Infinity) P.weapons[w] += w === 'lanca' ? 4 : w === 'escopeta' ? 16 : 60; txt += ' + munição'; }
    sfx.pickup?.(); announce('🍲 PRATO FEITO DA CIDA', txt, '#ff9f0a'); C.ator?.say?.(pick(['Come tudo, hein!', 'Saco vazio não para em pé!', 'Leva umas balas também.']), 4);
  }
  if (feita('testemunha') && dP(M0.pos) < 3.5 && cdOk('colete', 180)) { S.cds.colete = Date.now(); salvar(); P.armor = 100; sfx.pickup?.(); announce('🛡️ COLETE DA MADÁ', 'colete cheio', '#25f4ee'); M0.ator?.say?.('Volta inteiro, hein?', 4); }
}
function carroDoTico() {
  const cd = feita('peca') ? 90 : 180;
  if (!cdOk('carro', cd)) { const s = Math.ceil((cd * 1000 - (Date.now() - S.cds.carro)) / 1000); announce('🚗 GARAGEM DO TICO', `próximo carro em ${tempo(s)}`, '#ff4f8b'); return; }
  const T0 = PERS.tico, q = pontoLivre(T0.pos, 4, 9);
  const c = spawnCar(pick(['fastback', 'esportivo', 'cupe', 'suv', 'picape']), q.x, q.z, rand(0, 6)); G.lastCar = c;
  S.cds.carro = Date.now(); salvar(); sfx.click?.(); announce('🚗 CARRO DA GARAGEM', 'presente do Tico • F entra', '#ff4f8b'); T0.ator?.say?.('Cuida bem dela!', 4);
}
// tecla E
function perto() {
  if (!montado) return null;
  const P = G.player; if (!P || P.dead || G.interior) return null;
  if (P.inCar && Math.abs(P.inCar.speed) > 2) return null;
  if (retry && !A && !G.missao && retry.ate > G.t) { const m = MIS[retry.id]; return { help: `↻ Aperte <kbd>E</kbd> para tentar de novo <b>${esc(m.nome)}</b><br><small>do último checkpoint • ${Math.ceil(retry.ate - G.t)} s</small>`, act: () => tentarDeNovo() }; }
  if (A) return null;
  const px = proxima(), r = P.inCar ? 7 : 3.2;
  for (const P0 of Object.values(PERS)) {
    if (!P0.pos || dP(P0.pos) > r) continue;
    if (px?.de === P0.k) return { help: `${P0.letra} Aperte <kbd>E</kbd> para falar com <b>${P0.nome}</b><br><small>missão: <b>${esc(px.nome)}</b></small>`, act: () => iniciar(px.id) };
    if (P0.k === 'tico' && feita('encomenda') && !P.inCar) return { help: `🚗 Aperte <kbd>E</kbd> para pegar um <b>carro da garagem do Tico</b>`, act: carroDoTico };
    if (!px && !P.inCar) return { help: `${P0.letra} <b>${P0.nome}</b>: "Valeu por tudo, lenda!" • missões de novo no diário (F2)`, act: null };
  }
  return null;
}

// ================================================================ XP de outras atividades + desafios do dia
const DESAFIOS = {
  kills: { txt: 'Derrube 12 inimigos', meta: 12 },
  semBater: { txt: 'Dirija 2 km sem bater', meta: 2000, fmt: v => (v / 1000).toFixed(1) + ' km' },
  bicos: { txt: 'Ganhe R$ 1.200 em bicos', meta: 1200, fmt: v => fmt(v) },
  drift: { txt: 'Faça um drift de 4 s', meta: 4, fmt: v => v.toFixed(1) + ' s' },
  empinar: { txt: 'Empine a moto por 5 s', meta: 5, fmt: v => v.toFixed(1) + ' s' },
  fuga: { txt: 'Fuja da polícia com 2★ ou mais', meta: 1 },
  heli: { txt: 'Voe 1,5 km de helicóptero', meta: 1500, fmt: v => (v / 1000).toFixed(1) + ' km' },
  barco: { txt: 'Navegue 1 km de lancha', meta: 1000, fmt: v => (v / 1000).toFixed(1) + ' km' },
  corrida: { txt: 'Ganhe uma medalha numa corrida de rua', meta: 1 },
  dinheiro: { txt: 'Junte R$ 2.500 hoje', meta: 2500, fmt: v => fmt(v) },
};
function hoje() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function desafiosHoje() {
  const dia = hoje();
  if (!S.desafios || S.desafios.dia !== dia || !S.desafios.lista.every(d => DESAFIOS[d.id])) {
    let h = 0; for (const ch of dia) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const ids = Object.keys(DESAFIOS), lista = [];
    while (lista.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const id = ids[h % ids.length]; if (!lista.some(d => d.id === id)) lista.push({ id, prog: 0, ok: false }); }
    S.desafios = { dia, lista, bonus: false }; salvar();
  }
  return S.desafios;
}
function progresso(id, v, modo = 'soma') {
  const D = desafiosHoje(), d = D.lista.find(x => x.id === id); if (!d || d.ok) return;
  const T = DESAFIOS[id];
  if (modo === 'max') d.prog = Math.max(d.prog, v); else if (modo === 'zera') d.prog = 0; else d.prog += v;
  if (d.prog >= T.meta) {
    d.ok = true; d.prog = T.meta; const v2 = Math.round(600 * mult());
    addMoney(v2, 'desafio'); announce('🎯 DESAFIO DO DIA!', `${T.txt} • ${fmt(v2)}`, '#30d158'); feed(`🎯 Desafio do dia cumprido: <b>${esc(T.txt)}</b>`, 'legend');
    sfx.cash?.(); ganharXP(150, 'desafio');
    if (!D.bonus && D.lista.every(x => x.ok)) { D.bonus = true; const b = Math.round(1500 * mult()); setTimeout(() => { addMoney(b, 'desafio'); announce('🏆 TODOS OS DESAFIOS DE HOJE!', fmt(b), '#ffd60a'); ganharXP(300, 'bônus'); }, 2500); }
  }
  salvarLeve();
}
let salvarT = 0; function salvarLeve() { salvarT = 2; }

const BICOS = /^(táxi|resgate|nível|pizza|rodada|vigilante)$/;
function observarDinheiro() {
  const box = $('moneyPops'); if (!box || box._ms) return; box._ms = true;
  new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) {
      const t = (n.textContent || '').trim(), r = /^([+−-])R\$ ([\d.]+)\s*(.*)$/.exec(t); if (!r) continue;
      const v = +r[2].replace(/\./g, ''), why = r[3].trim(); if (r[1] !== '+' || !v) continue;
      if (!/^(missão|desafio|subiu de nível|carro inteiro|tempo de sobra)$/.test(why)) progresso('dinheiro', v);
      if (BICOS.test(why)) { ganharXP(Math.min(150, v / 12), 'bico'); progresso('bicos', v); }
      else if (why === 'corrida') { ganharXP(40 + Math.min(200, v / 15), 'corrida'); progresso('corrida', 1); }
      else { const d = /^(drift|empinada) ([\d.]+)s$/.exec(why); if (d) progresso(d[1] === 'drift' ? 'drift' : 'empinar', +d[2], 'max'); }
    }
  }).observe(box, { childList: true });
}
// rastreio leve (2x por segundo + distância a cada quadro)
let rastT = 0, maxEstrelas = 0, ultPos = null, ultHp = null, ultCarro = null, eraMorto = false;
function rastrear(dt) {
  const P = G.player;
  // fuga da polícia
  if (P.dead) { maxEstrelas = 0; eraMorto = true; }
  else if (G.wanted > 0) maxEstrelas = Math.max(maxEstrelas, Math.ceil(G.wanted - 0.001));
  else if (maxEstrelas > 0) { if (maxEstrelas >= 2) { const dobro = feita('carroforte') ? 2 : 1; ganharXP(30 * maxEstrelas * dobro, 'fuga'); progresso('fuga', 1); S.fugas++; if (dobro > 1) announce('📻 MADÁ NO RÁDIO', 'a polícia desistiu de você!', '#25f4ee'); } maxEstrelas = 0; }
  // renasceu: vantagens do nível
  if (eraMorto && !P.dead) {
    eraMorto = false; const n = nivel();
    if (n >= 3) P.armor = Math.max(P.armor, 50);
    if (n >= 8) P.give?.('smg', 60);
  }
  // distância
  const c = P.inCar;
  if (c && !P.dead) {
    const p = c.pos, d = ultPos && ultCarro === c ? Math.min(4, Math.hypot(p.x - ultPos.x, p.z - ultPos.z)) : 0;
    if (c.heli) { if (p.y - terrainH(p.x, p.z) > 3) progresso('heli', d); }
    else if (c.boat) progresso('barco', d);
    else { if (ultCarro === c && ultHp != null && c.hp < ultHp - 4) progresso('semBater', 0, 'zera'); else if (d > 0.02) progresso('semBater', d); }
    ultPos = { x: p.x, z: p.z }; ultHp = c.hp; ultCarro = c;
  } else { ultPos = null; ultCarro = null; ultHp = null; }
  // inimigos derrubados
  if ((rastT -= dt) > 0) return; rastT = 0.5;
  const q = pPos();
  for (const a of G.actors) if (a.dead && !a._msK && a.kind !== 'civil' && a.K.hostile && Math.hypot(a.pos.x - q.x, a.pos.z - q.z) < 160) { a._msK = true; if (a.deadT < 3) { S.kills++; progresso('kills', 1); ganharXP(a.K.boss ? 150 : a._ms ? 6 : 3); } }
  if (salvarT > 0 && (salvarT -= 0.5) <= 0) salvar();
}

// ================================================================ ícones no minimapa e no mapa grande
let mini = null, miniCtx = null, miniRef = 0;
function posMini(src) {
  const r = src.getBoundingClientRect();
  mini.style.left = r.left + 'px'; mini.style.top = r.top + 'px'; mini.style.width = r.width + 'px'; mini.style.height = r.height + 'px';
  if (mini.width !== src.width) mini.width = src.width; if (mini.height !== src.height) mini.height = src.height;
  let z = 0; for (let e = src; e && e !== document.body; e = e.parentElement) { const v = parseInt(getComputedStyle(e).zIndex); if (!isNaN(v)) { z = v; } }
  mini.style.zIndex = String(z + 1); mini.style.borderRadius = getComputedStyle(src).borderRadius;
}
function icone(c, X, Y, txt, cor, r = 9, quad = true) {
  c.fillStyle = cor; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 2; c.beginPath();
  if (quad) { const s = r * 0.95; c.moveTo(X - s, Y - s); c.lineTo(X + s, Y - s); c.lineTo(X + s, Y + s); c.lineTo(X - s, Y + s); c.closePath(); } else c.arc(X, Y, r, 0, Math.PI * 2);
  c.fill(); c.stroke();
  if (txt) { c.fillStyle = '#111'; c.font = `900 ${Math.round(r * 1.3)}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, X, Y + 0.5); }
}
function listaIcones() {
  const L = [], px = proxima();
  if (montado) for (const P0 of Object.values(PERS)) { if (!P0.pos) continue; const vale = !A && px?.de === P0.k; L.push({ x: P0.pos.x, z: P0.pos.z, txt: P0.letra, cor: vale ? P0.cor : 'rgba(150,150,150,.85)', borda: vale, r: vale ? 9 : 6.5 }); }
  if (A) for (const a of A.alvos || []) L.push({ x: a.x, z: a.z, cor: '#' + a.cor.toString(16).padStart(6, '0'), alvo: true, borda: true });
  return L;
}
function desenharMini() {
  const src = $('minimap');
  if (!mini) { mini = el('msMini', 'canvas'); miniCtx = mini.getContext('2d'); }
  const vis = src && G.started && !G.paused && !G.mapOpen && !G.interior && src.style.display !== 'none' && src.offsetParent !== null && !diarioAberto;
  mini.style.display = vis ? '' : 'none'; if (!vis) return;
  if ((miniRef -= 1) <= 0) { miniRef = 30; posMini(src); }
  const c = miniCtx, Wd = mini.width, H = mini.height; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, Wd, H);
  const P = G.player, p = P.inCar ? P.inCar.pos : P.pos, speed = P.inCar ? Math.abs(P.inCar.speed) : 0;
  const s = 0.75 - Math.min(0.35, speed / 90), fx = Math.sin(G.camYaw + Math.PI), fz = Math.cos(G.camYaw + Math.PI), rx = -fz, rz = fx, cx = Wd / 2, cy = H * 0.62;
  const sc = (x, z) => [cx + ((x - p.x) * rx + (z - p.z) * rz) * s, cy - ((x - p.x) * fx + (z - p.z) * fz) * s];
  for (const I of listaIcones()) {
    let [X, Y] = sc(I.x, I.z); const m = 11, fora = X < m || X > Wd - m || Y < m || Y > H - m;
    if (fora) { if (!I.borda) continue; X = clamp(X, m, Wd - m); Y = clamp(Y, m, H - m); }
    if (I.alvo) { c.strokeStyle = I.cor; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 6 + Math.sin(G.t * 6) * 1.5, 0, Math.PI * 2); c.stroke(); c.fillStyle = I.cor; c.beginPath(); c.arc(X, Y, 3, 0, 7); c.fill(); }
    else icone(c, X, Y, I.txt, I.cor, I.r);
  }
}
// mapa grande: o bigmap.js não expõe centro/zoom, então este módulo acompanha os mesmos eventos (mouse, rodinha, toque)
const BM = { cx: 0, cz: 0, zoom: 0.6, drag: null, aberto: false };
function mapaEventos() {
  const cv = $('bigmapCv'); if (!cv || cv._ms) return; cv._ms = true;
  const toW = (sx, sy) => ({ x: BM.cx + (sx - cv.width / 2) / BM.zoom, z: BM.cz + (sy - cv.height / 2) / BM.zoom });
  cv.addEventListener('mousedown', e => { BM.drag = { x: e.clientX, y: e.clientY, cx: BM.cx, cz: BM.cz }; });
  addEventListener('mousemove', e => { if (!G.mapOpen || !BM.drag) return; BM.cx = BM.drag.cx - (e.clientX - BM.drag.x) / BM.zoom; BM.cz = BM.drag.cz - (e.clientY - BM.drag.y) / BM.zoom; });
  addEventListener('mouseup', () => { BM.drag = null; });
  cv.addEventListener('wheel', e => { const a = toW(e.clientX, e.clientY); BM.zoom = Math.min(4, Math.max(0.25, BM.zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18))); const b = toW(e.clientX, e.clientY); BM.cx += a.x - b.x; BM.cz += a.z - b.z; }, { passive: true });
}
let big = null;
function desenharGrande() {
  if (!G.mapOpen) { if (BM.aberto) { BM.aberto = false; BM.drag = null; } if (big) big.style.display = 'none'; return; }
  const cv = $('bigmapCv'); if (!cv) return;
  if (!BM.aberto) { BM.aberto = true; const P = G.player, p = P.inCar ? P.inCar.pos : G.interior ? G.interior.door : P.pos; BM.cx = p.x; BM.cz = p.z; }
  if (!big) { big = el('msBig', 'canvas', $('bigmap') || document.body); big.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;width:100%;height:100%'; }
  big.style.display = '';
  if (big.width !== cv.width) big.width = cv.width; if (big.height !== cv.height) big.height = cv.height;
  const c = big.getContext('2d'), Wd = big.width, H = big.height; c.clearRect(0, 0, Wd, H);
  const S2 = (x, z) => [Wd / 2 + (x - BM.cx) * BM.zoom, H / 2 + (z - BM.cz) * BM.zoom];
  for (const I of listaIcones()) {
    const [X, Y] = S2(I.x, I.z); if (X < -20 || Y < -20 || X > Wd + 20 || Y > H + 20) continue;
    if (I.alvo) { c.strokeStyle = I.cor; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 10, 0, Math.PI * 2); c.stroke(); }
    else { icone(c, X, Y, I.txt, I.cor, I.borda ? 13 : 10); if (I.borda) { const P0 = Object.values(PERS).find(q => q.letra === I.txt); c.font = "800 13px 'Segoe UI',Arial"; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeText(P0?.nome || '', X, Y + 26); c.fillStyle = '#fff'; c.fillText(P0?.nome || '', X, Y + 26); } }
  }
}

// ================================================================ laços
onFrame(dt => {
  if (!montado) { if (!G.started || !G.world || !G.scene || !G.player) return; montar(); return; }
  for (const m of MKS) m?.tick(dt);
  tickPessoas(dt);
  if (A) tickMissao(dt);
  else if (retry) { if (G.player.dead) retry.ate = 0; else if (!retry.ate) retry.ate = G.t + 30; else if (G.t > retry.ate + 0.5 && !diarioAberto) retry.ate = -1; }
  tickFala(dt); tickXP(dt);
  rastrear(dt);
  desenharMini();
});
onFrame(() => { if (G.nearDoor && !G._missoesEmbrulhou) { G._missoesEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => perto() || prev(); } });
// laço de interface: roda também com pausa/mapa (o onFrame para nesses casos)
(function ui() {
  try {
    if (montado) {
      if (G.paused || G.mapOpen || !G.started) { if (mini) mini.style.display = 'none'; }
      desenharGrande();
      if (diarioAberto && (!G.paused || $('pause')?.classList.contains('show') || $('settings')?.classList.contains('show'))) { diarioAberto = false; $('msDiario')?.classList.remove('on'); G._msPausou = false; }
      const bt = $('msBtn'); if (bt) bt.style.visibility = G.started && !G.paused && !G.mapOpen ? 'visible' : 'hidden';
      if (A && (G.paused || G.mapOpen)) { /* a missão congela junto com o jogo */ }
    }
  } catch (e) { console.error('[missoes] ui', e); }
  requestAnimationFrame(ui);
})();
addEventListener('keydown', e => {
  if (e.code === 'F2') { e.preventDefault(); if (!montado) return; diarioAberto ? fecharDiario() : abrirDiario(); return; }
  if (e.code === 'Escape' && diarioAberto) { e.preventDefault(); e.stopPropagation(); fecharDiario(); }
}, true);
document.addEventListener('DOMContentLoaded', () => { mapaEventos(); observarDinheiro(); });
if (document.readyState !== 'loading') { mapaEventos(); observarDinheiro(); }
addEventListener('resize', () => { miniRef = 0; });

// ================================================================ console
G.missoes = {
  lista: () => MISSOES.map((m, i) => ({ n: i + 1, id: m.id, nome: m.nome, de: PERS[m.de].nome, feita: feita(m.id), etapas: m.etapas.length })),
  iniciar: (id, cp = 0) => iniciar(id, { cp, replay: feita(id) }),
  etapa(i) { if (!A) return false; entrar(clamp(i, 0, A.def.etapas.length - 1)); return true; },
  abandonar, tentarDeNovo, diario: () => (diarioAberto ? fecharDiario() : abrirDiario()),
  estado: () => A && { id: A.def.id, etapa: A.i, cp: A.cp, dados: Object.keys(A.d), atores: A.atores.length, carros: A.carros.length },
  retry: () => retry && { ...retry },
  xp(n) { ganharXP(n, 'teste'); return nivelDe(S.xp); },
  nivel: () => nivelDe(S.xp), desafios: () => desafiosHoje(), pessoas: () => Object.fromEntries(Object.entries(PERS).map(([k, p]) => [k, p.pos])),
  ir(k) { const p = PERS[k]?.pos; if (p) teleportar(p.x + 2, p.z + 2); },
  marcarFeita(id) { if (MIS[id] && !feita(id)) { S.feitas.push(id); salvar(); } },
  zerar() { limpar(); retry = null; S = PADRAO(); salvar(); atualizarNivel(); },
  _S: () => S, _A: () => A, _mapa: () => desenharGrande(), _mini: () => desenharMini(),
};
