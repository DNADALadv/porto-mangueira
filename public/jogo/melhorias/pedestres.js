// Battle Boys — PEDESTRES MAKEHUMAN do projeto da Unity (MakeHuman, CC0; roupas e cabelos da comunidade, CC0/CC BY — créditos em assets/unity/LICENCAS.txt).
// Pessoas de verdade (pele, roupa, cabelo) no lugar dos bonecos genéricos da rua. Usam as mesmas animações do herói,
// convertidas para o esqueleto delas (os nomes dos ossos são iguais). Carregam em segundo plano: até chegarem,
// a rua continua com os modelos antigos. A polícia usa a policial.
import { G, THREE, ASSETS, loadGLTF, SkeletonUtils } from '../engine.js';
import { spawnActor } from '../actors.js';
import { retargetarPara } from '../heroi.js';
import { HAND_ROLL, HAND_OFF } from '../models.js';
import { onFrame } from './fx.js';
import { preset } from '../settings.js';

// (enfermeira e idoso ficaram de fora: usam um coque e uma boina com licença AGPL3, que não serve para jogo)
const CIVIS = ['ped_h_casual', 'ped_h_moletom', 'ped_h_polo', 'ped_h_social', 'ped_h_terno',
  'ped_m_casual', 'ped_m_elegante', 'ped_m_jeans', 'ped_m_sueter', 'ped_m_tailleur'];
// banhistas (só na praia). praia_m1 ficou de fora: o top dela é AGPL3 e sem ele ficaria sem roupa;
// a praia_m2 vem sem as sandálias (também AGPL3) — descalça na areia
const PRAIA = ['praia_h1', 'praia_h2', 'praia_m2'];
const TODOS = [...CIVIS, 'policial', ...PRAIA];
const ALTURA = { mulher: 1.66, homem: 1.78 };
const pronto = {}, info = {};
let cota = 1; // todos os civis novos viram pessoa real: medido, são mais leves que os bonecos antigos (113 mil x 878 mil triângulos para 18 pessoas)

function preparar(id) {
  const g = ASSETS.gltf['ped_' + id]; if (!g) return null;
  if (info[id]) return info[id];
  const sc = g.scene; sc.updateMatrixWorld(true);
  sc.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material?.name || '';
    if (/eyelash/i.test(n)) { o.visible = false; return; } // cílios: invisíveis de longe, economiza 1 desenho
    if (/hair|eyebrow|olhos/i.test(n) || o.material.alphaTest > 0 || o.material.transparent) { o.material.transparent = false; o.material.alphaTest = 0.5; o.material.depthWrite = true; }
    if (/hair|eyebrow/i.test(n)) o.material.side = THREE.DoubleSide;
    o.material.roughness = Math.max(0.55, o.material.roughness ?? 1); o.material.metalness = 0;
    // [desempenho] esfera de recorte calculada UMA vez na pose original (aumentada para caber andar/correr): as cópias herdam
    if (o.isSkinnedMesh) { try { o.computeBoundingSphere(); if (o.boundingSphere) o.boundingSphere.radius *= 1.6; } catch {} }
    else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  });
  const box = new THREE.Box3().setFromObject(sc), h = box.max.y - box.min.y;
  const mulher = /_m_|praia_m/.test(id);
  const clips = retargetarPara('ped_' + id, sc, ['Idle', 'Walk', 'Run'], true);
  info[id] = { escala: (mulher ? ALTURA.mulher : ALTURA.homem) / h, piso: box.min.y, clips, mulher };
  return info[id];
}

function construir(id) {
  const I = preparar(id); if (!I || !I.clips?.Walk) return null;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const model = SkeletonUtils.clone(ASSETS.gltf['ped_' + id].scene);
  model.scale.setScalar(I.escala); model.position.y = -I.piso * I.escala;
  const sombra = [], malhas = [];
  // [desempenho] antes nunca saía do desenho (frustumCulled = false): agora some fora da tela (esfera aumentada no preparar)
  model.traverse(o => { if (o.isMesh) { o.castShadow = false; malhas.push(o); if (/Corpo|roupa/i.test(o.material?.name || '')) sombra.push(o); o.receiveShadow = true; o.frustumCulled = !o.isSkinnedMesh || !!o.boundingSphere; } });
  body.add(model); model.updateMatrixWorld(true);
  const mixer = new THREE.AnimationMixer(model), actions = {};
  for (const [n, c] of Object.entries(I.clips)) actions[n] = mixer.clipAction(c);
  actions.Idle?.play(); mixer.update(Math.random() * 2);
  const bone = n => model.getObjectByName(n);
  const hand = bone('hand_r'), gun = new THREE.Group(); gun.visible = false;
  if (hand) {
    const ws = new THREE.Vector3(); hand.getWorldScale(ws);
    gun.scale.setScalar(1 / (ws.x || 1));
    gun.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HAND_ROLL));
    const k = 0.01 / (ws.x || 1);
    gun.position.set(HAND_OFF[0] * k, HAND_OFF[1] * k, HAND_OFF[2] * k);
    hand.add(gun);
  }
  const bones = { rArm: bone('upperarm_r'), rFore: bone('lowerarm_r'), rHand: hand, lArm: bone('upperarm_l'), lFore: bone('lowerarm_l') };
  const R = { root, body, parts: { gun }, bones, mixer, actions, current: 'Idle', height: I.mulher ? 1.66 : 1.8, biped: true, gltf: true, female: I.mulher, makehuman: id, sombra, malhas };
  if (!I.compilado) { I.compilado = true; G.precompilar?.(root); } // [desempenho] 1º de cada tipo: prepara o shader em paralelo
  vivos.add(R); return R;
}

// chamado pelo actors.js antes de criar um civil ou policial
G.buildPedestre = kind => {
  if (!ASSETS.gltf.heroi_anim) return null;
  try {
    if (kind === 'policia') return pronto.policial ? construir('policial') : null;
    if (praiaAgora) { const P = PRAIA.filter(id => pronto[id]); if (P.length) return construir(P[(Math.random() * P.length) | 0]); }
    const L = CIVIS.filter(id => pronto[id]); if (!L.length || Math.random() > cota) return null;
    return construir(L[(Math.random() * L.length) | 0]);
  } catch (e) { console.warn('[pedestres]', e); return null; }
};
G.pedestresCota = v => { cota = v; };

// ---------- praia: até 10 banhistas nas praças de areia da orla (última fileira de quarteirões, lado oeste) ----------
let praiaAgora = false, tPraia = 3;
const banhistas = new Set();
onFrame(dt => {
  if (!G.started || G.interior || (tPraia -= dt) > 0) return; tPraia = 1;
  if (!PRAIA.some(id => pronto[id])) return;
  for (const a of banhistas) if (a.dead || !G.actors.includes(a)) banhistas.delete(a);
  if (banhistas.size >= 10) return;
  const p = G.player.inCar ? G.player.inCar.pos : G.player.pos;
  const perto = (G.world?.blocks || []).filter(b => b.district === 'orla' && Math.hypot((b.x0 + b.x1) / 2 - p.x, (b.z0 + b.z1) / 2 - p.z) < 170);
  if (!perto.length) return;
  const b = perto[(Math.random() * perto.length) | 0], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, r = Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2 - 4;
  const x = cx + (Math.random() - 0.5) * 2 * r, z = cz + (Math.random() - 0.5) * 2 * r;
  if (Math.hypot(x - p.x, z - p.z) < 12) return; // não nasce na cara do jogador
  praiaAgora = true;
  let a = null; try { a = spawnActor('civil', x, z); } finally { praiaAgora = false; }
  if (!a) return;
  a.home = { x: cx, z: cz, r }; a.praia = true; a.goal = null; a.pace = 0.7; banhistas.add(a);
});

// sombra só de quem está perto da câmera (a sombra de pessoa longe quase não aparece e custa caro)
const vivos = new Set(); let tSom = 0;
onFrame(dt => {
  if ((tSom -= dt) > 0 || !G.camera) return; tSom = 0.5;
  const c = G.camera.position;
  // [desempenho] respeita a qualidade (sombraPessoas: 0 no baixo) e reaplica sempre: o main.js liga a sombra de TODAS as
  // malhas do ator perto do jogador; aqui só corpo/roupa projetam (cabelo, olhos etc. não)
  const lim = Math.min(35, preset().sombraPessoas || 0), lim2 = lim * lim;
  for (const m of vivos) {
    if (!m.root.parent) { vivos.delete(m); continue; }
    const perto = lim > 0 && m.root.position.distanceToSquared(c) < lim2;
    m._som = perto;
    for (const o of m.malhas || m.sombra) { const s = perto && m.sombra.includes(o); if (o.castShadow !== s) o.castShadow = s; }
  }
});

// carrega um por vez, depois que a cidade já está rodando; prepara (converte animação) logo que chega
let t0 = 14, fila = [...TODOS], ocupado = false;
onFrame(dt => {
  if (!G.started || ocupado || !fila.length) return;
  if ((t0 -= dt) > 0) return;
  const id = fila.shift(); ocupado = true;
  loadGLTF('ped_' + id, '/jogo/assets/unity/pedestres/' + id + '.glb').then(g => {
    if (g) { try { preparar(id); pronto[id] = true; } catch (e) { console.warn('[pedestres]', id, e); } }
    ocupado = false; t0 = 0.4;
  });
});
