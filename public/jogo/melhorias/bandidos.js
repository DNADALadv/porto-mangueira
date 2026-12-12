// [battle] BANDIDOS DO MORRO (portado do jogo da Unity: Characters/Bandit.cs + BanditSpawner.cs).
// Com o jogador perto da favela, aparecem bandidos armados nos postos de guarda (boca da rua principal, entradas das
// vielas, pracinha). Em paz eles ficam de olho, cumprimentam ("Fala, chefe!") e não atacam.
// O bando todo entra em GUERRA se o jogador: atirar perto deles, acertar/atropelar um deles, explodir algo perto ou
// ficar apontando a arma para um deles (primeiro avisam: "Abaixa essa arma!"). Na guerra aparece o 👑 DONO DO MORRO
// na pracinha (mais vida, fuzil); derrubar ele solta R$ 2-4 mil e acalma o morro por 5 min.
// Sem confusão por 75 s, voltam aos postos. Mortos voltam depois de 90 s (longe da vista).
// Console: G.bandidos.guerra() • G.bandidos.paz() • G.bandidos.estado()
import { G, THREE, rand, randInt, pick, sfx } from '../engine.js';
import { HALF, collideCircle } from '../world.js';
import { spawnActor } from '../actors.js';
import { WEAPONS } from '../weapons.js';
import { feed, announce } from '../hud.js';
import { onFrame, bus } from './fx.js';

const FX0 = -HALF; // borda oeste da cidade (a favela sobe o morro para x < -HALF)
// postos de guarda: [x, z, quantos] — becos/vielas/rua principal/praça da favela (ver melhorias/favela.js)
const POSTOS = [
  [FX0 - 13, 158.5, 2], [FX0 - 13, 171.5, 1],        // boca da rua principal
  [FX0 - 48, 158.8, 1], [FX0 - 80, 171.2, 2], [FX0 - 128, 158.8, 1], // ao longo da rua
  [FX0 - 28.2, 81.5, 1], [FX0 - 28.2, 128.5, 2], [FX0 - 28.2, 211.5, 1], [FX0 - 28.2, 256.5, 2], // entradas das vielas
  [FX0 - 92, 126, 1], [FX0 - 132, 214, 1], [FX0 - 72, 84, 1],             // vielas morro acima
  [FX0 - 90, 176, 1], [FX0 - 106, 191, 1],                                 // pracinha
];
const PRACA = { x: FX0 - 98, z: 183 };
const CENTRO = { x: FX0 - 90, z: 166 };
const GUERRA_S = 75, VOLTA_S = 90, CALMO_S = 300;
const OI = ['Fala, chefe!', 'Aqui é tranquilo, sem caô.', 'Tá perdido, parceiro?', 'Suave na nave?', 'Olha a live aí, rapaziada!', 'Respeita o morro que o morro te respeita.', 'Bom dia, patrão!'];
const AVISO = ['Abaixa essa arma aí, parceiro!', 'Ô, tá apontando pra quem?!', 'Vai arrumar problema?', 'Abaixa ou vai dar ruim!'];
const GRITO = ['É GUERRA!', 'PEGA ELE!', 'TÁ MALUCO?!', 'Ninguém mexe com o morro!', 'Fecha a rua, rapaziada!'];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

let guerraAte = 0, calmoAte = 0, chefe = null, avisoT = 0, mirandoT = 0, avisado = null, emGuerra = false;
const postos = POSTOS.map(([x, z, n]) => ({ x, z, n, atores: [], voltaEm: 0 }));
const maxBandidos = () => (G.celular || G.leve ? 8 : 18);
let extras = []; // chefe e os dois capangas da pracinha
const vivos = () => { const L = []; for (const p of postos) for (const a of p.atores) if (!a.dead && G.actors.includes(a)) L.push(a); extras = extras.filter(a => G.actors.includes(a)); for (const a of extras) if (!a.dead) L.push(a); return L; };

// ---------------------------------------------------------------- criar um bandido
function livre(x, z) {
  for (const [dx, dz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [2, 2], [-2, -2]]) { const q = { x: x + dx, z: z + dz }; if (!collideCircle({ ...q }, 0.5, 0, true)) return q; }
  return { x, z };
}
function criar(x, z, posto, opts = {}) {
  const q = livre(x + rand(-1, 1), z + rand(-1, 1));
  const a = spawnActor('gangue', q.x, q.z, { weapon: opts.weapon || pick(['pistola', 'pistola', 'smg', 'metralhadora']), hpMul: opts.hpMul || 1 });
  a.bandido = true; a.posto = posto; a.yaw = rand(0, 6.28); a.oiT = 0;
  Object.defineProperty(a, 'hostile', { configurable: true, get: () => guerraAte > G.t && !a.dead });
  const dano0 = a.damage;
  a.damage = function (n, src) { if (src === G.player || src?.byPlayer || src?.driver === 'player') provocar(a, 'golpe'); return dano0.call(this, n, src); };
  return a;
}

// ---------------------------------------------------------------- guerra e paz
function provocar(quem, motivo) {
  if (calmoAte > G.t) return;
  const novo = guerraAte <= G.t;
  guerraAte = G.t + GUERRA_S;
  if (!novo) return;
  emGuerra = true;
  const L = vivos();
  for (const a of L) if (Math.random() < 0.5) a.say?.(pick(GRITO), 3);
  if (quem && !quem.dead) quem.say?.(pick(GRITO), 3);
  announce('🔥 GUERRA NO MORRO!', 'o bando inteiro está atrás de você', '#ff3b30');
  feed(`🔥 O streamer ${motivo === 'mira' ? 'apontou a arma para' : motivo === 'tiro' ? 'abriu fogo perto de' : 'mexeu com'} os <b>bandidos do morro</b>! É guerra!`, 'sab');
  sfx.alarm?.();
  // o dono do morro aparece na pracinha
  if (!chefe || chefe.dead || !G.actors.includes(chefe)) {
    chefe = criar(PRACA.x, PRACA.z, null, { weapon: 'metralhadora', hpMul: 4 });
    chefe.chefe = true; chefe.setLabel('👑 DONO DO MORRO', '#ffd60a');
    chefe.say('Quem mandou subir aqui?!', 4); extras.push(chefe);
    for (let i = 0; i < 2; i++) extras.push(criar(PRACA.x + rand(-3, 3), PRACA.z + rand(-3, 3), null));
  }
}
function paz(motivo) {
  guerraAte = 0; emGuerra = false; mirandoT = 0; avisado = null;
  if (chefe && !chefe.dead && G.actors.includes(chefe)) { chefe.say('Dessa vez passa…', 3); }
  if (motivo) announce('😮‍💨 O MORRO SE ACALMOU', motivo, '#30d158');
}
// o chefe caiu: dinheiro e o morro fica calmo um tempo
function chefeCaiu(a) {
  if (a._pago) return; a._pago = true;
  if ((a.deadT || 0) >= 100) return; // derrubado pela "limpeza" do renascer (main.js: deadT = 100), não pelo jogador: sem prêmio (morrer na guerra dava R$ 2-4 mil)
  const total = randInt(20, 40) * 100;
  for (let i = 0; i < 6; i++) G.dropCash?.(a.pos.x + rand(-1.5, 1.5), a.pos.z + rand(-1.5, 1.5), Math.round(total / 6));
  G.dropPickup?.(a.pos.x + 1.5, a.pos.z, 'arma', 'do chefe');
  calmoAte = G.t + CALMO_S; paz(null);
  for (const p of postos) p.voltaEm = G.t + CALMO_S;
  announce('👑 O DONO DO MORRO CAIU!', `uns R$ ${total.toLocaleString('pt-BR')} no chão — o morro fica quieto por 5 min`, '#ffd60a');
  feed('👑 O streamer derrubou o <b>DONO DO MORRO</b>! A favela ficou em silêncio…', 'legend');
}

// ---------------------------------------------------------------- tiro/explosão perto do bando
bus.on('bulletImpact', e => {
  if (!e || e.shooter !== G.player || guerraAte > G.t + GUERRA_S - 2) return;
  const L = vivos(); if (!L.length) return;
  for (const a of L) if (dist(a.pos, e.origin) < 45 || (e.end && dist(a.pos, e.end) < 14)) { if (guerraAte > G.t) guerraAte = G.t + GUERRA_S; else provocar(a, 'tiro'); return; }
});
bus.on('blast', b => {
  if (!b?.pos) return;
  for (const a of vivos()) if (dist(a.pos, b.pos) < 40) { provocar(a, 'tiro'); return; }
});

// ---------------------------------------------------------------- laço
onFrame(dt => {
  if (!G.started || !G.world || G.interior) return;
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos;
  const perto = dist(pp, CENTRO) < 260;
  if (!perto && !vivos().length) return;
  // guerra acabou por tempo
  if (emGuerra && guerraAte <= G.t) paz('os bandidos voltaram para os postos');
  // nasce quem falta (fora da guerra; longe da vista ou longe o bastante)
  for (const p of postos) for (const a of p.atores) if (a.dead && !a._contado) { a._contado = true; p.voltaEm = Math.max(p.voltaEm, G.t + VOLTA_S); }
  if (perto && !emGuerra && (G._bandT = (G._bandT || 0) - dt) <= 0) {
    G._bandT = 0.5; let total = vivos().length;
    for (const p of postos) {
      p.atores = p.atores.filter(a => !a.dead && G.actors.includes(a)); // mortos e os que sumiram de longe saem da lista
      if (p.atores.length >= p.n || G.t < p.voltaEm || total >= maxBandidos()) continue;
      const d = dist(pp, p); if (d > 175 || d < 28) continue;
      if (d < 90 && G.noCampoDeVisao?.(p.x, p.z)) continue;
      p.atores.push(criar(p.x, p.z, p)); total++; break; // 1 por vez (sem engasgo)
    }
  }
  // comportamento em paz: olham o jogador, cumprimentam, voltam para o posto
  const L = vivos(); let alvoMira = null;
  const mira = !P.inCar && (G.mouse.right) && !WEAPONS[P.weapon]?.melee && P.aimDir ? P.aimDir() : null;
  if (chefe?.dead) chefeCaiu(chefe);
  for (const a of L) {
    if (a.hostile) continue;
    const casa = a.posto || PRACA, dc = dist(a.pos, casa), dp = dist(a.pos, pp);
    if (dc > 1.8) { a.yaw = Math.atan2(casa.x - a.pos.x, casa.z - a.pos.z); a.vs = Math.max(a.vs || 0, 1.6); }
    else if (dp < 25) { const want = Math.atan2(pp.x - a.pos.x, pp.z - a.pos.z); let d = want - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += d * Math.min(1, dt * 3); }
    else if (Math.random() < dt * 0.2) a.yaw += rand(-1, 1);
    if (!P.inCar && dp < 7 && (a.oiT -= dt) <= 0 && !mira) { a.oiT = rand(25, 45); a.say?.(pick(OI), 3.5); }
    if (mira && dp < 30) { const to = new THREE.Vector3(a.pos.x - P.pos.x, 0, a.pos.z - P.pos.z).normalize(); if (to.dot(new THREE.Vector3(mira.x, 0, mira.z).normalize()) > 0.95) alvoMira = a; }
  }
  // apontou a arma: avisa, e depois de ~2,5 s começa a guerra
  if (alvoMira && !emGuerra && calmoAte <= G.t) {
    mirandoT += dt;
    if (avisado !== alvoMira || (avisoT -= dt) <= 0) { avisado = alvoMira; avisoT = 3; alvoMira.say?.(pick(AVISO), 3); if (mirandoT < 0.5) announce('⚠️ ABAIXA A ARMA!', 'os bandidos do morro não gostam de mira', '#ff9f0a'); }
    if (mirandoT > 2.5) provocar(alvoMira, 'mira');
  } else mirandoT = Math.max(0, mirandoT - dt * 2);
});

G.bandidos = {
  guerra: () => provocar(vivos()[0] || null, 'golpe'),
  paz: () => paz('(console)'),
  estado: () => ({ vivos: vivos().length, guerra: emGuerra, segundos: Math.max(0, Math.round(guerraAte - G.t)), calmo: Math.max(0, Math.round(calmoAte - G.t)), chefe: !!chefe && !chefe.dead }),
  marcar: () => { G.waypoint = { x: CENTRO.x, z: CENTRO.z, name: 'Morro' }; },
};
