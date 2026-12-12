// [battle] BICOS (trabalhos com o veículo): TÁXI, PARAMÉDICO (ambulância), ENTREGADOR DE PIZZA (moto) e VIGILANTE (viatura).
// Como começar: pare dentro do veículo certo e aperte E ("começar o bico"). Parado durante o bico, E encerra.
// Largar o veículo por mais de 15 s, ele ser destruído ou o jogador morrer também encerra (e mostra o total ganho).
//  - Táxi: pegue o passageiro (anel amarelo), leve ao destino no tempo; gorjeta pela pressa, desconto por batida; corridas em série dão bônus.
//  - Paramédico: feridos pela cidade (até 3 na ambulância), leve ao hospital antes do tempo acabar; cada nível tem 1 ferido a mais.
//  - Pizza: pegue as pizzas na lanchonete e jogue nas casas (passe devagar perto da porta); a cada rodada mais entregas.
//  - Vigilante: bandidos armados marcados no mapa; acabe com todos antes do tempo; cada nível vem mais gente.
// Console: G.bicos.iniciar('taxi'|'ambulancia'|'pizza'|'vigilante') (precisa estar no veículo certo; G.bicos.iniciar('taxi', true) ignora o veículo)
// Também exporta utilidades usadas por corridas.js, posto.js e caixas.js (marcador, painel, bip, chao, fmt).
import { G, THREE, rand, randInt, pick, sfx } from '../engine.js';
import { terrainH, randomSidewalkPoint } from '../world.js';
import { spawnActor } from '../actors.js';
import { feed, announce, addMoney } from '../hud.js';
import { onFrame } from './fx.js';

export const fmt = n => 'R$ ' + Math.floor(n).toLocaleString('pt-BR');
export const chao = (x, z) => Math.max(terrainH(x, z), G.pisoTopo?.(x, z) || 0);
export const leve = () => !!(G.celular || G.toque);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- som curto (um AudioContext só para os bicos/corridas)
let ac = null;
export function bip(freq = 880, dur = 0.08, tipo = 'square', vol = 0.06) {
  if (G.muted) return;
  try {
    ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume();
    const S = G.settings || {}, v = vol * (S.volumeGeral ?? 0.8) * (S.volumeEfeitos ?? 1);
    const o = ac.createOscillator(), g = ac.createGain(); o.type = tipo; o.frequency.value = freq;
    g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur + 0.02);
  } catch {}
}

// ---------------------------------------------------------------- marcador: anel no chão + coluna de luz + seta
let GEO = null;
export function marcador(cor = 0xffd60a, raio = 4) {
  GEO ||= { anel: new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), feixe: new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), seta: new THREE.ConeGeometry(0.7, 1.4, 4).rotateX(Math.PI) };
  const g = new THREE.Group(); g.visible = false;
  const mat = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const matF = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const anel = new THREE.Mesh(GEO.anel, mat), feixe = new THREE.Mesh(GEO.feixe, matF), seta = new THREE.Mesh(GEO.seta, mat);
  anel.position.y = 0.18; anel.renderOrder = feixe.renderOrder = 3; g.add(anel, feixe, seta); G.scene.add(g);
  const M = {
    g, mat, matF,
    raio(r) { anel.scale.setScalar(r); feixe.scale.set(r * 0.92, 32, r * 0.92); seta.position.y = 3 + r * 0.6; return M; },
    em(x, z) { g.position.set(x, chao(x, z), z); g.visible = true; return M; },
    some() { g.visible = false; return M; },
    cor(c) { mat.color.setHex(c); matF.color.setHex(c); return M; },
    tick(dt) { if (!g.visible) return; seta.position.y = 3 + anel.scale.x * 0.6 + Math.sin(G.t * 3) * 0.5; seta.rotation.y += dt * 2; },
    remover() { G.scene.remove(g); mat.dispose(); matF.dispose(); },
  };
  return M.raio(raio);
}

// ---------------------------------------------------------------- painel no alto da tela (um só, compartilhado)
export function painel(html, cor = '#ffd60a') {
  let el = document.getElementById('bicoPainel');
  if (!el) {
    el = document.createElement('div'); el.id = 'bicoPainel';
    el.style.cssText = "position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:27;pointer-events:none;font-family:'Arial Black',Arial;color:#fff;text-align:center;text-shadow:0 2px 4px #000;background:rgba(0,0,0,.58);border:2px solid #ffd60a;border-radius:10px;padding:6px 16px;display:none;font-size:clamp(12px,2.1vw,18px);line-height:1.3;max-width:92vw";
    document.body.appendChild(el);
  }
  if (html == null) { el.style.display = 'none'; el._h = ''; return; }
  el.style.display = ''; el.style.borderColor = cor;
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
}
const tempo = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export { tempo as fmtTempo };

// ---------------------------------------------------------------- tipos de bico
const TIPOS = {
  taxi:       { nome: 'TÁXI', emo: '🚕', cor: 0xffcc00, css: '#ffcc00', ok: c => c.type === 'taxi' },
  ambulancia: { nome: 'PARAMÉDICO', emo: '🚑', cor: 0xff3b30, css: '#ff5c5c', ok: c => c.type === 'ambulancia' },
  pizza:      { nome: 'ENTREGADOR DE PIZZA', emo: '🍕', cor: 0xff8a00, css: '#ff9f0a', ok: c => !!c.T?.bike },
  vigilante:  { nome: 'VIGILANTE', emo: '🚓', cor: 0x3a7bff, css: '#4a8bff', ok: c => !!c.T?.police },
};
const FALAS_TAXI = ['Toca um funk aí, motorista!', 'Tô atrasado pro trampo!', 'Pode ir pelo atalho, chefe.', 'Aceita Pix?', 'Esse trânsito tá um caos, hein?', 'Me deixa na porta, por favor.', 'Corre que a sogra tá esperando!', 'Vi você na live!'];
const FALAS_RAPIDO = ['CALMA, MOTORISTA!', 'Vai devagar, pelo amor!', 'Eu tenho família!', 'Isso aqui é táxi ou foguete?'];
const FALAS_BATIDA = ['AI! Cuidado!', 'Bateu de novo?!', 'Vou dar uma estrela só!', 'Minha coluna!'];

let M = null; // bico em andamento
const MK = []; // marcadores reaproveitados
function mk(i, cor, raio = 4) { if (!MK[i]) MK[i] = marcador(cor, raio); return MK[i].cor(cor).raio(raio); }
function apagarMarcadores() { for (const m of MK) m?.some(); }
// rota no radar; bem perto do alvo não marca (o interiors.js apaga o destino a 6 m e anunciava "VOCÊ CHEGOU" sem parar)
function rota(x, z, nome) {
  const p = carPos() || G.player.pos;
  if (Math.hypot(x - p.x, z - p.z) < 12) { if (G.waypoint?._bico) G.waypoint = null; return; }
  if (G.waypoint?._bico && G.waypoint.x === x && G.waypoint.z === z) return;
  G.waypoint = { x, z, name: nome, _bico: true };
}
function tirarAtor(a) { if (!a) return; try { a.remove(); } catch {} const i = G.actors.indexOf(a); if (i >= 0) G.actors.splice(i, 1); }
const carPos = () => (M?.car || G.player.inCar)?.pos;

// ---------------------------------------------------------------- começar / terminar
function iniciar(tipo, forcar = false) {
  const P = G.player, c = P?.inCar, T = TIPOS[tipo];
  if (!T) return false;
  if (G.missao) { announce('⚠️ JÁ TEM UMA MISSÃO', 'termine a atual primeiro', '#ff9f0a'); return false; }
  if (!c || (!forcar && !T.ok(c))) { announce(`${T.emo} ${T.nome}`, 'precisa estar no veículo certo', '#ff9f0a'); return false; }
  M = { tipo, T, car: c, nivel: 1, ganho: 0, serie: 0, fase: '', t: 0, foraT: 0, hp0: c.hp, falaT: rand(6, 12) };
  G.missao = 'bico:' + tipo;
  sfx.click(); bip(660, 0.1); setTimeout(() => bip(990, 0.15), 120);
  announce(`${T.emo} BICO DE ${T.nome}`, tipo === 'taxi' ? 'pegue o passageiro no anel amarelo' : tipo === 'ambulancia' ? 'leve os feridos ao hospital' : tipo === 'pizza' ? 'pegue as pizzas na lanchonete' : 'acabe com os bandidos marcados', T.css);
  feed(`${T.emo} O streamer começou um bico de <b>${T.nome}</b>!`, 'help');
  INICIO[tipo]();
  return true;
}
function encerrar(motivo = '') {
  if (!M) return;
  const T = M.T;
  for (const a of M.atores || []) if (!a.dead && G.actors.includes(a)) { if (a.setLabel && a.label) { a.model.root.remove(a.label); a.label = null; a.labelText = null; } if (M.tipo !== 'vigilante') tirarAtor(a); }
  if (M.pax && !M.pax.dead) tirarAtor(M.pax);
  if (M.caixa) { G.scene.remove(M.caixa); M.caixa = null; }
  apagarMarcadores(); painel(null);
  if (G.waypoint?._bico) G.waypoint = null;
  announce(`${T.emo} FIM DO BICO`, `${motivo ? motivo + ' • ' : ''}total: ${fmt(M.ganho)}`, T.css);
  if (M.ganho > 0) feed(`${T.emo} Bico de <b>${T.nome}</b> encerrado: o streamer faturou <b>${fmt(M.ganho)}</b>${M.nivel > 1 ? ` (nível ${M.nivel})` : ''}.`, 'legend');
  M = null; G.missao = null;
}
function pagar(v, porque) { v = Math.max(0, Math.round(v)); if (!v) return; M.ganho += v; addMoney(v, porque); sfx.cash?.(); }

// ---------------------------------------------------------------- TÁXI
function taxiProximo() {
  const c = M.car; M.fase = 'buscar'; M.pax = null;
  let q = null;
  for (let k = 0; k < 25 && !q; k++) { const p = randomSidewalkPoint(c.pos, 260); if (p && dist(p, c.pos) > 50 && dist(p, c.pos) < 280) q = p; }
  q ||= randomSidewalkPoint(c.pos, 400);
  if (!q) { M.fase = 'espera'; M.t = 2; return; }
  const a = spawnActor('civil', q.x, q.z); a.stay = true; a.setLabel('🚕 PASSAGEIRO', '#ffcc00'); M.pax = a; M.paxP = q;
  mk(0, 0xffcc00, 3.5).em(q.x, q.z); rota(q.x, q.z, 'Passageiro');
}
function taxiDestino() {
  const c = M.car, doors = (G.world.doors || []).filter(d => { const dd = dist(d, c.pos); return dd > 170 && dd < 650; });
  const d = pick(doors) || randomSidewalkPoint(c.pos, 500) || { x: c.pos.x + 200, z: c.pos.z };
  const L = dist(d, c.pos);
  M.dest = { x: d.x, z: d.z, nome: d.name || 'Endereço', L };
  M.limite = Math.round(L / 10.5 + 22); M.t = M.limite; M.hp0 = c.hp; M.batidas = 0; M.fase = 'levar';
  mk(0, 0xffcc00, 4).em(d.x, d.z); rota(d.x, d.z, M.dest.nome);
  M.fala = pick(FALAS_TAXI); M.falaT = 7;
}
function taxiUpdate(dt) {
  const c = M.car;
  if (M.fase === 'espera') { if ((M.t -= dt) <= 0) taxiProximo(); return painel(`🚕 TÁXI • procurando passageiro… • ${fmt(M.ganho)}`, '#ffcc00'); }
  if (M.fase === 'buscar') {
    const a = M.pax;
    if (!a || a.dead || !G.actors.includes(a)) { feed('🚕 O passageiro desistiu da corrida.', 'help'); tirarAtor(a); return taxiProximo(); }
    a.yaw = Math.atan2(c.pos.x - a.pos.x, c.pos.z - a.pos.z); // fica olhando para o táxi
    if (Math.random() < dt * 0.15) a.say(pick(['TÁXI!', 'Aqui, motorista!', 'Ei, táxi!']), 2.5);
    const d = dist(a.pos, c.pos);
    if (!G.waypoint) rota(a.pos.x, a.pos.z, 'Passageiro');
    if (d < 11 && Math.abs(c.speed) < 3 && G.player.inCar === c) { a.stay = false; a.home = { x: c.pos.x, z: c.pos.z, r: 0.2 }; a.goal = null; M.fase = 'embarcar'; M.t = 0; MK[0].some(); }
    return painel(`🚕 TÁXI • pegue o passageiro (${Math.round(d)} m) • corridas: ${M.serie} • ${fmt(M.ganho)}`, '#ffcc00');
  }
  if (M.fase === 'embarcar') {
    const a = M.pax; M.t += dt; c.speed *= 0.8;
    if (a && !a.dead) { a.home = { x: c.pos.x, z: c.pos.z, r: 0.2 }; }
    if (!a || a.dead || dist(a.pos, c.pos) < 2.8 || M.t > 6) { tirarAtor(a); M.pax = null; sfx.click(); taxiDestino(); }
    return painel('🚕 TÁXI • passageiro entrando…', '#ffcc00');
  }
  if (M.fase === 'levar') {
    M.t -= dt;
    if (c.hp < M.hp0 - 15) { M.batidas++; M.hp0 = c.hp; M.fala = pick(FALAS_BATIDA); M.falaT = 3; bip(220, 0.15, 'sawtooth'); }
    M.falaT -= dt;
    if (Math.abs(c.speed) > 30 && M.falaT < -4) { M.fala = pick(FALAS_RAPIDO); M.falaT = 3; }
    const d = dist(M.dest, c.pos);
    if (!G.waypoint) rota(M.dest.x, M.dest.z, M.dest.nome);
    if (M.t <= 0) {
      announce('🚕 PASSAGEIRO DESISTIU', '"Vou descer aqui mesmo, tá demorando demais!"', '#ff5c5c');
      const s = spawnActor('civil', c.pos.x + c.forward.z * 2, c.pos.z - c.forward.x * 2); s.say?.('Nunca mais pego esse táxi!', 4);
      M.serie = 0; apagarMarcadores(); M.fase = 'espera'; M.t = 2.5; return;
    }
    if (d < 13 && Math.abs(c.speed) < 3 && G.player.inCar === c) {
      M.serie++;
      const base = 30 + M.dest.L * 0.22, gorjeta = Math.max(0, M.t * 3 - M.batidas * 25), serie = 1 + Math.min(10, M.serie - 1) * 0.1;
      const v = (base + gorjeta) * serie; pagar(v, 'táxi');
      announce(`🚕 CORRIDA ${M.serie} CONCLUÍDA`, `${fmt(v)}${gorjeta > 0 ? ' com gorjeta' : ''}${serie > 1 ? ` • série x${serie.toFixed(1)}` : ''}`, '#30d158');
      const s = spawnActor('civil', c.pos.x + c.forward.z * 2.2, c.pos.z - c.forward.x * 2.2); s.say?.(M.batidas ? 'Chegamos… vivos.' : pick(['Valeu, motorista!', 'Cinco estrelas!', 'Top demais!']), 4);
      if (M.serie % 5 === 0) feed(`🚕 O streamer já fez <b>${M.serie} corridas</b> seguidas de táxi!`, 'legend');
      apagarMarcadores(); M.fase = 'espera'; M.t = 2; return;
    }
    painel(`🚕 Para: <b>${M.dest.nome}</b> (${Math.round(d)} m) • ⏱ <b style="color:${M.t < 10 ? '#ff5c5c' : '#fff'}">${tempo(M.t)}</b> • ${fmt(M.ganho)}${M.falaT > 0 && M.fala ? `<br><small>🗣️ "${M.fala}"</small>` : ''}`, '#ffcc00');
  }
}

// ---------------------------------------------------------------- PARAMÉDICO
const HOSP = () => G.world.hospital || G.world.spawn;
function ambNivel() {
  const c = M.car, n = Math.min(6, M.nivel);
  M.atores = []; M.levando = 0; M.entregues = 0; M.total = n; M.fase = 'resgate';
  let soma = 0, last = c.pos;
  for (let i = 0; i < n; i++) {
    let q = null;
    for (let k = 0; k < 20 && !q; k++) { const p = randomSidewalkPoint(c.pos, 380); if (p && dist(p, c.pos) > 60 && M.atores.every(a => dist(a.pos, p) > 40)) q = p; }
    if (!q) continue;
    const a = spawnActor('civil', q.x, q.z); a.stay = true; a.setLabel('🚑 FERIDO', '#ff5c5c'); a.ferido = true; M.atores.push(a);
    soma += dist(last, q); last = q;
  }
  M.total = M.atores.length;
  if (!M.total) { encerrar('sem feridos por perto'); return; }
  soma += dist(last, HOSP());
  M.t = Math.round(35 + soma / 8.5 + M.total * 8); M.hp0 = c.hp;
  announce(`🚑 NÍVEL ${M.nivel}`, `${M.total} ferido${M.total > 1 ? 's' : ''} • ${tempo(M.t)} para levar todos`, '#ff5c5c');
}
function ambUpdate(dt) {
  const c = M.car, H = HOSP();
  M.t -= dt;
  if (c.hp < M.hp0 - 20 && M.levando) { M.hp0 = c.hp; M.t -= 3; announce('🚑 O PACIENTE PIOROU!', '-3 s • dirija com cuidado', '#ff9f0a'); }
  else if (c.hp > M.hp0) M.hp0 = c.hp;
  if (M.t <= 0) return encerrar('o tempo acabou');
  const vivos = M.atores.filter(a => !a.coletado && !a.dead && G.actors.includes(a));
  for (const a of M.atores) if (!a.coletado && (a.dead || !G.actors.includes(a))) { a.coletado = true; M.total--; feed('🚑 Um ferido não resistiu…', 'sab'); }
  // embarcando
  for (const a of vivos) {
    if (a.embarcando) {
      a.home = { x: c.pos.x, z: c.pos.z, r: 0.2 }; a.embT = (a.embT || 0) + dt; c.speed *= 0.85;
      if (dist(a.pos, c.pos) < 3 || a.embT > 6) { a.coletado = true; tirarAtor(a); M.levando++; M.t += 6; sfx.click(); bip(880, 0.1); }
      continue;
    }
    if (Math.random() < dt * 0.1) a.say(pick(['Socorro!', 'Ai, minha perna!', 'Chama a ambulância!', 'Tô passando mal…']), 3);
    if (M.levando < 3 && dist(a.pos, c.pos) < 11 && Math.abs(c.speed) < 3 && G.player.inCar === c) { a.stay = false; a.embarcando = true; a.goal = null; }
  }
  const faltam = M.atores.filter(a => !a.coletado).length;
  // marcadores: feridos (vermelho) e hospital (branco) quando está levando alguém
  let i = 0;
  if (M.levando < 3) for (const a of vivos) if (!a.embarcando && i < 6) mk(i++, 0xff3b30, 2.5).em(a.pos.x, a.pos.z);
  if (M.levando > 0) mk(i++, 0xffffff, 6).em(H.x, H.z);
  for (; i < MK.length; i++) MK[i]?.some();
  // rota: hospital se cheio ou sem mais feridos; senão o ferido mais perto
  if ((M.rotaT = (M.rotaT || 0) - dt) <= 0) {
    M.rotaT = 1;
    if (M.levando >= 3 || (M.levando > 0 && !faltam)) rota(H.x, H.z, 'Hospital');
    else { const alvo = vivos.filter(a => !a.embarcando).sort((a, b) => dist(a.pos, c.pos) - dist(b.pos, c.pos))[0]; if (alvo) rota(alvo.pos.x, alvo.pos.z, 'Ferido'); else if (M.levando) rota(H.x, H.z, 'Hospital'); }
  }
  // entrega no hospital
  if (M.levando > 0 && dist(H, c.pos) < 19 && Math.abs(c.speed) < 3 && G.player.inCar === c) {
    const n = M.levando; M.entregues += n; M.levando = 0;
    const v = n * (120 + M.nivel * 40) + M.t * 2; pagar(v, 'resgate');
    announce(`🚑 ${n} PACIENTE${n > 1 ? 'S' : ''} ENTREGUE${n > 1 ? 'S' : ''}`, fmt(v), '#30d158');
  }
  if (!faltam && !M.levando) {
    if (M.entregues > 0) { const b = 300 * M.nivel; pagar(b, 'nível'); feed(`🚑 Paramédico nível <b>${M.nivel}</b> completo! Bônus de <b>${fmt(b)}</b>.`, 'legend'); }
    M.nivel++; apagarMarcadores(); ambNivel(); return;
  }
  painel(`🚑 PARAMÉDICO nível ${M.nivel} • na ambulância: <b>${M.levando}/3</b> • faltam ${faltam} • ⏱ <b style="color:${M.t < 15 ? '#ff5c5c' : '#fff'}">${tempo(M.t)}</b> • ${fmt(M.ganho)}`, '#ff5c5c');
}

// ---------------------------------------------------------------- PIZZA
function pizzaria() {
  const c = M.car, L = (G.world.doors || []).filter(d => d.type === 'lanchonete');
  return L.sort((a, b) => dist(a, c.pos) - dist(b, c.pos))[0] || null;
}
function pizzaRodada() {
  const c = M.car, loja = M.loja, n = Math.min(8, 2 + M.nivel);
  const casas = (G.world.doors || []).filter(d => d.type === 'casa' && dist(d, loja || c.pos) > 80 && dist(d, loja || c.pos) < 480);
  const lista = [];
  for (let k = 0; k < 200 && lista.length < n && casas.length; k++) { const d = pick(casas); if (lista.every(o => dist(o, d) > 35)) lista.push(d); }
  if (!lista.length) { encerrar('sem endereços por perto'); return; }
  // tempo: caminho guloso (sempre a casa mais perto)
  let soma = 0, p = loja || c.pos; const falta = [...lista];
  while (falta.length) { falta.sort((a, b) => dist(a, p) - dist(b, p)); soma += dist(falta[0], p); p = falta.shift(); }
  M.entregas = lista.map(d => ({ x: d.x, z: d.z, ok: false })); M.fase = 'entregar'; M.t = Math.round(25 + soma / 9 + n * 4);
  apagarMarcadores();
  announce(`🍕 RODADA ${M.nivel}`, `${lista.length} pizzas • ${tempo(M.t)} • passe devagar perto da porta`, '#ff9f0a');
}
function arremessar(alvo) { // caixa de pizza voando até a porta
  if (!M.caixa) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#f3e3c3'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#c0392b'; x.font = '900 30px Arial'; x.textAlign = 'center'; x.fillText('🍕', 32, 44);
    M.caixa = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.42), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), roughness: 0.8 })); M.caixa.castShadow = true; G.scene.add(M.caixa);
  }
  const c = M.car; M.voo = { a: c.pos.clone().setY(c.pos.y + 1.3), b: new THREE.Vector3(alvo.x, chao(alvo.x, alvo.z) + 0.1, alvo.z), t: 0 };
  M.caixa.visible = true; bip(520, 0.08, 'triangle');
}
function pizzaUpdate(dt) {
  const c = M.car;
  if (M.voo && M.caixa) { const V = M.voo; V.t += dt / 0.6; const k = Math.min(1, V.t); M.caixa.position.lerpVectors(V.a, V.b, k); M.caixa.position.y += Math.sin(k * Math.PI) * 2.2; M.caixa.rotation.y += dt * 12; if (k >= 1) { M.voo = null; setTimeout(() => { if (M?.caixa) M.caixa.visible = false; }, 1500); } }
  if (M.fase === 'loja') {
    const L = M.loja, d = dist(L, c.pos);
    if (d < 12 && Math.abs(c.speed) < 4 && G.player.inCar === c) { sfx.pickup?.(); announce('🍕 PIZZAS NA BAG!', 'agora entregue nas casas marcadas', '#ff9f0a'); pizzaRodada(); return; }
    mk(0, 0xff8a00, 4).em(L.x, L.z); if (!G.waypoint) rota(L.x, L.z, L.name || 'Lanchonete');
    return painel(`🍕 Vá até a <b>${L.name || 'lanchonete'}</b> pegar as pizzas (${Math.round(d)} m) • ${fmt(M.ganho)}`, '#ff9f0a');
  }
  if (M.fase !== 'entregar') return;
  M.t -= dt;
  if (M.t <= 0) { const n = M.entregas.filter(e => !e.ok).length; announce('🍕 PIZZA FRIA!', `${n} entrega${n > 1 ? 's' : ''} perdida${n > 1 ? 's' : ''}`, '#ff5c5c'); return encerrar('o tempo acabou'); }
  const falta = M.entregas.filter(e => !e.ok);
  for (const e of falta) if (dist(e, c.pos) < 11 && Math.abs(c.speed) < 9 && G.player.inCar === c) {
    e.ok = true; arremessar(e); const v = 55 + M.nivel * 10 + Math.max(0, M.t) * 1.2; pagar(v, 'pizza');
    announce('🍕 ENTREGUE!', `${fmt(v)} • faltam ${falta.length - 1}`, '#30d158');
  }
  const resta = M.entregas.filter(e => !e.ok);
  resta.forEach((e, i) => { if (i < 8) mk(i, 0xff8a00, 3).em(e.x, e.z); }); for (let i = resta.length; i < MK.length; i++) MK[i]?.some();
  if ((M.rotaT = (M.rotaT || 0) - dt) <= 0) { M.rotaT = 1; const alvo = resta.sort((a, b) => dist(a, c.pos) - dist(b, c.pos))[0]; if (alvo) rota(alvo.x, alvo.z, 'Entrega'); }
  if (!resta.length) {
    const b = 150 * M.nivel; pagar(b, 'rodada'); feed(`🍕 Rodada <b>${M.nivel}</b> de pizzas entregue! Bônus ${fmt(b)}.`, 'legend');
    M.nivel++; apagarMarcadores();
    if (M.loja) { M.fase = 'loja'; G.waypoint = null; } else pizzaRodada();
    return;
  }
  painel(`🍕 PIZZA rodada ${M.nivel} • faltam <b>${resta.length}</b> • ⏱ <b style="color:${M.t < 15 ? '#ff5c5c' : '#fff'}">${tempo(M.t)}</b> • ${fmt(M.ganho)}`, '#ff9f0a');
}

// ---------------------------------------------------------------- VIGILANTE
const CRIMES = ['Assalto a mão armada', 'Roubo de carga', 'Sequestro relâmpago', 'Gangue aterrorizando o bairro', 'Fuga da cadeia', 'Ladrões de celular'];
function vigNivel() {
  const c = M.car, n = Math.min(6, 1 + M.nivel);
  let q = null;
  for (let k = 0; k < 25 && !q; k++) { const p = randomSidewalkPoint(c.pos, 420); if (p && dist(p, c.pos) > 140 && !G.noCampoDeVisao?.(p.x, p.z)) q = p; }
  q ||= randomSidewalkPoint(c.pos, 420);
  if (!q) return encerrar('nenhum crime por perto');
  M.atores = []; M.crime = pick(CRIMES); M.local = q; M.fase = 'cacar';
  for (let i = 0; i < n; i++) {
    const a = spawnActor('gangue', q.x + rand(-5, 5), q.z + rand(-5, 5), { weapon: M.nivel >= 4 && Math.random() < 0.4 ? 'smg' : 'pistola' });
    a.setLabel('🚨 BANDIDO', '#ff3b30'); M.atores.push(a);
  }
  M.t = Math.round(90 + dist(q, c.pos) / 9 + n * 6);
  rota(q.x, q.z, M.crime); sfx.siren?.();
  announce(`🚓 NÍVEL ${M.nivel}: ${M.crime.toUpperCase()}`, `${n} suspeitos armados • ${tempo(M.t)}`, '#4a8bff');
  feed(`🚓 Rádio da polícia: <b>${M.crime}</b>! O streamer-vigilante está a caminho.`, 'sab');
}
function vigUpdate(dt) {
  const c = M.car; M.t -= dt;
  if (M.t <= 0) return encerrar('os bandidos fugiram');
  const vivos = M.atores.filter(a => !a.dead && G.actors.includes(a));
  if (!vivos.length) {
    const v = 250 * M.nivel + M.t * 3; pagar(v, 'vigilante');
    announce(`🚓 SUSPEITOS NEUTRALIZADOS`, `${fmt(v)} • próximo chamado…`, '#30d158');
    M.nivel++; M.fase = 'espera'; M.espera = 4; apagarMarcadores(); M.atores = []; if (G.waypoint?._bico) G.waypoint = null; return;
  }
  let cx = 0, cz = 0; for (const a of vivos) { cx += a.pos.x; cz += a.pos.z; } cx /= vivos.length; cz /= vivos.length;
  mk(0, 0x3a7bff, 7).em(cx, cz);
  if ((M.rotaT = (M.rotaT || 0) - dt) <= 0) { M.rotaT = 1.5; rota(cx, cz, M.crime); }
  painel(`🚓 VIGILANTE nível ${M.nivel} • ${M.crime} • bandidos: <b>${vivos.length}</b> • ⏱ <b style="color:${M.t < 20 ? '#ff5c5c' : '#fff'}">${tempo(M.t)}</b> • ${fmt(M.ganho)}`, '#4a8bff');
}

const INICIO = {
  taxi: () => taxiProximo(),
  ambulancia: () => ambNivel(),
  pizza: () => { M.loja = pizzaria(); if (M.loja) M.fase = 'loja'; else pizzaRodada(); },
  vigilante: () => vigNivel(),
};
const UPD = { taxi: taxiUpdate, ambulancia: ambUpdate, pizza: pizzaUpdate, vigilante: dt => { if (M.fase === 'espera') { if ((M.espera -= dt) <= 0) vigNivel(); painel(`🚓 VIGILANTE • aguardando chamado… • ${fmt(M.ganho)}`, '#4a8bff'); return; } vigUpdate(dt); } };

// ---------------------------------------------------------------- laço
onFrame(dt => {
  for (const m of MK) m?.tick(dt);
  if (!M) return;
  const P = G.player;
  if (P.dead) return encerrar('o streamer caiu');
  if (M.car.wreck || !G.cars.includes(M.car)) return encerrar('veículo destruído');
  if (P.inCar !== M.car) {
    M.foraT += dt;
    if (M.foraT > 15) return encerrar('você largou o veículo');
    painel(`${M.T.emo} Volte para o veículo! <b>${Math.ceil(15 - M.foraT)} s</b>`, '#ff5c5c');
    if (M.tipo !== 'vigilante') return; // no vigilante dá para descer e trocar tiro
  } else M.foraT = 0;
  UPD[M.tipo](dt);
  if (M && P.inCar !== M.car && M.tipo === 'vigilante' && M.fase !== 'espera') painel(`🚓 Bandidos: <b>${M.atores.filter(a => !a.dead).length}</b> • volte para a viatura em <b>${Math.ceil(15 - M.foraT)} s</b>`, '#4a8bff');
});

// ---------------------------------------------------------------- tecla E (aviso na tela)
function perto() {
  const P = G.player, c = P?.inCar; if (!c || G.interior || c.wreck) return null;
  if (Math.abs(c.speed) > 2) return null;
  if (M && M.car === c) return { help: `${M.T.emo} Aperte <kbd>E</kbd> para <b>encerrar o bico</b> de ${M.T.nome} (${fmt(M.ganho)})`, act: () => encerrar() };
  if (G.missao) return null;
  for (const [k, T] of Object.entries(TIPOS)) if (T.ok(c)) return { help: `${T.emo} Aperte <kbd>E</kbd> para começar o bico de <b>${T.nome}</b> • <kbd>F</kbd> sai`, act: () => iniciar(k) };
  return null;
}
onFrame(() => {
  if (G.nearDoor && !G._bicosEmbrulhou) { G._bicosEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => prev() || perto(); }
});

G.bicos = { iniciar, encerrar, estado: () => M, tipos: Object.keys(TIPOS) };
