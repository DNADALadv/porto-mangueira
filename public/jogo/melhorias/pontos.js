// [battle] PONTOS DE MUNIÇÃO E KIT MÉDICO pela cidade (do PickupPoint.cs / AmmoPickup.cs da Unity).
// Poucos e fixos: caixa de munição na porta das lojas de armas e da delegacia (+ 1-2 mercadinhos longe), kit médico
// na frente do hospital e das farmácias. Aperte E perto (no celular o botão ✋ E acende). Depois de pego, o ponto
// fica vazio (⏳) e volta sozinho: munição em 90 s, kit médico em 2 min.
// Console: G.pontos.lista() • G.pontos.ir(i) • G.pontos.encher()
import { G, THREE, sfx, makeLabel } from '../engine.js';
import { collideCircle, freePointNear } from '../world.js';
import { WEAPONS } from '../weapons.js';
import { announce } from '../hud.js';
import { onFrame } from './fx.js';
import { aoIniciar } from './lojas.js';
import { chao } from './trabalhos.js';

const VOLTA = { municao: 90, kit: 120 };
const MAX = { municao: 5, kit: 4 };
const RAIO = 1.7;
const pontos = [];

// ---------------------------------------------------------------- visual (geometrias e materiais compartilhados)
let GEO = null;
function geos() {
  if (GEO) return GEO;
  GEO = {
    caixa: new THREE.BoxGeometry(0.75, 0.42, 0.45), faixa: new THREE.BoxGeometry(0.77, 0.08, 0.47),
    kit: new THREE.BoxGeometry(0.6, 0.42, 0.3), cruzH: new THREE.BoxGeometry(0.3, 0.09, 0.02), cruzV: new THREE.BoxGeometry(0.09, 0.3, 0.02),
    anel: new THREE.RingGeometry(0.55, 0.75, 28).rotateX(-Math.PI / 2), base: new THREE.CylinderGeometry(0.5, 0.6, 0.18, 16),
    mCaixa: new THREE.MeshStandardMaterial({ color: 0x4b5a2a, roughness: 0.7 }), mFaixa: new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0x5a4a00, roughness: 0.5 }),
    mKit: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 }), mCruz: new THREE.MeshStandardMaterial({ color: 0xe02020, emissive: 0x500000 }),
    mBase: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.8 }),
    mAnelA: new THREE.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: 0.75, depthWrite: false }),
    mAnelK: new THREE.MeshBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0.75, depthWrite: false }),
    mAnelVazio: new THREE.MeshBasicMaterial({ color: 0x777777, transparent: true, opacity: 0.35, depthWrite: false }),
  };
  return GEO;
}
function montar(p) {
  const g = geos(), root = new THREE.Group(), item = new THREE.Group();
  if (p.tipo === 'municao') {
    const c = new THREE.Mesh(g.caixa, g.mCaixa), f = new THREE.Mesh(g.faixa, g.mFaixa); c.castShadow = true; item.add(c, f);
  } else {
    const k = new THREE.Mesh(g.kit, g.mKit); k.castShadow = true; item.add(k);
    for (const s of [1, -1]) { const h = new THREE.Mesh(g.cruzH, g.mCruz), v = new THREE.Mesh(g.cruzV, g.mCruz); h.position.z = v.position.z = s * 0.16; item.add(h, v); }
  }
  item.position.y = 0.75;
  const base = new THREE.Mesh(g.base, g.mBase); base.position.y = 0.09; base.receiveShadow = true;
  const anel = new THREE.Mesh(g.anel, p.tipo === 'municao' ? g.mAnelA : g.mAnelK); anel.position.y = 0.2;
  root.add(base, anel, item);
  root.position.set(p.x, p.y, p.z); G.scene.add(root);
  Object.assign(p, { root, item, anel });
  rotulo(p);
}
function rotulo(p) {
  if (p.lbl) p.root.remove(p.lbl);
  const cheio = !p.vazioEm, nome = p.tipo === 'municao' ? 'MUNIÇÃO' : 'KIT MÉDICO';
  p.lbl = makeLabel(cheio ? (p.tipo === 'municao' ? '📦 ' : '❤️ ') + nome : '⏳ ' + nome, cheio ? '#fff' : '#999', 'rgba(0,0,0,.55)', 0.7);
  p.lbl.position.y = 1.8; p.root.add(p.lbl);
  p.item.visible = cheio; p.anel.material = cheio ? (p.tipo === 'municao' ? GEO.mAnelA : GEO.mAnelK) : GEO.mAnelVazio;
}

// ---------------------------------------------------------------- onde ficam
function aoLadoDaPorta(d) { // na calçada, 3 m para o lado oposto ao do caixa eletrônico (caixas.js usa o outro lado)
  const tx = d.nz, tz = -d.nx, q = { x: d.x - tx * 3 + d.nx * 0.4, z: d.z - tz * 3 + d.nz * 0.4 };
  collideCircle(q, 0.7, 0.1, true); return q;
}
function longe(q, min = 60) { return pontos.every(p => Math.hypot(p.x - q.x, p.z - q.z) > min); }
function add(tipo, q) {
  if (!q || pontos.filter(p => p.tipo === tipo).length >= MAX[tipo] || !longe(q, 25)) return;
  const p = { tipo, x: q.x, z: q.z, y: chao(q.x, q.z), vazioEm: 0 }; pontos.push(p); montar(p);
}
aoIniciar(() => {
  const W = G.world, portas = W.doors || [];
  // kits: hospital + farmácias
  if (W.hospital) add('kit', freePointNear(W.hospital, 4, 8));
  for (const d of portas.filter(d => d.type === 'farmacia')) add('kit', aoLadoDaPorta(d));
  // munição: lojas de armas + delegacia
  for (const d of portas.filter(d => d.type === 'armas')) add('municao', aoLadoDaPorta(d));
  if (W.policia) add('municao', freePointNear(W.policia, 4, 8));
  // completa com mercadinhos bem espalhados
  for (const d of portas.filter(d => d.type === 'loja')) {
    if (pontos.filter(p => p.tipo === 'municao').length >= MAX.municao) break;
    const q = aoLadoDaPorta(d); if (longe(q, 260)) add('municao', q);
  }
  for (const d of portas.filter(d => d.type === 'loja' || d.type === 'lanchonete')) {
    if (pontos.filter(p => p.tipo === 'kit').length >= MAX.kit) break;
    const q = aoLadoDaPorta(d); if (longe(q, 260)) add('kit', q);
  }
  console.log('[pontos]', pontos.length, 'pontos de munição/kit médico');
}, 4);

// ---------------------------------------------------------------- pegar
const ARREMESSO = new Set(['granada', 'flashbang']);
function armasDeFogo() { const P = G.player; return Object.keys(P.weapons).filter(w => WEAPONS[w] && !WEAPONS[w].melee && !ARREMESSO.has(w) && P.weapons[w] !== Infinity && P.has(w)); }
function pegar(p) {
  const P = G.player;
  if (p.tipo === 'kit') {
    P.hp = 100; announce('❤️ KIT MÉDICO', 'vida cheia • volta em 2 min', '#ff4d5e');
  } else {
    const ws = armasDeFogo(); if (!ws.length) return;
    for (const w of ws) { const W = WEAPONS[w]; P.weapons[w] += w === 'lanca' ? 2 : w === 'minigun' ? 100 : Math.max(6, (W.mag || 10) * (w === 'pistola' ? 2 : 1)); }
    announce('📦 MUNIÇÃO', `+1 pente para ${ws.length > 1 ? 'suas armas' : WEAPONS[ws[0]].name} • volta em 90 s`, '#ffd60a');
  }
  sfx.pickup?.();
  p.vazioEm = G.t; rotulo(p);
}
function pertoDe() {
  const P = G.player; if (!P || P.dead || P.inCar || G.interior) return null;
  for (const p of pontos) if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < RAIO) return p;
  return null;
}
function perto() {
  const p = pertoDe(); if (!p) return null;
  const nome = p.tipo === 'municao' ? '📦 <b>munição</b>' : '❤️ <b>kit médico</b>';
  if (p.vazioEm) return { help: `${nome}: vazio • volta em ${Math.max(1, Math.ceil(VOLTA[p.tipo] - (G.t - p.vazioEm)))} s` };
  if (p.tipo === 'kit' && G.player.hp >= 100) return { help: `${nome}: sua vida já está cheia.` };
  if (p.tipo === 'municao' && !armasDeFogo().length) return { help: `${nome}: você não tem arma de fogo.` };
  return { help: `Aperte <kbd>E</kbd> para pegar ${nome}.`, act: () => pegar(p) };
}
onFrame(() => {
  if (G.nearDoor && !G._pontosEmbrulhou) { G._pontosEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => perto() || prev(); }
});

// ---------------------------------------------------------------- animação e volta
onFrame(dt => {
  if (!pontos.length || G.interior) return;
  const c = G.camera.position;
  for (const p of pontos) {
    if (p.vazioEm && G.t - p.vazioEm >= VOLTA[p.tipo]) { p.vazioEm = 0; rotulo(p); }
    const longeDemais = Math.abs(p.x - c.x) > 160 || Math.abs(p.z - c.z) > 160;
    p.root.visible = !longeDemais; if (longeDemais || p.vazioEm) continue;
    p.item.rotation.y += dt * 1.6; p.item.position.y = 0.75 + Math.sin(G.t * 2.5 + p.x) * 0.08;
  }
});

G.pontos = {
  lista: () => pontos.map((p, i) => ({ i, tipo: p.tipo, x: Math.round(p.x), z: Math.round(p.z), vazio: !!p.vazioEm })),
  ir(i = 0) { const p = pontos[i]; if (p && !G.player.inCar) G.player.pos.set(p.x + 2, p.y, p.z); },
  encher() { for (const p of pontos) { p.vazioEm = 0; rotulo(p); } },
};
