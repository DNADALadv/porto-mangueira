// [battle] CAIXAS ELETRÔNICOS "BANCO 24 HORAS" nas fachadas (banco, mercadinhos, farmácias, lanchonetes).
// A pé, encoste no caixa e aperte E: planta uma bomba (5 s apitando — corra!), o caixa explode e espalha R$ 0,9-2,4 mil
// no chão; alarme e 2 estrelas. Granada/explosão encostada no caixa também arromba. O caixa é trocado 10 min depois.
// Visual feito por código (caixa de metal, tela com textura de canvas, placa luminosa) — 3 malhas instanciadas no total.
// Console: G.caixas.lista() • G.caixas.marcar() (caixa mais perto no radar) • G.caixas.ir()
import { G, THREE, rand, randInt, sfx, makeLabel } from '../engine.js';
import { addCollider } from '../world.js';
import { explode } from '../weapons.js';
import { feed, announce } from '../hud.js';
import { onFrame, bus, FX, rnd } from './fx.js';
import { aoIniciar } from './lojas.js';
import { bip, chao } from './trabalhos.js';

const BOMBA_S = 5, RECARGA = 600;
const caixas = []; let IM = null;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();

function texTela() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#c62828'; x.fillRect(0, 0, 128, 256);
  x.fillStyle = '#fff'; x.font = '900 22px Arial Black, Arial'; x.textAlign = 'center'; x.fillText('BANCO', 64, 32); x.fillText('24 HORAS', 64, 56);
  x.fillStyle = '#0d1b2a'; x.fillRect(14, 74, 100, 70); x.fillStyle = '#4fc3f7'; x.font = '700 13px Arial'; x.fillText('SAQUE', 64, 100); x.fillText('DEPÓSITO', 64, 120);
  x.fillStyle = '#222'; x.fillRect(24, 160, 80, 56); x.fillStyle = '#bbb'; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) x.fillRect(30 + i * 25, 164 + j * 13, 18, 9);
  x.fillStyle = '#111'; x.fillRect(34, 228, 60, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function montar(lista) {
  const n = lista.length; if (!n) return;
  const corpo = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 1.75, 0.55).translate(0, 0.875, 0), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.4 }), n);
  const t = texTela();
  const tela = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 1.4).translate(0, 0.95, 0.281), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.4 }), n);
  const placa = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.22, 0.58).translate(0, 1.86, 0), new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2020, emissiveIntensity: 0.8 }), n);
  IM = { corpo, tela, placa };
  for (const o of [corpo, tela, placa]) { o.castShadow = true; o.receiveShadow = true; G.scene.add(o); }
  lista.forEach((c, i) => { c.i = i; desenhar(c); addCollider({ x0: c.x - 0.5, z0: c.z - 0.5, x1: c.x + 0.5, z1: c.z + 0.5, h: 1.9, caixa24h: true }); });
}
function desenhar(c) {
  const quebrado = !!c.quebradoEm;
  _p.set(c.x, c.y, c.z); _q.setFromEuler(_e.set(quebrado ? -0.18 : 0, c.rot, quebrado ? 0.08 : 0)); _s.set(1, 1, 1);
  IM.corpo.setMatrixAt(c.i, _m.compose(_p, _q, _s)); IM.corpo.setColorAt(c.i, new THREE.Color(quebrado ? 0x2a2a2a : 0xffffff));
  _s.setScalar(quebrado ? 0 : 1);
  IM.tela.setMatrixAt(c.i, _m.compose(_p, _q, _s)); IM.placa.setMatrixAt(c.i, _m.compose(_p, _q, _s));
  for (const o of Object.values(IM)) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; o.computeBoundingSphere(); }
}

// ---------------------------------------------------------------- onde ficam: ao lado das portas das lojas, espalhados
aoIniciar(() => {
  const W = G.world, max = G.celular || G.leve ? 8 : 14;
  const tipos = ['banco', 'loja', 'farmacia', 'lanchonete', 'roupas'];
  const portas = (W.doors || []).filter(d => tipos.includes(d.type)).sort((a, b) => (a.type === 'banco' ? -1 : 0) - (b.type === 'banco' ? -1 : 0));
  for (const d of portas) {
    if (caixas.length >= max) break;
    if (caixas.some(c => Math.hypot(c.x - d.x, c.z - d.z) < 140) && d.type !== 'banco') continue;
    const wx = d.x - d.nx * 1.3, wz = d.z - d.nz * 1.3, tx = d.nz, tz = -d.nx, lado = d.type === 'banco' ? 4.3 : 2.7;
    const x = wx + d.nx * 0.35 + tx * lado, z = wz + d.nz * 0.35 + tz * lado;
    caixas.push({ x, z, y: chao(x, z), rot: Math.atan2(d.nx, d.nz), nx: d.nx, nz: d.nz, nome: d.name, quebradoEm: 0 });
  }
  montar(caixas);
  console.log('[caixas]', caixas.length, 'caixas eletrônicos');
}, 3);

// ---------------------------------------------------------------- bomba e explosão
let bomba = null;
function plantar(c) {
  if (bomba || c.quebradoEm) return;
  const g = new THREE.Group();
  const corpo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 0.8 }));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff0000 })); led.position.set(0.09, 0.05, 0.045);
  g.add(corpo, led); g.position.set(c.x + c.nx * 0.33, c.y + 1.1, c.z + c.nz * 0.33); g.rotation.y = c.rot; G.scene.add(g);
  const lbl = makeLabel('💣 5', '#ff3b30', 'rgba(0,0,0,.7)', 1); lbl.position.y = 0.6; g.add(lbl);
  bomba = { c, g, led, lbl, t: BOMBA_S, bipT: 0, n: 5 };
  sfx.click(); sfx.alarm?.();
  const s = Math.ceil((G.wanted || 0) - 0.001); if (s < 1) G.addWanted?.(1);
  announce('💣 BOMBA PLANTADA!', `SAIA DE PERTO! ${BOMBA_S} s`, '#ff3b30');
  feed('💣 O streamer plantou uma bomba num <b>caixa eletrônico</b>!', 'sab');
}
function estourar(c, porBomba) {
  if (c.quebradoEm) return;
  c.quebradoEm = G.t; desenhar(c);
  const pos = new THREE.Vector3(c.x + c.nx * 0.6, c.y + 1, c.z + c.nz * 0.6);
  if (porBomba) explode(pos, 5, 90, G.player);
  FX.explosion(pos, 0.8);
  const total = randInt(9, 24) * 100, n = 6;
  for (let i = 0; i < n; i++) G.dropCash?.(c.x + c.nx * rand(1.5, 4) + rand(-1.5, 1.5), c.z + c.nz * rand(1.5, 4) + rand(-1.5, 1.5), Math.round(total / n));
  const s = Math.ceil((G.wanted || 0) - 0.001); if (s < 2) G.addWanted?.(2 - s);
  announce('💸 CAIXA ESTOURADO!', `R$ ${total.toLocaleString('pt-BR')} voando — pegue e fuja!`, '#30d158');
  feed(`💸 O streamer explodiu o caixa eletrônico${c.nome ? ' do <b>' + c.nome + '</b>' : ''}: <b>R$ ${total.toLocaleString('pt-BR')}</b> no chão!`, 'legend');
}
bus.on('blast', b => { if (!b?.pos || bomba) return; for (const c of caixas) if (!c.quebradoEm && Math.hypot(b.pos.x - c.x, b.pos.z - c.z) < 3) estourar(c, false); });

onFrame(dt => {
  if (!IM) return;
  if (bomba) {
    const B = bomba; B.t -= dt; B.bipT -= dt;
    const ritmo = Math.max(0.12, B.t / BOMBA_S * 0.8);
    if (B.bipT <= 0) { B.bipT = ritmo; bip(B.t < 1.2 ? 1600 : 1200, 0.06, 'square', 0.07); B.led.visible = true; } else if (B.bipT < ritmo / 2) B.led.visible = false;
    const n = Math.ceil(B.t); if (n !== B.n && n >= 0) { B.n = n; B.g.remove(B.lbl); B.lbl = makeLabel('💣 ' + n, '#ff3b30', 'rgba(0,0,0,.7)', 1); B.lbl.position.y = 0.6; B.g.add(B.lbl); }
    if (B.t <= 0) { G.scene.remove(B.g); bomba = null; estourar(B.c, true); }
  }
  // fumaça dos caixas estourados e troca depois de 10 min (com o jogador longe)
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos;
  for (const c of caixas) {
    if (!c.quebradoEm) continue;
    const d = Math.hypot(pp.x - c.x, pp.z - c.z);
    if (G.t - c.quebradoEm < 40 && d < 90 && Math.random() < dt * 5) FX.smoke({ pos: new THREE.Vector3(c.x, c.y + 1.4, c.z), vel: new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.8, 1.4), rnd(-0.2, 0.2)), color: 0x222222, endColor: 0x666666, size: 0.3, endSize: 1.6, life: 2.2, alpha: 0.5, lift: 0.4 });
    if (G.t - c.quebradoEm > RECARGA && d > 80) { c.quebradoEm = 0; desenhar(c); }
  }
});

// ---------------------------------------------------------------- tecla E
function perto() {
  const P = G.player; if (!IM || P.inCar || G.interior || P.dead) return null;
  for (const c of caixas) {
    if (Math.hypot(P.pos.x - (c.x + c.nx * 0.8), P.pos.z - (c.z + c.nz * 0.8)) > 1.6) continue;
    if (bomba) return bomba.c === c ? { help: `💣 <b>SAIA DE PERTO!</b> ${Math.ceil(bomba.t)} s` } : null;
    if (c.quebradoEm) return { help: '🏧 Caixa eletrônico destruído. Trocam em alguns minutos.' };
    return { help: '🏧 Aperte <kbd>E</kbd> para <b>EXPLODIR O CAIXA ELETRÔNICO</b> 💣<br><small>5 s para correr • 2 estrelas</small>', act: () => plantar(c) };
  }
  return null;
}
onFrame(() => {
  if (G.nearDoor && !G._caixasEmbrulhou) { G._caixasEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => perto() || prev(); }
});

const maisPerto = () => { const P = G.player, p = P.inCar ? P.inCar.pos : P.pos; return caixas.filter(c => !c.quebradoEm).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; };
G.caixas = {
  lista: () => caixas.map(c => ({ x: Math.round(c.x), z: Math.round(c.z), nome: c.nome, quebrado: !!c.quebradoEm })),
  marcar() { const c = maisPerto(); if (c) G.waypoint = { x: c.x + c.nx * 2, z: c.z + c.nz * 2, name: 'Caixa 24h' }; },
  ir() { const c = maisPerto(); if (c && !G.player.inCar) G.player.pos.set(c.x + c.nx * 1.2, G.player.pos.y, c.z + c.nz * 1.2); },
};
