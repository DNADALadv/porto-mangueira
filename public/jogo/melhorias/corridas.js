// [battle] CORRIDAS DE RUA: 4 percursos pela cidade com pórtico de largada quadriculado.
// Como correr: pare qualquer carro/moto debaixo do pórtico (🏁 no alto) e aperte E. Contagem 3-2-1, passe pelos
// anéis amarelos na ordem (o branco menor mostra o próximo). Medalha de ouro/prata/bronze pelo tempo (prêmio em R$),
// o melhor tempo fica salvo (localStorage "pm_corridas") e vira um FANTASMA que corre junto na próxima vez.
// Desistir: pare e aperte E, ou saia do veículo por 5 s.
// Console: G.corridas.lista() • G.corridas.ir('centro') (teleporta o carro atual para a largada) • G.corridas.iniciar('orla')
import { G, THREE, sfx, makeLabel } from '../engine.js';
import { HALF, ROAD, STEP } from '../world.js';
import { feed, announce, addMoney } from '../hud.js';
import { onFrame } from './fx.js';
import { marcador, painel, bip, chao, fmt } from './trabalhos.js';

const roadC = i => -HALF + ROAD / 2 + i * STEP;
const CORRIDAS = [
  { id: 'centro', nome: 'Volta do Centro', voltas: 2, circuito: true, nos: [[8, 8], [12, 8], [12, 12], [8, 12]] },
  { id: 'orla', nome: 'Arrancada da Orla', nos: [[2, 20], [18, 20]] },
  { id: 'zigue', nome: 'Zigue-Zague do Bairro', nos: [[2, 2], [2, 6], [5, 6], [5, 2], [8, 2], [8, 6], [11, 6], [11, 2]] },
  { id: 'gp', nome: 'Grande Prêmio Battle', voltas: 1, circuito: true, nos: [[2, 2], [18, 2], [18, 18], [2, 18]] },
];
const MEDALHAS = [['🥇 OURO', '#ffd60a', 1], ['🥈 PRATA', '#d8d8e0', 1.15], ['🥉 BRONZE', '#d08a4a', 1.32]];
const fmtT = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- percurso: pontos nos cruzamentos + no meio das retas longas
function montarPercurso(C) {
  const P = C.nos.map(([i, j]) => ({ x: roadC(i), z: roadC(j) }));
  const pontos = [], seq = C.circuito ? [...P, P[0]] : P;
  for (let k = 1; k < seq.length; k++) {
    const a = seq[k - 1], b = seq[k], L = dist(a, b), n = Math.max(1, Math.round(L / (STEP * 2)));
    for (let s = 1; s <= n; s++) pontos.push({ x: a.x + (b.x - a.x) * s / n, z: a.z + (b.z - a.z) * s / n, curva: s === n });
  }
  const voltas = C.circuito ? (C.voltas || 1) : 1, cps = [];
  for (let v = 0; v < voltas; v++) for (const p of pontos) cps.push({ ...p, volta: v + 1 });
  // largada 28 m antes do 1º nó, na direção contrária à 1ª reta
  const d0 = { x: seq[1].x - seq[0].x, z: seq[1].z - seq[0].z }, l0 = Math.hypot(d0.x, d0.z); d0.x /= l0; d0.z /= l0;
  const largada = { x: seq[0].x - d0.x * 28, z: seq[0].z - d0.z * 28, dx: d0.x, dz: d0.z };
  if (!C.circuito) cps.unshift({ x: seq[0].x, z: seq[0].z, curva: false, volta: 1 }); // o 1º cruzamento também é um anel
  let L = dist(largada, cps[0]); for (let k = 1; k < cps.length; k++) L += dist(cps[k - 1], cps[k]);
  const curvas = cps.filter(p => p.curva).length;
  const ouro = L / 31 + curvas * 1.1;
  Object.assign(C, { cps, largada, L, ouro, voltas });
}

// ---------------------------------------------------------------- pórtico de largada
let texXadrez = null;
function xadrez() {
  if (texXadrez) return texXadrez;
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x.fillRect(i * 16, j * 16, 16, 16); }
  texXadrez = new THREE.CanvasTexture(c); texXadrez.colorSpace = THREE.SRGBColorSpace; return texXadrez;
}
function portico(C) {
  const g = new THREE.Group(), s = C.largada, yaw = Math.atan2(s.dx, s.dz), y = chao(s.x, s.z);
  const metal = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, metalness: 0.7, roughness: 0.35 });
  const poste = new THREE.CylinderGeometry(0.18, 0.22, 7, 10);
  for (const sd of [-1, 1]) { const m = new THREE.Mesh(poste, metal); m.position.set(sd * 8.7, 3.5, 0); m.castShadow = true; g.add(m); }
  const faixa = new THREE.Mesh(new THREE.PlaneGeometry(17.4, 1.5), new THREE.MeshStandardMaterial({ map: xadrez(), side: THREE.DoubleSide, roughness: 0.7, emissive: 0xffffff, emissiveMap: xadrez(), emissiveIntensity: 0.15 }));
  faixa.position.y = 6.5; g.add(faixa);
  const lbl = makeLabel(`🏁 ${C.nome.toUpperCase()}`, '#ffd60a', 'rgba(0,0,0,.7)', 2.2); lbl.position.y = 9.5; g.add(lbl);
  // faixa de largada pintada no chão
  const chaoF = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: xadrez(), transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  chaoF.position.y = 0.06; g.add(chaoF);
  g.position.set(s.x, y, s.z); g.rotation.y = yaw; G.scene.add(g); C.portico = g;
}

// ---------------------------------------------------------------- fantasma do recorde
const SALVO = (() => { try { return JSON.parse(localStorage.getItem('pm_corridas') || '{}'); } catch { return {}; } })();
function salvar() { try { localStorage.setItem('pm_corridas', JSON.stringify(SALVO)); } catch {} }
let fantasma = null;
function criarFantasma() {
  if (fantasma) return fantasma;
  const g = new THREE.Group();
  const corpo = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 4.4), new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.3, depthWrite: false }));
  corpo.position.y = 0.9; g.add(corpo);
  const teto = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.2), corpo.material); teto.position.set(0, 1.8, -0.3); g.add(teto);
  const lbl = makeLabel('👻 RECORDE', '#7fe8ff', 'rgba(0,0,0,.5)', 0.9); lbl.position.y = 3.2; g.add(lbl);
  g.visible = false; G.scene.add(g); fantasma = g; return g;
}
const lerGhost = s => s ? s.split(';').map(t => t.split(',').map(Number)) : null;

// ---------------------------------------------------------------- corrida em andamento
let R = null;
const mkAtual = () => (R.mkA ||= marcador(0xffd60a, 9)), mkProx = () => (R.mkB ||= marcador(0xffffff, 5));
function iniciar(id, forcar = false) {
  const C = CORRIDAS.find(c => c.id === id), P = G.player, c = P?.inCar;
  if (!C) return false;
  if (G.missao) { announce('⚠️ JÁ TEM UMA MISSÃO', 'termine a atual primeiro', '#ff9f0a'); return false; }
  if (!c || c.heli || c.boat) { announce('🏁 CORRIDA', 'precisa estar num carro ou moto', '#ff9f0a'); return false; }
  if (!forcar && dist(c.pos, C.largada) > 16) { announce('🏁 CORRIDA', 'vá até o pórtico de largada', '#ff9f0a'); return false; }
  G.missao = 'corrida:' + id;
  const sv = SALVO[id] || {};
  R = { C, car: c, fase: 'contagem', t: 3.4, ultimoBip: 4, cp: 0, tempo: 0, foraT: 0, grav: [], gravT: 0, recorde: sv.best || null, ghost: lerGhost(sv.ghost), p0: c.pos.clone(), yaw0: c.yaw };
  // alinha o carro na largada
  c.pos.set(C.largada.x, c.pos.y, C.largada.z); c.yaw = Math.atan2(C.largada.dx, C.largada.dz); c.speed = 0; R.p0.copy(c.pos); R.yaw0 = c.yaw;
  if (R.ghost) criarFantasma().visible = true;
  announce(`🏁 ${C.nome.toUpperCase()}`, `${C.voltas > 1 ? C.voltas + ' voltas • ' : ''}${(C.L / 1000).toFixed(1)} km • ouro em ${fmtT(C.ouro)}`, '#ffd60a');
  feed(`🏁 O streamer está na largada da corrida <b>${C.nome}</b>!${R.recorde ? ` Recorde: <b>${fmtT(R.recorde)}</b>` : ''}`, 'help');
  return true;
}
function encerrar(motivo) {
  if (!R) return;
  R.mkA?.remover(); R.mkB?.remover(); if (fantasma) fantasma.visible = false;
  painel(null); if (G.waypoint?._corrida) G.waypoint = null;
  if (motivo) announce('🏁 CORRIDA CANCELADA', motivo, '#ff5c5c');
  R = null; G.missao = null;
}
function chegar() {
  const C = R.C, t = R.tempo, sv = (SALVO[C.id] ||= {});
  const idx = MEDALHAS.findIndex(m => t <= C.ouro * m[2]);
  const premio = idx >= 0 ? Math.round(C.L / 1000 * [700, 380, 200][idx] / 10) * 10 : 0;
  const novo = !sv.best || t < sv.best;
  if (novo) { sv.best = +t.toFixed(2); sv.ghost = R.grav.map(p => p.join(',')).join(';'); }
  if (idx >= 0 && (sv.medalha == null || idx < sv.medalha)) sv.medalha = idx;
  salvar();
  const bonus = novo && R.recorde ? 250 : 0;
  if (premio + bonus) addMoney(premio + bonus, 'corrida');
  sfx.cash?.(); bip(1046, 0.25, 'triangle', 0.08);
  const m = MEDALHAS[idx];
  announce(m ? `${m[0]}!` : '🏁 CHEGADA', `${fmtT(t)}${novo ? ' • NOVO RECORDE!' : ` • recorde ${fmtT(sv.best)}`}${premio + bonus ? ' • ' + fmt(premio + bonus) : ''}`, m ? m[1] : '#fff');
  feed(`🏁 <b>${C.nome}</b>: o streamer fez <b>${fmtT(t)}</b>${m ? ` e levou ${m[0]}` : ''}${novo ? ' — <b>NOVO RECORDE!</b>' : ''}`, 'legend');
  encerrar();
}
function atualizar(dt) {
  const C = R.C, c = R.car, P = G.player;
  if (P.dead) return encerrar('o streamer caiu');
  if (c.wreck || !G.cars.includes(c)) return encerrar('veículo destruído');
  if (P.inCar !== c) { if ((R.foraT += dt) > 5) return encerrar('você saiu do veículo'); } else R.foraT = 0;
  if (R.fase === 'contagem') {
    c.speed = 0; c.pos.x = R.p0.x; c.pos.z = R.p0.z; c.yaw = R.yaw0;
    R.t -= dt; const n = Math.ceil(R.t);
    if (n !== R.ultimoBip && n <= 3 && n >= 1) { R.ultimoBip = n; bip(660, 0.18, 'square', 0.08); announce(String(n), C.nome, '#ffd60a'); }
    if (R.t <= 0) { R.fase = 'correndo'; bip(1320, 0.35, 'square', 0.09); announce('VAI!', '', '#30d158'); G.shake = Math.max(G.shake || 0, 0.15); }
    painel(`🏁 ${C.nome} • prepare-se…`, '#ffd60a');
    mostrarMarcadores(); return;
  }
  R.tempo += dt;
  // grava a volta (5x por segundo) para o fantasma
  if ((R.gravT -= dt) <= 0) { R.gravT = 0.2; if (R.grav.length < 4000) R.grav.push([+c.pos.x.toFixed(1), +c.pos.z.toFixed(1), +c.yaw.toFixed(2)]); }
  // fantasma
  if (R.ghost && fantasma) {
    const f = R.tempo / 0.2, i = Math.floor(f), a = R.ghost[Math.min(i, R.ghost.length - 1)], b = R.ghost[Math.min(i + 1, R.ghost.length - 1)], k = f - i;
    if (a && b) { const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; fantasma.position.set(x, chao(x, z), z); fantasma.rotation.y = a[2]; fantasma.visible = i < R.ghost.length; }
  }
  const alvo = C.cps[R.cp];
  if (dist(alvo, c.pos) < 13) {
    R.cp++;
    if (R.cp >= C.cps.length) return chegar();
    bip(alvo.volta !== C.cps[R.cp].volta ? 1175 : 880, 0.1, 'triangle', 0.07);
    if (alvo.volta !== C.cps[R.cp].volta) announce(`VOLTA ${C.cps[R.cp].volta}/${C.voltas}`, fmtT(R.tempo), '#ffd60a');
  }
  mostrarMarcadores();
  const atual = C.cps[R.cp], ult = R.cp === C.cps.length - 1;
  if (!G.waypoint || !G.waypoint._corrida || G.waypoint.x !== atual.x || G.waypoint.z !== atual.z) if (dist(atual, c.pos) > 12) G.waypoint = { x: atual.x, z: atual.z, name: ult ? 'Chegada' : 'Checkpoint', _corrida: true };
  const kmh = Math.round(Math.abs(c.speed) * 3.6);
  painel(`🏁 ${C.nome}${C.voltas > 1 ? ` • volta ${atual.volta}/${C.voltas}` : ''} • ${R.cp + 1}/${C.cps.length} • ⏱ <b>${fmtT(R.tempo)}</b>${R.recorde ? ` • 👻 ${fmtT(R.recorde)}` : ` • 🥇 ${fmtT(C.ouro)}`} • ${kmh} km/h`, '#ffd60a');
}
function mostrarMarcadores() {
  const C = R.C, a = C.cps[R.cp], b = C.cps[R.cp + 1];
  mkAtual().cor(R.cp === C.cps.length - 1 ? 0xffffff : 0xffd60a).em(a.x, a.z);
  if (b) mkProx().em(b.x, b.z); else R.mkB?.some();
  R.mkA.tick(G.dt || 0.016); R.mkB?.tick(G.dt || 0.016);
}

// ---------------------------------------------------------------- montagem e laço
let montado = false;
onFrame(dt => {
  if (!montado) { if (!G.started || !G.world || !G.scene) return; montado = true; for (const C of CORRIDAS) { try { montarPercurso(C); portico(C); } catch (e) { console.warn('[corridas]', C.id, e); } } return; }
  if (R) atualizar(dt);
});
function perto() {
  const P = G.player, c = P?.inCar; if (!c || c.heli || c.boat || G.interior || Math.abs(c.speed) > 4) return null;
  if (R && R.car === c) return R.fase === 'correndo' && Math.abs(c.speed) < 2 ? { help: '🏁 Aperte <kbd>E</kbd> para <b>desistir da corrida</b>', act: () => encerrar('você desistiu') } : null;
  if (G.missao || !montado) return null;
  for (const C of CORRIDAS) if (C.largada && dist(c.pos, C.largada) < 14) {
    const sv = SALVO[C.id];
    return { help: `🏁 Aperte <kbd>E</kbd> para correr a <b>${C.nome}</b> (${(C.L / 1000).toFixed(1)} km)${sv?.best ? `<br><small>recorde ${fmtT(sv.best)}${sv.medalha != null ? ' • ' + MEDALHAS[sv.medalha][0] : ''}</small>` : `<br><small>ouro em ${fmtT(C.ouro)}</small>`}`, act: () => iniciar(C.id) };
  }
  return null;
}
onFrame(() => {
  // corrida antes dos bicos: parado no pórtico de táxi/moto/viatura/ambulância o E começava o bico em vez da corrida
  if (G.nearDoor && !G._corridasEmbrulhou) { G._corridasEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => perto() || prev(); }
});

G.corridas = {
  lista: () => CORRIDAS.map(C => ({ id: C.id, nome: C.nome, km: +(C.L / 1000).toFixed(2), ouro: fmtT(C.ouro), recorde: SALVO[C.id]?.best ?? null, largada: C.largada && { x: Math.round(C.largada.x), z: Math.round(C.largada.z) } })),
  ir(id) { const C = CORRIDAS.find(c => c.id === id), c = G.player?.inCar; if (!C?.largada) return; if (c) { c.pos.set(C.largada.x, c.pos.y, C.largada.z); c.yaw = Math.atan2(C.largada.dx, C.largada.dz); c.speed = 0; } else G.player.pos.set(C.largada.x, G.player.pos.y, C.largada.z); },
  marcar(id) { const C = CORRIDAS.find(c => c.id === id) || CORRIDAS[0]; if (C?.largada) G.waypoint = { x: C.largada.x, z: C.largada.z, name: '🏁 ' + C.nome }; },
  iniciar, encerrar, estado: () => R,
};
