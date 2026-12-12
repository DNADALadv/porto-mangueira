// [battle] POSTO DE GASOLINA (do jogo da Unity: "Old Gas Station" de CGMeller, Sketchfab, CC BY 4.0 — créditos em
// assets/unity/posto/CREDITOS.txt). Um estacionamento da cidade vira o posto (sem vagas de carro).
//  - Bombas EXPLODEM: tiro (umas 4-6 balas), granada/explosão perto ou batida forte de carro. Uma bomba leva a outra,
//    fogo por 30 s, 1 estrela. As bombas voltam 4 min depois (com o jogador longe).
//  - Gasolina ADITIVADA: pare o carro ao lado de uma bomba e aperte E (R$ 80): turbo de 90 s (velocidade máxima +50%).
//  - Frentista: aperte E perto dele (com arma na mão) ou mire nele para RENDER: ele entrega o dinheiro do caixa (2 estrelas).
// Console: G.posto.marcar() (rota no radar) • G.posto.ir() (teleporta) • G.posto.explodir() (testa a explosão)
import { G, THREE, rand, randInt, pick, sfx, makeLabel, loadGLTF, mergeGeometries } from '../engine.js';
import { addCollider, removeCollider } from '../world.js';
import { spawnActor } from '../actors.js';
import { explode, WEAPONS } from '../weapons.js';
import { feed, announce, addMoney } from '../hud.js';
import { onFrame, bus, FX, rnd } from './fx.js';
import { aoIniciar } from './lojas.js';
import { painel, bip, chao, fmt } from './trabalhos.js';

const URL_MODELO = '/jogo/assets/unity/posto/posto.glb';
const ESC = 0.0115;            // o modelo vem em centímetros (17 m de laje) → um pouco maior que o real
const FORA = /^(GROUND|ROAD|POST_|CABLE)/i; // chão gigante, rua e postes/fios longe do posto
const PRECO = 80, TURBO = 90, VOLTA = 240, ROUBO_RECARGA = 300;
let lugar = null, raiz = null, bombas = [], frentista = null, avisou = false;

// ---------------------------------------------------------------- onde fica: um estacionamento perto (mas não colado) do começo
aoIniciar(() => {
  const W = G.world, ini = W.spawn || { x: 0, z: 0 };
  const cand = (W.blocks || []).filter(b => b.type === 'parking').map(b => ({ b, d: Math.hypot((b.x0 + b.x1) / 2 - ini.x, (b.z0 + b.z1) / 2 - ini.z) })).filter(o => o.d > 140).sort((a, b) => a.d - b.d);
  const b = cand[0]?.b; if (!b) { console.warn('[posto] nenhum estacionamento livre'); return; }
  lugar = { b, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  // tira as vagas (e os carros já estacionados) desse quarteirão
  const dentro = p => p.x > b.x0 - 1 && p.x < b.x1 + 1 && p.z > b.z0 - 1 && p.z < b.z1 + 1;
  for (let i = W.parking.length - 1; i >= 0; i--) if (dentro(W.parking[i])) W.parking.splice(i, 1);
  for (const c of [...G.cars]) if (c.parkSpot && dentro(c.pos) && c !== G.player.inCar) { c.remove(); G.cars.splice(G.cars.indexOf(c), 1); }
  const lbl = makeLabel('⛽ POSTO', '#ffd60a', 'rgba(150,20,10,.85)', 3); lbl.position.set(lugar.x, 13, lugar.z); G.scene.add(lbl);
}, 2);

// ---------------------------------------------------------------- monta o modelo (carrega em segundo plano)
function juntar(lista) {
  const geos = [];
  for (const o of lista) {
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    geos.push(g);
  }
  try { return geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch { return null; }
}
const nomeDe = o => { for (let p = o; p; p = p.parent) if (p.name && /_LOW_POLY|_mat_0|_post_0|_ground_0|_road_0/i.test(p.name)) return p.name; return o.name || ''; };
function montar(gltf) {
  const sc = gltf.scene; sc.updateMatrixWorld(true);
  const meshes = []; sc.traverse(o => { if (o.isMesh && o.geometry?.attributes.position?.count && !Array.isArray(o.material)) meshes.push(o); });
  const keep = meshes.filter(o => !FORA.test(nomeDe(o)));
  // centro = laje (FLOOR); vira metros e põe no chão do quarteirão
  const laje = keep.find(o => /^FLOOR/i.test(nomeDe(o)));
  const box = new THREE.Box3(); (laje ? [laje] : keep).forEach(o => box.union(new THREE.Box3().setFromObject(o)));
  const c = box.getCenter(new THREE.Vector3()), topoLaje = box.max.y;
  const y0 = chao(lugar.x, lugar.z) - 0.04;
  const norm = new THREE.Matrix4().makeTranslation(lugar.x, y0, lugar.z).multiply(new THREE.Matrix4().makeScale(ESC, ESC, ESC)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -topoLaje, -c.z));
  for (const o of keep) o.matrixWorld.premultiply(norm);
  raiz = new THREE.Group(); raiz.name = 'posto';
  // agrupa por material; as duas bombas ficam separadas (somem quando explodem)
  const grupos = new Map(), bombaPecas = [[], []];
  for (const o of keep) {
    const n = nomeDe(o);
    if (/^GAS_/i.test(n)) { bombaPecas[/_2_/.test(n) ? 1 : 0].push(o); continue; }
    if (!grupos.has(o.material)) grupos.set(o.material, []); grupos.get(o.material).push(o);
  }
  for (const [mat, L] of grupos) { const g = juntar(L); if (!g) continue; const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; raiz.add(m); }
  // colisões: loja de conveniência e os blocos de trás (gerador, cerca, lixeiras, máquinas)
  const caixaDe = re => { const b = new THREE.Box3(); for (const o of keep) if (re.test(nomeDe(o))) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } return b.isEmpty() ? null : b; };
  for (const re of [/^STATION/i, /^GENERATOR(?!_2)/i, /^GENERATOR_2/i, /^FENCE/i, /^TRASH_1/i, /^TRASH_2/i, /^AUTOMAT/i]) {
    const b = caixaDe(re); if (b) addCollider({ x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z, h: b.max.y });
  }
  bombaPecas.forEach((L, i) => {
    if (!L.length) return; const g = juntar(L); if (!g) return;
    const m = new THREE.Mesh(g, L[0].material); m.castShadow = true; raiz.add(m);
    g.computeBoundingBox(); const b = g.boundingBox, p = b.getCenter(new THREE.Vector3());
    const col = { x0: b.min.x - 0.15, z0: b.min.z - 0.15, x1: b.max.x + 0.15, z1: b.max.z + 0.15, h: b.max.y };
    addCollider(col);
    bombas.push({ i, m, p, col, hp: 100, quebrada: false, t: 0, fogo: 0 });
  });
  // luz do teto da cobertura (placa clara, sem luz de verdade: luz nova recompila todos os materiais)
  const teto = caixaDe(/^ROOF_LOW/i);
  if (teto) { const pl = new THREE.Mesh(new THREE.PlaneGeometry((teto.max.x - teto.min.x) * 0.7, (teto.max.z - teto.min.z) * 0.6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); pl.position.set((teto.min.x + teto.max.x) / 2, teto.min.y - 0.02, (teto.min.z + teto.max.z) / 2); raiz.add(pl); }
  G.scene.add(raiz);
  G.recoletarEstaticos?.(); G.recoletarPropsSombra?.();
  console.log('[posto] montado em', Math.round(lugar.x), Math.round(lugar.z), '•', raiz.children.length, 'desenhos •', bombas.length, 'bombas');
}

// ---------------------------------------------------------------- explosão das bombas
function explodir(B, causa = G.player) {
  if (B.quebrada) return;
  B.quebrada = true; B.t = 0; B.fogo = 30; B.m.visible = false;
  removeCollider(B.col);
  const pos = B.p.clone().setY(B.p.y + 0.3);
  explode(pos, 10, 170, causa);
  FX.explosion(pos, 1.8); G.shake = Math.max(G.shake || 0, 1);
  // a outra bomba vai junto meio segundo depois
  for (const o of bombas) if (o !== B && !o.quebrada && o.p.distanceTo(B.p) < 14) setTimeout(() => explodir(o, causa), 550);
  if (causa === G.player && !G._postoEstrela) { G._postoEstrela = true; G.addWanted?.(1); setTimeout(() => { G._postoEstrela = false; }, 3000); }
  if (B.i === 0 || bombas.every(o => o.quebrada)) { announce('💥 O POSTO EXPLODIU!', 'fogo nas bombas de gasolina', '#ff7a00'); feed('💥 <b>BOOM!</b> O streamer explodiu as bombas do <b>posto de gasolina</b>!', 'sab'); }
}
function bater(B, dano, causa) { if (B.quebrada) return; B.hp -= dano; if (B.hp <= 0) explodir(B, causa); }
// tiro: a bala passou rente à bomba (ou bateu na caixa de colisão dela)
bus.on('bulletImpact', e => {
  if (!bombas.length || !e?.origin || !e.end) return;
  for (const B of bombas) {
    if (B.quebrada) continue;
    if (e.block === B.col) { bater(B, WEAPONS[e.weaponId]?.dmg || 20, e.shooter); continue; }
    const a = e.origin, d = e.end.clone().sub(a), L = d.length(); if (L < 0.01) continue; d.divideScalar(L);
    const t = Math.max(0, Math.min(L, B.p.clone().sub(a).dot(d))), q = a.clone().addScaledVector(d, t);
    if (q.distanceTo(B.p) < 0.9) bater(B, WEAPONS[e.weaponId]?.dmg || 20, e.shooter);
  }
});
bus.on('blast', b => { for (const B of bombas) if (!B.quebrada && b.pos && Math.hypot(b.pos.x - B.p.x, b.pos.z - B.p.z) < 7) setTimeout(() => explodir(B, G.player), 120); });
bus.on('carImpact', ({ car, pos, strength }) => { for (const B of bombas) if (!B.quebrada && pos && Math.hypot(pos.x - B.p.x, pos.z - B.p.z) < 4.5 && strength > 6) bater(B, strength * 5, car?.driver === 'player' ? G.player : car); });

// ---------------------------------------------------------------- frentista (aparece com o jogador por perto)
function frentistaPos() { const B = bombas[0]; return B ? { x: B.p.x + 2.2, z: B.p.z - 1 } : null; }
function cuidarFrentista(dist) {
  if (dist < 150 && (!frentista || !G.actors.includes(frentista))) {
    if (frentista?.dead && G.t - (frentista._mortoEm ??= G.t) < 120) return;
    const p = frentistaPos(); if (!p) return;
    frentista = spawnActor('civil', p.x, p.z); frentista.stay = true; frentista.setLabel('⛽ Frentista', '#ffd60a'); frentista.yaw = Math.PI / 2;
  } else if (dist > 220 && frentista && G.actors.includes(frentista) && !frentista.dead) {
    try { frentista.remove(); } catch {} G.actors.splice(G.actors.indexOf(frentista), 1); frentista = null;
  }
}
let roubo = null, roubadoEm = -1e9;
function render() {
  if (roubo || !frentista || frentista.dead) return;
  if (G.t - roubadoEm < ROUBO_RECARGA) { announce('⛽ CAIXA VAZIO', 'o posto acabou de ser assaltado', '#ff9f0a'); return; }
  roubo = { t: 0, n: 0 }; roubadoEm = G.t;
  frentista.say('Calma! Não atira! Leva tudo!', 5); frentista.stay = true;
  sfx.alarm?.(); G.addWanted?.(1);
  announce('🔫 ASSALTO AO POSTO!', 'o frentista está passando o dinheiro', '#ff3b30');
  feed('🚨 O streamer rendeu o <b>frentista do posto</b>!', 'sab');
}
function cuidarRoubo(dt) {
  if (!roubo) return;
  if (!frentista || frentista.dead) { roubo = null; return; }
  roubo.t += dt;
  if (roubo.n < 4 && roubo.t > 0.8 + roubo.n * 0.9) { G.dropCash?.(frentista.pos.x + rand(-0.8, 0.8), frentista.pos.z + rand(-0.8, 0.8), randInt(80, 240)); roubo.n++; }
  if (roubo.n >= 4) { frentista.say('Pronto… é tudo que tinha!', 4); const s = Math.ceil((G.wanted || 0) - 0.001); if (s < 2) G.addWanted?.(2 - s); roubo = null; frentista.stay = false; frentista.state = 'flee'; frentista.fleeFrom = G.player.pos.clone(); }
}
// mirar no frentista também rende (como no mercadinho)
function mirando() {
  const P = G.player; if (!frentista || frentista.dead || P.inCar || roubo) return false;
  if (!(G.mouse.right || G.mouse.down) || WEAPONS[P.weapon]?.melee) return false;
  const to = new THREE.Vector3(frentista.pos.x - P.pos.x, 0, frentista.pos.z - P.pos.z), d = to.length(); if (d > 10) return false;
  const dir = P.aimDir?.(); if (!dir) return false;
  return to.normalize().dot(new THREE.Vector3(dir.x, 0, dir.z).normalize()) > 0.93;
}

// ---------------------------------------------------------------- abastecer (turbo)
let abast = null;
function abastecer(c) {
  if (G.money < PRECO) { announce('💸 SEM DINHEIRO', `a aditivada custa ${fmt(PRECO)}`, '#ff453a'); return; }
  addMoney(-PRECO, 'gasolina'); abast = { c, t: 0, p: c.pos.clone() }; bip(440, 0.1);
}
function cuidarAbastecer(dt) {
  if (!abast) return;
  const c = abast.c; abast.t += dt;
  if (G.player.inCar !== c || c.wreck) { abast = null; painel(null); return; }
  c.speed = 0; c.pos.x = abast.p.x; c.pos.z = abast.p.z;
  painel(`⛽ Abastecendo com ADITIVADA… <b>${Math.min(100, Math.round(abast.t / 3 * 100))}%</b>`, '#ffd60a');
  if (abast.t >= 3) {
    c.boost = G.t + TURBO; abast = null; painel(null); sfx.pickup?.(); bip(990, 0.2, 'triangle');
    announce('⛽ TANQUE CHEIO DE ADITIVADA!', `turbo por ${TURBO} s — pisa fundo!`, '#30d158');
    feed('⛽ O streamer encheu o tanque com <b>gasolina aditivada</b>: carro turbinado!', 'help');
  }
}

// ---------------------------------------------------------------- laço
let carregou = false, tIni = 12;
onFrame(dt => {
  if (!lugar || !G.started) return;
  if (!carregou) { if ((tIni -= dt) > 0) return; carregou = true; loadGLTF('posto_unity', URL_MODELO).then(g => { if (g) try { montar(g); } catch (e) { console.warn('[posto]', e); } }); return; }
  if (!raiz) return;
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos, d = Math.hypot(pp.x - lugar.x, pp.z - lugar.z);
  if (!avisou && d < 70) { avisou = true; feed('⛽ <b>Posto de gasolina</b>: pare o carro na bomba e aperte <b>E</b> para a aditivada (turbo). Cuidado: as bombas explodem!', 'help'); }
  cuidarFrentista(d); cuidarRoubo(dt); cuidarAbastecer(dt);
  if (mirando()) render();
  for (const B of bombas) {
    if (!B.quebrada) {
      if (B.hp < 60 && d < 120 && Math.random() < dt * 12) FX.smoke({ pos: B.p.clone().setY(B.p.y + 0.8), vel: new THREE.Vector3(rnd(-0.3, 0.3), rnd(0.8, 1.6), rnd(-0.3, 0.3)), color: 0x333333, endColor: 0x777777, size: 0.3, endSize: 1.4, life: 1.6, alpha: 0.5, lift: 0.5 });
      continue;
    }
    B.t += dt;
    if (B.fogo > 0) {
      B.fogo -= dt;
      if (d < 160) {
        const n = Math.random() < dt * 40 ? 1 : 0;
        for (let k = 0; k < n + 1; k++) FX.glow({ pos: B.p.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), rnd(-0.6, 0.2), rnd(-0.8, 0.8))), vel: new THREE.Vector3(rnd(-0.4, 0.4), rnd(2, 4), rnd(-0.4, 0.4)), color: 0xffb040, endColor: 0xff2a00, size: rnd(0.6, 1.1), endSize: 0.2, life: rnd(0.4, 0.8), alpha: 0.9 });
        if (Math.random() < dt * 6) FX.smoke({ pos: B.p.clone().setY(B.p.y + 1.5), vel: new THREE.Vector3(rnd(-0.5, 0.5), rnd(2, 3), rnd(-0.5, 0.5)), color: 0x151515, endColor: 0x444444, size: 1, endSize: 5, life: 3.5, alpha: 0.55, lift: 0.8 });
      }
      if (!P.inCar && !P.dead && Math.hypot(P.pos.x - B.p.x, P.pos.z - B.p.z) < 2.4) P.damage?.(dt * 25, null);
    }
    if (B.t > VOLTA && d > 90) { B.quebrada = false; B.hp = 100; B.m.visible = true; addCollider(B.col); }
  }
});

// ---------------------------------------------------------------- tecla E
function perto() {
  if (!raiz || G.interior) return null;
  const P = G.player, c = P.inCar;
  if (c) {
    if (c.heli || c.boat || Math.abs(c.speed) > 2 || abast) return null;
    const B = bombas.find(b => !b.quebrada && Math.hypot(c.pos.x - b.p.x, c.pos.z - b.p.z) < 6.5);
    if (B) return { help: `⛽ Aperte <kbd>E</kbd> para encher com <b>gasolina ADITIVADA</b> (${fmt(PRECO)})<br><small>turbo de ${TURBO} s</small>`, act: () => abastecer(c) };
    return null;
  }
  if (frentista && !frentista.dead && !roubo && Math.hypot(P.pos.x - frentista.pos.x, P.pos.z - frentista.pos.z) < 3) {
    if (WEAPONS[P.weapon]?.melee) return { help: '⛽ Frentista: "Boa! Vai abastecer?"<br><small>com uma arma na mão dá para <b>render</b> ele (E)</small>' };
    return { help: `🔫 Aperte <kbd>E</kbd> para <b>RENDER O FRENTISTA</b><br><small>dinheiro do caixa • 2 estrelas</small>`, act: render };
  }
  return null;
}
onFrame(() => {
  if (G.nearDoor && !G._postoEmbrulhou) { G._postoEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => perto() || prev(); }
});

G.posto = {
  lugar: () => lugar,
  marcar() { if (lugar) G.waypoint = { x: lugar.x, z: lugar.z, name: 'Posto' }; },
  ir() { if (!lugar) return; const P = G.player, o = P.inCar || P; o.pos.set(lugar.x - 14, o.pos.y, lugar.z); },
  explodir() { const B = bombas.find(b => !b.quebrada); if (B) explodir(B); },
};
void pick;
