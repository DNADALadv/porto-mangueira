// Porto Mangueira — Caos ao Vivo. Loop principal: junta cidade, jogador, pessoas, carros, polícia, itens e a live.
import { dynamicResolution } from './engine.js';
import { G, THREE, render, applyQuality, applyLook, applyVolumes, QUALITY, loadSounds, updateAmbience, initEngine, updateSky, updateEffects, rand, randInt, pick, clamp, sfx, setVolume, engineSound, makeLabel, short } from './engine.js';
import { buildWorld, preloadWorld, randomSidewalkPoint, randomRoadPoint, freePointNear, HALF, terrainH, groundAt, collideCircle, WATER_Y } from './world.js';
import { spawnActor, spawnChatGroup } from './actors.js';
import { prepareCars } from './models.js';
import { spawnHeli, makeHelipad } from './heli.js';
import { buildPier } from './boat.js';
import { spawnCar, nearestCar, CAR_TYPES, updateCarLights, spawnBusLines } from './vehicles.js';
import { updateProjectiles, WEAPON_ORDER } from './weapons.js';
import { Player } from './player.js';
import { feed, announce, updateHud, hitMarker, hurtFlash, setLegend, showHelp, addMoney, makeWeaponIcons, openWheel, closeWheel, wheelMouse } from './hud.js';
import './live.js';
import './melhorias/battle1.js';
import './melhorias/index.js';
import './melhorias/dano.js';    // [battle] amassado, vidro, pneu furado
import './melhorias/oficina.js'; // [battle] oficina: conserto, pintura e tuning
import './melhorias/novos.js';   // [battle] modelos reais: helicóptero, lancha, jet-ski, ônibus, armas
import './melhorias/serra.js';
import './melhorias/ceu.js'; /* [battle] ceu HDRI e raios na chuva */
import './melhorias/pesca.js'; /* [battle] pesca, peixaria e tubaroes */
import './melhorias/fazenda.js'; /* [battle] fazenda com animais */
import './melhorias/moto.js';
import './melhorias/entrada.js'; // [battle] anda até a porta, abre e senta    // [battle] moto: guidão vira, rodas giram, piloto de verdade
import './melhorias/poderes.js'; // [battle] Trovão: voo, raio dos olhos, teia (tecla U)
import './melhorias/membros.js'; // [battle] membros decepados (sangue forte)
import './melhorias/online2.js';
import './melhorias/herois.js';
import './melhorias/sons.js'; /* [battle] sons reais da Unity */
import './melhorias/impactos.js'; /* [battle] faiscas nos impactos */
import './melhorias/granadas.js'; /* [battle] granadas e katana */
import './melhorias/aparencia.js'; /* [battle] roupas, salao e tatuagem */
import './melhorias/lojas.js'; /* [battle] lanchonete, farmacia, roupas, salao, tatuagem, hospital, delegacia */
import './melhorias/banco.js'; /* [battle] assalto ao banco */
import './melhorias/fpsreal.js'; /* [battle] armas e braços reais em 1a pessoa */
import './melhorias/armas2.js'; /* [armas2] armas novas da Unity: M4, Scorpion, Magnum, .50, carabina, faca, SMGs duplas */
import './melhorias/barcoarma.js'; /* [armas2] metralhadora montada no barco */
import './melhorias/sirene.js'; /* [armas2] sirene do jogador na viatura (H duas vezes) */
import './melhorias/mansoes.js'; /* [battle] mansões no morro leste e carcaças de carro */
import './melhorias/pedestres.js'; /* [battle] pedestres MakeHuman do jogo da Unity */
import './melhorias/arvores.js'; // [battle] palmeiras e árvores reais perto da câmera (do jogo da Unity)
import './melhorias/barcos.js'; // [battle] iate e barcos do jogo da Unity, ancorados no píer
import './melhorias/favela.js'; // [battle] favela no morro a oeste e casas brasileiras (do jogo da Unity)
import './melhorias/especiais.js'; // [battle] carros especiais do jogo da Unity (Uno, viaturas, Golf, Raptor, Caveirão...)
import './melhorias/trabalhos.js'; /* [battle] bicos: taxi, paramedico, pizza, vigilante (E no veiculo) */
import './melhorias/corridas.js'; /* [battle] corridas de rua com fantasma do recorde */
import './melhorias/posto.js'; /* [battle] posto de gasolina da Unity */
import './melhorias/bandidos.js'; /* [battle] bandidos do morro (Bandit.cs da Unity) */
import './melhorias/caixas.js'; /* [battle] caixas eletronicos que explodem */
import './melhorias/pausa.js'; /* [battle] menu de pausa com abas (Jogo/Controles/Configuracoes/Creditos) */
import './melhorias/revistar.js'; /* [battle] E no corpo de policial/gangue/bandido: revistar (LootableBody.cs) */
import './melhorias/pontos.js'; /* [battle] pontos de municao e kit medico que reaparecem (PickupPoint.cs) */
import './melhorias/kitlugares.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/ilhas.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/novohorizonte.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/jardimcerrado.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/praca.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/bombeiros.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/rodoviaria.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/mato.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/pombos.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/feras.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/barbudo.js'; /* [mundo] lugares e bichos da Unity */
import './melhorias/leve.js';    // [battle] desempenho: árvores/pedras longe não desenham, sem sombra delas no baixo/médio  // [battle] menu de heróis (U), dragões, dragão de montaria, domar e montar animais // [battle] atropelar/bater no amigo, carona (G), mesmo céu, voz (I)   // [battle] estrada da serra, vila, bichos de verdade // [melhorias] física, sangue, fumaça, armas, Olho de Falcão, som e visual
import './melhorias/celular.js'; // [celular] controles de toque (liga sozinho no celular; ?celular=1 força no PC)
import { initOnline, updateOnline } from './mp.js';
import { pollGamepad } from './gamepad.js';
import { updateInteriors } from './interiors.js';
import { toggleMap, closeMap, drawBigMap } from './bigmap.js';
import { loadSettings, buildSettingsMenu, preset } from './settings.js';

loadSettings();
initEngine(document.getElementById('game'));
await preloadWorld(p => { const b = document.getElementById('play'); if (b) b.textContent = p < 1 ? `CARREGANDO ${Math.round(p * 100)}%` : 'PREPARANDO A CIDADE…'; /* [desempenho] só vira JOGAR quando tudo estiver pronto */ });
await loadSounds();
await prepareCars();
// online: todos no mesmo servidor recebem a mesma semente, então a cidade sai igual para todo mundo
const SRV = new URLSearchParams(location.search).get('servidor'); // outro servidor online: a semente vem dele
const seedUrl = SRV ? SRV.replace(/^ws/, 'http').replace(/\/ws\/?$/, '') + '/api/mp/seed' : '/api/mp/seed';
const seedInfo = await fetch(seedUrl).then(r => r.json()).catch(() => null);
G.seedMundo = seedInfo?.seed; import('./melhorias/terreno.js').catch(e => console.warn('terreno infinito desligado:', e)); // [terreno] dinâmico: ele espera o mundo existir
if (seedInfo?.seed != null) {
  let a = seedInfo.seed >>> 0; const orig = Math.random;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { buildWorld(); } finally { Math.random = orig; }
} else buildWorld();
const W = G.world;
applyQuality();
G.player = new Player(W.spawn.x, W.spawn.z);
G.money = 1500; // começa com um dinheirinho para a loja de armas
makeWeaponIcons();
G.cash = [];
G.feed = feed; G.announce = announce; G.onHitMarker = hitMarker;
G.onPlayerHurt = n => { hurtFlash(n); G.lastHurt = G.t; };
G.onConfig = c => setLegend(c);
G.onLiveStatus = s => { const el = document.getElementById('live'); el.textContent = s.state === 'conectado' ? `● AO VIVO @${s.username} • ${s.viewers} assistindo` : '○ live desconectada (use o painel)'; el.className = s.state === 'conectado' ? 'on' : ''; };
setLegend(G.liveConfig || null); // a config pode ter chegado enquanto os modelos carregavam

// ---------- procurado ----------
// polícia: só vem depois de 10 pedestres mortos em sequência (zera após 90 s sem matar ninguém)
G.civStreak = 0; G.civStreakT = 0;
G.onCivilianKilled = () => {
  if (G.t - G.civStreakT > 90) G.civStreak = 0;
  G.civStreak++; G.civStreakT = G.t;
  if (G.civStreak === 5 || G.civStreak === 8) announce(`👀 TESTEMUNHAS: ${G.civStreak}/10`, 'com 10 mortes a polícia vem atrás de você', '#ffd60a');
  if (G.civStreak >= 10) { G.civStreak = 0; G.addWanted(1); }
};
G.addWanted = n => {
  const before = Math.ceil(G.wanted - 0.001);
  G.wanted = clamp(G.wanted + n, 0, 5); G.wantedTimer = 0;
  const after = Math.ceil(G.wanted - 0.001);
  if (after > before) { sfx.siren(); feed(`🚓 Nível de procurado: ${'★'.repeat(after)}`, 'sab'); }
};

// ---------- itens no chão ----------
const PICK = { vida: ['❤️', 0xff3b5c], colete: ['🛡️', 0x3a7bff], municao: ['📦', 0xffd60a], dinheiro: ['💵', 0x30d158], arma: ['🔫', 0xbf5af2] };
G.dropPickup = (x, z, type, label) => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshLambertMaterial({ color: PICK[type][1], emissive: PICK[type][1], emissiveIntensity: 0.35 }));
  m.position.y = 1; m.castShadow = true; g.add(m);
  const l = makeLabel(`${PICK[type][0]} ${label || ''}`.trim(), '#fff', 'rgba(0,0,0,.55)', 0.8); l.position.y = 2.3; g.add(l);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 30, 6), new THREE.MeshBasicMaterial({ color: PICK[type][1], transparent: true, opacity: 0.25 })); beam.position.y = 15; g.add(beam);
  g.position.set(x, Math.max(terrainH(x, z), G.pisoTopo?.(x, z) || 0), z); G.scene.add(g); /* acompanha o chão (morro/calçada); a caixa já flutua 1 m acima */
  G.pickups.push({ x, z, type, g, m, t: 0 });
};
// ---------- dinheiro no chão (maço de notas que cai dos NPCs) ----------
const cashGeo = new THREE.BoxGeometry(0.34, 0.07, 0.16), bandGeo = new THREE.BoxGeometry(0.06, 0.075, 0.165);
const cashMat = new THREE.MeshStandardMaterial({ color: 0x5f9e57, roughness: 0.75, emissive: 0x0c2a0c }), bandMat = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.7 });
G.dropCash = (x, z, amount) => {
  if (!amount || G.cash.length > 60) return;
  const g = new THREE.Group();
  const n = amount > 150 ? 3 : amount > 60 ? 2 : 1;
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(cashGeo, cashMat); m.position.set(rand(-0.12, 0.12), 0.04 + i * 0.075, rand(-0.08, 0.08)); m.rotation.y = rand(-0.4, 0.4); m.castShadow = true; g.add(m); const b = new THREE.Mesh(bandGeo, bandMat); b.position.copy(m.position); b.rotation.y = m.rotation.y; g.add(b); }
  { const cx = x + rand(-0.6, 0.6), cz = z + rand(-0.6, 0.6); g.position.set(cx, Math.max(terrainH(cx, cz), G.pisoTopo?.(cx, cz) || 0) + 0.25, cz); } /* em cima do chão real (antes y fixo 0,25: sumia no morro) */
  g.rotation.y = rand(0, 6.28); G.scene.add(g);
  G.cash.push({ g, x: g.position.x, z: g.position.z, amount, t: 0 });
};
function updateCash(dt) {
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos;
  for (let i = G.cash.length - 1; i >= 0; i--) {
    const k = G.cash[i]; k.t += dt; k.g.rotation.y += dt * 1.5;
    if (!P.dead && Math.hypot(k.x - pp.x, k.z - pp.z) < (P.inCar ? 3 : 1.5)) { addMoney(k.amount); sfx.cash?.() ?? sfx.pickup(); G.scene.remove(k.g); G.cash.splice(i, 1); }
    else if (k.t > 90) { G.scene.remove(k.g); G.cash.splice(i, 1); }
  }
}
function collect(k) {
  const P = G.player;
  if (k.type === 'vida') P.hp = Math.min(100, P.hp + 50);
  if (k.type === 'colete') P.armor = Math.min(100, P.armor + 60);
  if (k.type === 'dinheiro') addMoney(randInt(100, 400));
  if (k.type === 'municao') for (const w of Object.keys(P.weapons)) if (P.weapons[w] !== Infinity) P.weapons[w] += w === 'lanca' ? 4 : w === 'escopeta' ? 16 : 60;
  if (k.type === 'arma') { const w = pick(['smg', 'escopeta', 'metralhadora', 'sniper', 'lanca']); P.give(w, w === 'lanca' ? 6 : w === 'escopeta' ? 20 : w === 'sniper' ? 15 : 120); announce(`🔫 ${w.toUpperCase()}`, 'arma encontrada', '#bf5af2'); }
  sfx.pickup();
}

// ---------- pessoas e trânsito ao redor do jogador ----------
// ponto dentro do que a câmera vê (até 100 m): ninguém pode "nascer" na frente do jogador
const _fr = new THREE.Frustum(), _frM = new THREE.Matrix4(), _frS = new THREE.Sphere(new THREE.Vector3(), 1.6);
G.noCampoDeVisao = (x, z, r = 100) => {
  const c = G.camera; if (!c || Math.hypot(x - c.position.x, z - c.position.z) > r) return false;
  _frM.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); _fr.setFromProjectionMatrix(_frM);
  _frS.center.set(x, terrainH(x, z) + 1, z); return _fr.intersectsSphere(_frS);
};
const carroPerto = (x, z, r = 10) => G.cars.some(c => Math.hypot(c.pos.x - x, c.pos.z - z) < r);
G.spawnCivilian = (x, z, flee) => { const a = spawnActor('civil', x, z); if (flee) { a.state = 'flee'; a.fleeFrom = G.player.pos.clone(); } return a; };
function populate() {
  if (G.interior) return; // dentro de casa/loja a cidade fica congelada
  const p = G.player.inCar ? G.player.inCar.pos : G.player.pos;
  const near = (o, r) => Math.hypot(o.x - p.x, o.z - p.z) < r;
  // remove o que ficou longe ou morto há muito tempo
  G.actors = G.actors.filter(a => {
    const far = !near(a.pos, 230) && !a.label;
    if ((a.dead && a.deadT > 25) || far) { a.remove(); return false; } return true;
  });
  G.cars = G.cars.filter(c => {
    const keep = c.especial || c.heli || c.boat || c.route || c === G.player.inCar || c === G.lastCar || c.falling || (c.label && near(c.pos, 400)) || near(c.pos, c.wreck ? 150 : 260);
    if (!keep || (c.wreck && c.wreckT > 60)) { c.remove(); return false; } return true;
  });
  { // [battle] carros soltos (da live, abandonados, destroços) no máximo 20 — antes acumulavam sem limite durante a live
    const livres = G.cars.filter(c => !c.driver && !c.parkSpot && !c.especial && !c.heli && !c.boat && !c.route && !c.falling && c !== G.player.inCar && c !== G.lastCar);
    if (livres.length > 20) { const d2 = c => (c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2; const fora = new Set(livres.sort((a, b) => d2(b) - d2(a)).slice(0, livres.length - 20)); for (const c of fora) c.remove(); G.cars = G.cars.filter(c => !fora.has(c)); }
  }
  const shadowD = preset().sombraPessoas;
  for (const a of G.actors) { const on = Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < shadowD; if (a._sh !== on) { a._sh = on; a.model.root.traverse(o => { if (o.isMesh) o.castShadow = on; }); } }
  const civ = G.actors.filter(a => a.kind === 'civil' && !a.dead).length;
  const maxCiv = Math.round(preset().pessoas * G.settings.densidadePessoas);
  // [melhorias] cria no máximo 2 pessoas, 1 carro e 2 estacionados por vez (antes vinha tudo junto, 1x por segundo = engasgo)
  for (let i = civ, n = 0; i < maxCiv && n < 2; i++, n++) { const q = randomSidewalkPoint(p, 110); if (!q || near(q, 35) || G.noCampoDeVisao(q.x, q.z)) continue; if (Math.random() < 0.12 && !G.raining && maxCiv - i >= 3) { i += spawnChatGroup(q.x, q.z).length - 1; } else G.spawnCivilian(q.x, q.z); }
  const traffic = G.cars.filter(c => c.driver === 'npc').length;
  const maxTraffic = Math.round(preset().transito * G.settings.densidadeTransito);
  for (let i = traffic, n = 0; i < maxTraffic && n < 1; i++, n++) {
    const L = pick(W.lanes), along = clamp((L.axis === 'x' ? p.z : p.x) + rand(-150, 150), -HALF + 10, HALF - 10);
    const x = L.axis === 'x' ? L.c : along, z = L.axis === 'x' ? along : L.c;
    if (near({ x, z }, 45) || G.noCampoDeVisao(x, z) || carroPerto(x, z)) continue; /* fora da vista e longe de outro carro */
    const yaw = L.axis === 'x' ? (L.dir > 0 ? 0 : Math.PI) : (L.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const c = spawnCar(pick(['popular', 'popular', 'popular', 'taxi', 'picape', 'esportivo', 'moto', 'suv', 'van', 'cupe', 'fastback', ...(Math.random() < 0.12 ? ['ambulancia'] : [])]), x, z, yaw, { driver: 'npc', lane: L }); c.speed = 10;
  }
  // carros estacionados: só aparecem nas vagas perto do jogador (economiza muito desempenho)
  const maxParked = Math.round(preset().transito * 0.9);
  let parked = G.cars.filter(c => c.parkSpot).length; const parkedMax = parked + 2;
  for (const s of W.parking) {
    if (s.car && (!G.cars.includes(s.car) || s.car.driver || Math.hypot(s.car.pos.x - s.x, s.car.pos.z - s.z) > 4)) { if (s.car.parkSpot === s) s.car.parkSpot = null; s.car = null; s.cool = G.t + 45; }
  }
  for (const s of W.parking) {
    if (parked >= maxParked || parked >= parkedMax) break;
    if (s.car || (s.cool && G.t < s.cool) || !near(s, 170) || near(s, 40)) continue;
    s.car = spawnCar(pick(['popular', 'popular', 'esportivo', 'picape', 'taxi', 'moto', 'suv', 'van', 'cupe', 'fastback']), s.x, s.z, s.yaw); s.car.parkSpot = s; parked++;
  }
  // polícia conforme as estrelas
  const stars = Math.ceil(G.wanted - 0.001);
  const cops = G.actors.filter(a => a.kind === 'policia' && !a.dead).length;
  if (cops < Math.min(stars * 2, 8) && G.actors.filter(a => a.kind === 'policia' && !a.dead).length + G.cars.filter(c => c.chase && !c.wreck).length < 12 && G.t > (G._copT || 0)) { G._copT = G.t + 1.2; const q = freePointNear(p, 40, 70); if (!G.noCampoDeVisao(q.x, q.z)) spawnActor('policia', q.x, q.z); } // [battle] 1 por vez (antes até 10 no mesmo quadro = travada) • fora da vista
  const pcars = G.cars.filter(c => c.chase && !c.wreck).length;
  if (G.t > (G._pcarT || 0)) for (let i = pcars; i < Math.max(0, stars - 1) && i < pcars + 1; i++) {
    G._pcarT = G.t + 4;
    // viatura nasce numa faixa (já no sentido da rua), 70-120 m do jogador, fora da vista e longe de outro carro
    const L = pick(W.lanes), along = clamp((L.axis === 'x' ? p.z : p.x) + (Math.random() < 0.5 ? -1 : 1) * rand(70, 120), -HALF + 10, HALF - 10);
    const x = L.axis === 'x' ? L.c : along, z = L.axis === 'x' ? along : L.c;
    if (G.noCampoDeVisao(x, z) || carroPerto(x, z)) { G._pcarT = G.t + 0.5; continue; }
    const c = spawnCar('policia', x, z, L.axis === 'x' ? (L.dir > 0 ? 0 : Math.PI) : (L.dir > 0 ? Math.PI / 2 : -Math.PI / 2), { chase: true }); c.speed = 8;
  }
  // à noite os monstros saem pelas ruas (no máximo 3 por perto)
  const HM = G.settings.monstrosHorario || (G.settings.monstrosNoite === false ? 'nunca' : 'noite');
  if (!G.interior && (HM === 'sempre' || (HM === 'noite' && G.night > 0.6) || (HM === 'dia' && G.night < 0.4) || (HM === 'tarde' && G.dayTime > 0.38 && G.dayTime < 0.55))) {
    const mons = G.actors.filter(a => a.K.monster && !a.dead && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < 230).length;
    if (mons < 3 && Math.random() < 0.25) { const k = pick(['fantasma', 'fantasma', 'esqueleto', 'zumbi3d', 'alien']); const q = freePointNear(p, 45, 70); if (!G.noCampoDeVisao(q.x, q.z)) spawnActor(k, q.x, q.z, { hpMul: 0.8 }); }
  }
}
// carros estacionados no começo
for (let i = 0; i < 6; i++) { const q = freePointNear(W.spawn, 10, 30); spawnCar(i === 0 ? 'fastback' : pick(['popular', 'esportivo', 'picape', 'fastback']), q.x, q.z, rand(0, 6)); } // [fastback] sempre um perto do começo
G.dropPickup(W.spawn.x + 4, W.spawn.z + 4, 'arma', 'Bem-vindo!');
// helicópteros: no telhado do hospital, da delegacia e um no parque onde o jogo começa
{
  const pads = (W.helipads || []).slice(); pads.push({ x: W.spawn.x - 14, z: W.spawn.z - 12, y: 0.26, name: 'Parque' });
  const LIVERY = { Hospital: [0xd8d8d8, 0xc62828], Delegacia: [0x1d2f5c, 0xf2f2f2], Parque: [0xf2b705, 0x111111] };
  for (const p of pads) { makeHelipad(p.x, p.y, p.z); const [color, stripe] = LIVERY[p.name] || [0x1f4e8c, 0xf2f2f2]; spawnHeli(p.x, p.z, p.y, Math.PI, { color, stripe, home: p }); }
}

// motos estacionadas perto do início e linhas de ônibus
for (let i = 0; i < 2; i++) { const q = freePointNear(W.spawn, 8, 20); spawnCar('moto', q.x, q.z, rand(0, 6)); }
W.busLines = spawnBusLines();
// píer com lanchas na praia (perto de onde o jogo começa)
W.pier = buildPier(W.spawn.x - 60);

// ---------- o chat fala pela boca dos pedestres ----------
G.chatBubble = (name, text) => {
  const p = G.player.pos;
  const civs = G.actors.filter(a => a.kind === 'civil' && !a.dead && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < 35);
  if (civs.length) pick(civs).say(`${short(name, 10)}: ${text}`, 6);
};

// ---------- morte e chefão ----------
// [battle] ao morrer o jogador escolhe: hospital (grátis) ou voltar onde morreu (pagando). Em todo caso perde 10% do
// dinheiro (como antes). Sem escolha em 15 s (live sem ninguém no teclado) vai para o hospital. Teclas 1/2, clique ou toque.
const RENASCER_AUTO = 15;
let renascer = null; // { onde, custo, perda, pronto, fim, timer }
function pontoSeguro(o) { // chão firme, fora d'água e de paredes, 3-25 m de onde morreu
  for (let k = 0; k < 60; k++) {
    const a = rand(0, Math.PI * 2), d = 3 + k * 0.4, q = { x: o.x + Math.cos(a) * d, z: o.z + Math.sin(a) * d };
    const y = groundAt(q.x, q.z, (o.y || 0) + 2);
    if (WATER_Y - y > 0.35) continue; // mar/rio (mesma regra do player.js: a cidade fica em y=0, abaixo do WATER_Y, e é seca)
    if (collideCircle({ x: q.x, z: q.z }, 1.1, y + 0.05, true)) continue;
    q.y = y; return q;
  }
  return null;
}
function escolherRenascer(onde) {
  const R = renascer; if (!R || !R.pronto) return;
  if (onde === 'local' && (!R.onde || G.money - R.perda < R.custo)) { sfx.click(); return; }
  renascer = null; clearInterval(R.timer);
  document.getElementById('dead').classList.remove('show');
  document.getElementById('deadChoice').classList.remove('show');
  document.body.classList.remove('renascendo');
  G.money = Math.max(0, G.money - R.perda); G.wanted = 0;
  for (const a of G.actors) if (a.hostile && !a.K.boss) { a.dead = true; a.deadT = 100; }
  G.leaveInterior?.(true);
  if (onde === 'local') {
    addMoney(-R.custo, 'voltar');
    G.player.respawn(R.onde); G.player.pos.y = R.onde.y; // em cima do chão/telhado/píer onde caiu
    announce('📍 DE VOLTA', `você voltou onde caiu (−R$ ${R.custo.toLocaleString('pt-BR')})`, '#25f4ee');
  } else {
    G.player.respawn(W.hospital);
    announce('🏥 HOSPITAL', 'de volta ao jogo!', '#30d158');
  }
  if (G.started && !G.paused && !G.celular) document.querySelector('#game canvas')?.requestPointerLock?.();
}
G.onPlayerDeath = src => {
  if (src?.mpName) G.mp?.died(src.mpName);
  const who = src?.labelText || KIND_NAME[src?.kind] || (src?.T ? 'um carro' : 'a cidade');
  G.stats.deaths++;
  closeWheel();
  document.getElementById('dead').classList.add('show');
  const por = /^a /.test(who) ? ['pela', who.slice(2)] : /^o /.test(who) ? ['pelo', who.slice(2)] : ['por', who]; // [hud] "pela gangue", não "por a gangue"
  document.getElementById('deadBy').textContent = `derrubado ${por[0]} ${por[1]}`;
  feed(`💀 O streamer foi derrubado ${por[0]} <b>${escapeHtmlMain(por[1])}</b>!`, 'sab'); // rótulo pode ter nome de espectador
  // onde morreu: dentro de loja/casa = na porta; no carro/barco = onde o veículo está
  const P = G.player, I = G.interior;
  const o = I ? { x: I.door.x, z: I.door.z, y: 0 } : { x: P.pos.x, z: P.pos.z, y: P.pos.y };
  const estrelas = Math.ceil(G.wanted - 0.001), perda = Math.floor(G.money * 0.1);
  const custo = Math.min(3000, 200 + estrelas * 150 + Math.round((G.money - perda) * 0.03 / 10) * 10);
  if (renascer) clearInterval(renascer.timer);
  const R = renascer = { onde: pontoSeguro(o), custo, perda, pronto: false, fim: 0, timer: 0 };
  setTimeout(() => {
    if (renascer !== R) return;
    R.pronto = true; R.fim = RENASCER_AUTO;
    document.getElementById('dcPerda').textContent = perda > 0 ? `você perdeu R$ ${perda.toLocaleString('pt-BR')} (10%)` : '';
    const bl = document.getElementById('dcLocal'), sem = G.money - perda < custo;
    bl.disabled = !R.onde || sem;
    document.getElementById('dcCusto').textContent = !R.onde ? 'lugar perigoso' : sem ? `R$ ${custo.toLocaleString('pt-BR')} • sem dinheiro` : `R$ ${custo.toLocaleString('pt-BR')}`;
    document.getElementById('deadChoice').classList.add('show');
    document.body.classList.add('renascendo');
    if (document.pointerLockElement) document.exitPointerLock?.(); // mouse livre para clicar (não pausa: ver pointerlockchange)
    const auto = document.getElementById('dcAuto');
    const tic = () => { if (!G.paused) R.fim -= 0.25; auto.textContent = `hospital automático em ${Math.max(0, Math.ceil(R.fim))} s`; if (R.fim <= 0) escolherRenascer('hospital'); };
    tic(); R.timer = setInterval(tic, 250);
  }, 2200);
};
document.getElementById('dcHospital').onclick = () => escolherRenascer('hospital');
document.getElementById('dcLocal').onclick = () => escolherRenascer('local');
G.renascer = { escolher: escolherRenascer, estado: () => renascer && { ...renascer } }; // testes no console
function escapeHtmlMain(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const KIND_NAME = { gangue: 'a gangue', policia: 'a polícia', zumbi: 'um zumbi', onca: 'uma onça', jacare: 'um jacaré', dino: 'o dinossauro', fantasma: 'um fantasma', esqueleto: 'um esqueleto', zumbi3d: 'um zumbi', alien: 'um alien', mortovivo: 'o GIGANTE', chefao: 'o CHEFÃO', civil: 'um pedestre' };
G.onBossDown = b => { announce('🏆 CHEFÃO DERROTADO!', '+R$ 3.000', '#ffd60a'); feed('🏆 O streamer derrotou o <b>CHEFÃO</b>!', 'legend'); for (let i = 0; i < 4; i++) G.dropPickup(b.pos.x + rand(-4, 4), b.pos.z + rand(-4, 4), pick(['arma', 'dinheiro', 'vida']), 'chefão'); };

// ---------- teclas ----------
G.onKeyUp = code => { if (code === 'Tab') closeWheel(); };
const cfgAberta = () => document.getElementById('settings').classList.contains('show');
G.onKey = code => {
  // [hud] tela inicial: só som, ajuda e configurações (antes C/N/Y/L/P mexiam no jogo por trás do menu)
  if (!G.started) {
    if (cfgAberta()) { if (code === 'Escape' || code === 'KeyO') G.closeSettings(); return; }
    if (code === 'KeyO') return openSettings();
    if (code === 'KeyK') return setVolume(G.muted ? 1 : 0);
    if (code === 'KeyH' || (code === 'Escape' && document.getElementById('help').classList.contains('show'))) document.getElementById('help').classList.toggle('show');
    return;
  }
  // [hud] configurações abertas: ESC, O ou P fecham e voltam ao jogo (antes P despausava com o menu ainda na tela)
  if (cfgAberta()) { if (code === 'Escape' || code === 'KeyO' || code === 'KeyP') G.closeSettings(); else if (code === 'KeyK') setVolume(G.muted ? 1 : 0); return; }
  if (code === 'Escape' && document.getElementById('help').classList.contains('show')) { document.getElementById('help').classList.remove('show'); return; }
  if (G.shopOpen) return G.shopKey?.(code);
  if (G.mapOpen) { if (code === 'KeyM' || code === 'Escape' || code === 'KeyP') closeMap(); return; }
  // [battle] escolha ao renascer: 1 = hospital, 2 = onde morreu (também clique/toque nos botões)
  if (renascer?.pronto && !G.paused) {
    if (code === 'Digit1' || code === 'Numpad1' || code === 'Enter') return escolherRenascer('hospital');
    if (code === 'Digit2' || code === 'Numpad2') return escolherRenascer('local');
  }
  // [battle] menu de pausa: Q/E trocam de aba
  if (G.paused && G.started && (code === 'KeyQ' || code === 'KeyE') && document.getElementById('pause').classList.contains('show')) return G.pausaAba?.(code === 'KeyE' ? 1 : -1);
  // pausado (menu de pausa/configurações): o mundo está parado — F entrava/saía do carro, Tab abria a roda, R recarregava...
  if (G.paused && code === 'Escape' && document.getElementById('pause').classList.contains('show')) return start(); // [hud] ESC no menu de pausa continua
  if (G.paused && G.started && !['KeyP', 'KeyO', 'KeyK', 'KeyH', 'KeyL'].includes(code)) return;
  if (code === 'KeyM') return toggleMap();
  if (code === 'KeyE' && G.useDoor?.()) return;
  if (code === 'KeyF' || code === 'KeyE') G.player.tryCarToggle();
  if (code === 'Tab') openWheel(); // [battle] também dentro do carro/moto (empinar agora é Q)
  if (code === 'KeyB') G.markGunShop?.();
  if (code === 'KeyJ') G.marcarOficina?.();
  if (code === 'KeyR') G.player.reload();
  if (code === 'KeyC') { G.fp = !G.fp; G.camPitch = G.fp ? 0 : 0.25; announce(G.fp ? '👁️ PRIMEIRA PESSOA' : '🎥 TERCEIRA PESSOA', 'tecla C troca a câmera', '#fff'); }
  if (/^Digit[1-9]$/.test(code)) G.player.selectSlot(Number(code.slice(5)) - 1);
  if (code === 'KeyL') { const m = G.legenda.ciclo(); announce('🎁 TABELA DE PRESENTES: ' + G.legenda.nome(), m === 'oculta' ? 'L mostra de novo' : 'L troca: completa • compacta • escondida', '#ffd60a'); }
  if (code === 'KeyH') { if (G.player?.inCar && !G.player.inCar.heli) G.buzina?.(G.player.inCar); else document.getElementById('help').classList.toggle('show'); }
  if (code === 'KeyK') { setVolume(G.muted ? 1 : 0); announce(G.muted ? '🔇 SOM DESLIGADO' : '🔊 SOM LIGADO', '', '#fff'); }
  if (code === 'KeyO' && G.started) openSettings();
  if (code === 'KeyP') { if (G.paused) start(); else pause(true); } // [hud] P de novo volta ao jogo já com o mouse travado
  if (code === 'KeyN') { // hora fixa nas configurações seria reposta na hora: passa para o ciclo antes de avançar
    if (G.settings.hora !== 'ciclo') { G.settings.hora = 'ciclo'; import('./settings.js').then(m => m.saveSettings()); }
    G.dayTime = (G.dayTime + 0.25) % 1;
  }
  if (code === 'KeyY') { // só muda a chuva do momento; não grava por cima da configuração de clima
    if ((G.settings.clima ?? 'auto') !== 'auto') announce('🌦️ CLIMA FIXO', 'mude "Clima" para Automático nas configurações (O)', '#25f4ee');
    else { G.raining = !G.raining; announce(G.raining ? '🌧️ CHUVA LIGADA' : '☀️ CHUVA DESLIGADA', 'tecla Y liga e desliga', '#25f4ee'); }
  }
  if (code === 'KeyX') G.player.fireHook();
  if (code === 'KeyG') G.player.toggleRide();
  if (code === 'Enter') G.mp?.chatPrompt();
  // Shift+Q troca a qualidade (Q sozinho agora é empinar/descer, ver melhorias/teclas.js)
  if (code === 'KeyQ' && (G.keys.ShiftLeft || G.keys.ShiftRight)) {
    const S = G.settings; S.qualidade = QUALITY[(QUALITY.indexOf(S.qualidade) + 1) % QUALITY.length];
    import('./settings.js').then(m => m.saveSettings()); applyQuality();
    const NOME_Q = { baixo: 'BAIXO', medio: 'MÉDIO', alto: 'ALTO', ultra: 'ULTRA' };
    announce('🎨 Gráficos: ' + (NOME_Q[S.qualidade] || S.qualidade.toUpperCase()), 'Shift+Q troca • O abre as configurações', '#25f4ee');
  }
};
document.addEventListener('visibilitychange', () => { if (document.hidden && G.celular && G.started && !G.paused) pause(true); }); // [celular] app em segundo plano pausa
function pause(on) {
  G.paused = on; document.getElementById('pause').classList.toggle('show', on && G.started);
  if (on) { closeWheel(); if (G.started) G.pausaAbrir?.(); document.exitPointerLock?.(); engineSound(false); } // [battle] roda de armas fecha (e solta a câmera lenta) ao pausar • abas começam em JOGO
}
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G.started && !G.paused && !G.shopOpen && !G.mapOpen && !G.chatOpen && !renascer) pause(true); }); // [battle] na escolha ao renascer o mouse fica solto sem pausar
document.getElementById('play').onclick = start;
try { const n = localStorage.getItem('pm_nome'); if (n) document.getElementById('mpName').value = n; } catch {}
document.getElementById('mpName')?.addEventListener('keydown', e => e.stopPropagation());
document.getElementById('resume').onclick = start;
// ---------- menu de configurações ----------
function onSetting(k) {
  if (k === 'personagem' || k === 'prediosReais') { setTimeout(() => location.reload(), 300); return; }
  if (k === 'qualidade' || k === 'sombras' || k === 'resolucaoAuto' || k === '*') { if (k === 'resolucaoAuto') G.dynScale = 1; applyQuality(); }
  else applyLook();
  applyVolumes();
  document.getElementById('legend').style.display = G.settings.mostrarPresentes ? '' : 'none';
  document.getElementById('minimap').style.display = G.settings.mostrarMinimapa ? '' : 'none';
  document.getElementById('fps').style.display = G.settings.mostrarFps ? '' : 'none';
}
function openSettings() { pause(true); document.getElementById('pause').classList.remove('show'); buildSettingsMenu(onSetting); document.getElementById('settings').classList.add('show'); }
G.closeSettings = () => { document.getElementById('settings').classList.remove('show'); if (G.started) start(); };
document.getElementById('openSettings').onclick = openSettings;
document.getElementById('openSettings2').onclick = () => { buildSettingsMenu(onSetting); document.getElementById('settings').classList.add('show'); };
onSetting('');
function start() {
  if (!G.mp) initOnline(document.getElementById('mpName')?.value);
  G.started = true; G.paused = false;
  document.getElementById('title').classList.add('hide'); document.getElementById('pause').classList.remove('show');
  if (!renascer?.pronto) document.querySelector('#game canvas').requestPointerLock?.(); setVolume(G.muted ? 0 : 0.5); // [battle] escolhendo onde renascer: mouse fica solto
}

// ---------- loop ----------
let last = performance.now(), popT = 0, wantedT = 0, frame = 0, fpsT = 0, fpsN = 0;
// [melhorias] simulação em passos de no máximo 1/50 s: carro, pulo e tiro se comportam igual com 30 ou 144 FPS
function stepWorld(h) {
  G.t += h; G.dt = h;
  for (const c of G.cars) c.update(h); // [battle] carros primeiro: o jogador/câmera leem a posição já atualizada (antes o carro tremia)
  G.player.update(h);
  updateProjectiles(h);
}
// [estabilidade] se qualquer parte do jogo der erro num quadro, o jogo segue rodando (antes um erro congelava tudo)
let errosLoop = 0, errosT = 0;
function loop(now) {
  try { loopQuadro(now); }
  catch (e) {
    if (now - errosT > 3000) { errosT = now; errosLoop = 0; } if (errosLoop++ < 2) console.error('[jogo] erro no quadro (o jogo continua):', e); last = now;
    try { render(); } catch {} // [battle] mesmo com erro, desenha o quadro (antes a tela congelava)
  }
  requestAnimationFrame(loop);
}
function loopQuadro(now) {
  const rawDt = Math.min(0.1, (now - last) / 1000); last = now; // [melhorias] antes 0.05: abaixo de 20 FPS o jogo ficava em câmera lenta
  const dt = rawDt * (G.slowmo || 1);
  if (!G.paused) dynamicResolution(rawDt);
  pollGamepad(rawDt);
  if (wheelMouse(G.mouse.dx, G.mouse.dy)) G.mouse.dx = G.mouse.dy = 0;
  if (G.mapOpen) drawBigMap();
  if (!G.paused && !G.mapOpen) {
    const steps = Math.min(4, Math.max(1, Math.ceil(dt * 50 - 1e-6))), h = dt / steps;
    for (let s = 0; s < steps; s++) stepWorld(h);
    G.dt = dt;
    for (const a of G.actors) a.update(dt); // [battle] pessoas/bichos 1x por quadro (antes até 4x: com FPS baixo ficava ainda mais pesado)
    updateSky(dt);
    updateOnline(dt);
    updateEffects(dt);
    // itens
    const pp = G.player.inCar ? G.player.inCar.pos : G.player.pos;
    updateCash(dt);
    updateInteriors(dt);
    regen(dt);
    for (let i = G.pickups.length - 1; i >= 0; i--) {
      const k = G.pickups[i]; k.t += dt; k.m.rotation.y += dt * 2; k.m.position.y = 1 + Math.sin(k.t * 3) * 0.2;
      if (!G.player.dead && Math.hypot(k.x - pp.x, k.z - pp.z) < (G.player.inCar ? 3.2 : 1.6)) { collect(k); G.scene.remove(k.g); G.pickups.splice(i, 1); }
      else if (k.t > 120) { G.scene.remove(k.g); G.pickups.splice(i, 1); }
    }
    // estrelas baixam se o jogador ficar na moita
    G.wantedTimer += dt;
    // não baixa enquanto um policial hostil está a 60 m ou uma viatura a 80 m (checa 2x por segundo)
    if (G.wanted > 0 && (G._wChkT = (G._wChkT || 0) - dt) <= 0) {
      G._wChkT = 0.5;
      const cerco = G.actors.some(a => a.kind === 'policia' && !a.dead && Math.hypot(a.pos.x - pp.x, a.pos.z - pp.z) < 60) || G.cars.some(c => c.chase && !c.wreck && Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) < 80);
      if (cerco) G.wantedTimer = 0;
    }
    if (G.wanted > 0 && G.wantedTimer > 25) { G.wanted = Math.max(0, Math.ceil(G.wanted) - 1); G.wantedTimer = 0; if (G.wanted === 0) feed('✅ A polícia desistiu de você', 'help'); }
    if ((popT -= dt) <= 0) { popT = 0.25; populate(); }
    G.nearCar = !G.player.inCar && !G.interior && nearestCar(G.player.pos, 2.8);
    const door = G.nearDoor?.();
    showHelp(G.shopOpen ? '' : door ? door.help : G.player.inCar?.heli ? '🚁 <kbd>Espaço</kbd> sobe • <kbd>Shift</kbd> desce • <kbd>W</kbd>/<kbd>S</kbd> frente/trás • <kbd>A</kbd>/<kbd>D</kbd> gira • <kbd>F</kbd> sai' : G.nearCar ? (G.nearCar.heli ? 'Aperte <kbd>F</kbd> para pilotar o <b>helicóptero</b>.' : 'Aperte <kbd>F</kbd> para entrar no veículo.') : G.player.inCar && Math.abs(G.player.inCar.speed) < 2 && !G.tipCar ? 'Aperte <kbd>F</kbd> para sair • <kbd>C</kbd> câmera interna' : '');
    // chuva
    updateRain(dt);
    updateHud(dt);
  }
  G.world.update?.(G.dt || 0.016, G.camera.position);
  updateCarLights();
  updateAmbience();
  if (G.renderer.shadowMap.enabled && (frame++ % preset().shadowEvery === 0)) G.renderer.shadowMap.needsUpdate = true;
  render();
  fpsN++; fpsT += dt; if (fpsT >= 0.5) { document.getElementById('fps').textContent = Math.round(fpsN / fpsT) + ' FPS'; fpsN = 0; fpsT = 0; }
}
// ---------- vida regenera até 50% depois de 6 s sem levar dano ----------
function regen(dt) { const P = G.player; if (!P.dead && P.hp < 50 && G.t - (G.lastHurt || -99) > 6) P.hp = Math.min(50, P.hp + dt * 4); }
// ---------- chuva ----------
let rain;
function updateRain(dt) {
  if (G.raining && !rain) {
    const n = G.celular ? 800 : 2500, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(-60, 60); pos[i * 3 + 1] = rand(0, 40); pos[i * 3 + 2] = rand(-60, 60); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xaaccff, size: 0.12, transparent: true, opacity: 0.7 })); G.scene.add(rain);
  }
  if (!G.raining && rain) { G.scene.remove(rain); rain.geometry.dispose(); rain.material.dispose(); rain = null; } // [battle] libera ao parar
  if (rain) {
    const p = G.camera.position, a = rain.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { let y = a.getY(i) - 45 * dt; if (y < 0) y += 40; a.setY(i, y); }
    a.needsUpdate = true; rain.position.set(p.x, 0, p.z);
  }
}
G.camera.position.set(W.spawn.x, 8, W.spawn.z + 10);
requestAnimationFrame(loop);
window.G = G; // para testes no console
{ const b = document.getElementById('play'); if (b) b.textContent = 'JOGAR'; } // agora sim: clicar já começa
window.__kick = () => requestAnimationFrame(loop); // testes: reinicia o loop quando o navegador pausa a aba
