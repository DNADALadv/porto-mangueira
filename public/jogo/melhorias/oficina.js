// Battle Boys — OFICINA (estilo GTA): entre de carro no galpão com a placa de neon, aperte E e:
// conserte (lataria, vidros, pneus, fogo), pinte, escolha o acabamento, vidro fumê, neon embaixo,
// motor (3 níveis), turbo, nitro (Shift andando), suspensão rebaixada e blindagem (pneu e vidro à prova de bala).
import { G, THREE, sfx } from '../engine.js';
import { Car, CAR_TYPES } from '../vehicles.js';
import { addCollider } from '../world.js';
import { addMoney, announce } from '../hud.js';
import { FX, onFrame } from './fx.js';

const SHOPS = []; // pode ter mais de uma; cada uma: { x, z, yaw, root }

// ---------------------------------------------------------------- textura da placa
function signTex(text, sub) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#0b0b10'; x.fillRect(0, 0, 1024, 256);
  x.strokeStyle = '#ff2d7a'; x.lineWidth = 10; x.shadowColor = '#ff2d7a'; x.shadowBlur = 30; x.strokeRect(14, 14, 996, 228);
  x.font = '900 120px "Segoe UI", Arial'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.shadowColor = '#25f4ee'; x.shadowBlur = 40;
  x.fillText(text, 512, 140);
  x.font = '700 46px "Segoe UI", Arial'; x.fillStyle = '#ffd60a'; x.shadowColor = '#ffd60a'; x.shadowBlur = 20; x.fillText(sub, 512, 210);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function floorTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#6d7075'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2500; i++) { const v = 90 + Math.random() * 40; x.fillStyle = `rgba(${v},${v},${v + 4},.25)`; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(20,20,20,.18)'; x.beginPath(); x.ellipse(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 50, 12 + Math.random() * 30, Math.random() * 3, 0, 7); x.fill(); } // manchas de óleo
  x.strokeStyle = '#f2c200'; x.lineWidth = 10; x.setLineDash([40, 26]); x.strokeRect(70, 40, 372, 440);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---------------------------------------------------------------- galpão
function build(cx, cz, yaw) {
  const root = new THREE.Group(); root.position.set(cx, 0, cz); root.rotation.y = yaw; G.scene.add(root);
  const W = 15, Dp = 16, H = 6.2; // largura, fundo, altura
  const wall = new THREE.MeshStandardMaterial({ color: 0x8b8f96, roughness: 0.85, metalness: 0.2 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.8 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.45, metalness: 0.4 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.5, metalness: 0.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const box = (w, h, d, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  // piso (frente aberta em +z local)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, Dp), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.35, metalness: 0.1 }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.04, 0); fl.receiveShadow = true; root.add(fl);
  box(W + 0.6, H, 0.4, wall, 0, H / 2, -Dp / 2);              // fundo
  box(0.4, H, Dp, wall, -W / 2, H / 2, 0); box(0.4, H, Dp, wall, W / 2, H / 2, 0); // laterais
  box(W + 0.8, 0.35, Dp + 0.6, steel, 0, H + 0.17, 0);          // teto
  box(W + 0.8, 1.1, 0.3, steel, 0, H - 0.55, Dp / 2);           // viga da frente
  // porta de enrolar recolhida + faixas zebradas
  box(W - 0.6, 0.5, 0.5, new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.4 }), 0, H - 1.3, Dp / 2 - 0.3);
  for (const s of [-1, 1]) box(0.25, H - 1.1, 0.25, yellow, s * (W / 2 - 0.25), (H - 1.1) / 2, Dp / 2 - 0.1);
  // placa de neon
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: signTex('OFICINA', 'CONSERTO • PINTURA • TUNING'), toneMapped: false }));
  sign.position.set(0, H + 1.5, Dp / 2 + 0.2); root.add(sign);
  box(9.3, 2.5, 0.2, steel, 0, H + 1.5, Dp / 2 + 0.05);
  // elevador hidráulico, armários de ferramentas, pneus empilhados, compressor, bancada
  for (const s of [-1, 1]) { box(0.35, 2.4, 0.35, red, s * 3.2, 1.2, -1.5); box(1.6, 0.12, 0.25, steel, s * 2.5, 0.35, -1.5); }
  for (let i = 0; i < 4; i++) { box(1.1, 1.05, 0.55, red, -W / 2 + 1.1 + i * 1.15, 0.52, -Dp / 2 + 0.55); box(1.1, 0.06, 0.55, steel, -W / 2 + 1.1 + i * 1.15, 1.08, -Dp / 2 + 0.55); }
  box(3.2, 0.95, 0.9, new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 }), W / 2 - 2, 0.48, -Dp / 2 + 0.7); // bancada
  const tire = new THREE.TorusGeometry(0.36, 0.16, 10, 20);
  for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) { const t = new THREE.Mesh(tire, rubber); t.rotation.x = Math.PI / 2; t.position.set(W / 2 - 0.8 - k * 0.9, 0.16 + j * 0.3, -2.5 - (k % 2) * 0.3); t.castShadow = true; root.add(t); }
  const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.2, 16), red); comp.rotation.z = Math.PI / 2; comp.position.set(W / 2 - 1, 0.45, 3.5); root.add(comp);
  // ferramentas na parede (painel perfurado)
  const peg = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.8), new THREE.MeshStandardMaterial({ color: 0x2d3e50, roughness: 0.8 })); peg.position.set(-W / 2 + 3, 2.4, -Dp / 2 + 0.22); root.add(peg);
  for (let i = 0; i < 12; i++) box(0.06, 0.4 + Math.random() * 0.4, 0.04, steel, -W / 2 + 0.9 + i * 0.37, 2.4 + Math.random() * 0.3, -Dp / 2 + 0.26);
  // luminárias (faixas de LED) + uma luz de verdade
  const led = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, toneMapped: false });
  for (const z of [-4, 0, 4]) { const l = new THREE.Mesh(new THREE.BoxGeometry(W - 3, 0.06, 0.25), led); l.position.set(0, H - 0.05, z); root.add(l); }
  const light = new THREE.PointLight(0xffffff, 40, 22, 1.6); light.position.set(0, H - 0.7, 0); root.add(light);
  const neon = new THREE.PointLight(0xff2d7a, 18, 14, 2); neon.position.set(0, H + 1.4, Dp / 2 + 1.5); root.add(neon);
  // paredes sólidas (carro e gente não atravessam)
  root.updateMatrixWorld(true);
  const wallBox = (lx0, lz0, lx1, lz1) => {
    const a = new THREE.Vector3(lx0, 0, lz0).applyMatrix4(root.matrixWorld), b = new THREE.Vector3(lx1, 0, lz1).applyMatrix4(root.matrixWorld);
    addCollider({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), h: H + 0.4 });
  };
  wallBox(-W / 2 - 0.3, -Dp / 2 - 0.2, W / 2 + 0.3, -Dp / 2 + 0.2);
  wallBox(-W / 2 - 0.2, -Dp / 2, -W / 2 + 0.2, Dp / 2); wallBox(W / 2 - 0.2, -Dp / 2, W / 2 + 0.2, Dp / 2);
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const shop = { x: cx, z: cz, yaw, root, light, neon, door: { x: cx + f.x * (Dp / 2 + 2), z: cz + f.z * (Dp / 2 + 2) } };
  SHOPS.push(shop);
  (G.world.doors ||= []).push({ type: 'oficina', name: '🔧 Oficina', x: shop.door.x, z: shop.door.z, oficina: true });
  return shop;
}

// procura um estacionamento (ou praça) perto do começo e põe a oficina virada para a rua
function place() {
  const W = G.world; if (!W?.blocks?.length) return false;
  const sp = W.spawn || { x: 0, z: 0 };
  const cand = W.blocks.filter(b => b.type === 'parking' || b.type === 'park').map(b => ({ b, d: Math.hypot((b.x0 + b.x1) / 2 - sp.x, (b.z0 + b.z1) / 2 - sp.z) })).filter(o => o.d > 30).sort((a, b) => (a.b.type === 'parking' ? 0 : 900) + a.d - ((b.b.type === 'parking' ? 0 : 900) + b.d));
  const picks = [cand[0]?.b, cand.find(o => o.d > 500 && o.b.type === cand[0]?.b.type)?.b].filter(Boolean); // uma perto do começo e outra do outro lado da cidade
  for (const b of picks) {
    const cx = (b.x0 + b.x1) / 2 + 10.5, z1 = b.z1; // fora do eixo do poste do meio da calçada
    build(cx, z1 - 9.5, 0);
    // tira as vagas de estacionamento que ficavam embaixo do galpão
    W.parking = (W.parking || []).filter(s => !(Math.abs(s.x - cx) < 10 && s.z > z1 - 19 && s.z < z1 + 1));
    for (const c of G.cars) if (c.parkSpot && Math.abs(c.pos.x - cx) < 10 && c.pos.z > z1 - 19 && c.pos.z < z1 + 1 && c.driver !== 'player') c.pos.z = z1 + 30;
  }
  return true;
}

// ---------------------------------------------------------------- tuning
const PAINTS = [['Vermelho', 0xc8102e], ['Preto', 0x0c0c0e], ['Branco', 0xf2f2f2], ['Prata', 0xb8bcc2], ['Azul', 0x1f5fd8], ['Amarelo', 0xf2b705], ['Verde', 0x1f8a3c], ['Laranja', 0xff6a00], ['Roxo', 0x6a2bc8], ['Rosa', 0xff4fa3], ['Ciano', 0x18c6d8], ['Grafite', 0x3b3f45]];
const NEONS = [['Rosa', 0xff2d7a], ['Ciano', 0x25f4ee], ['Verde', 0x39ff14], ['Roxo', 0x9d4dff], ['Amarelo', 0xffd60a], ['Branco', 0xffffff]];
const tuneOf = c => (c._tune ||= { motor: 0, turbo: false, nitro: 0, rebaixado: false, blindado: false, fume: false, neon: null, acab: 'brilho' });
function applyTune(c) {
  const t = tuneOf(c), base = CAR_TYPES[c.type]; if (!base) return;
  const mot = [1, 1.1, 1.2, 1.32][t.motor];
  c.T = { ...base, max: base.max * mot * (t.turbo ? 1.07 : 1), accel: base.accel * mot * (t.turbo ? 1.3 : 1) };
  const hpK = c.hp / c.maxHp; c.maxHp = base.hp * (t.blindado ? 2 : 1); c.hp = c.maxHp * hpK;
  const d = G.danoPecas?.(c);
  if (d) {
    if (d.body) d.body.position.y = d.baseY - (t.rebaixado ? 0.07 : 0);
    if (t.fume && !c._fumeDone) { c._fumeDone = true; for (const g of d.glass) { g.o.material = g.o.material.clone(); g.o.material.color?.multiplyScalar(0.25); if (g.o.material.transparent) g.o.material.opacity = Math.max(g.o.material.opacity, 0.9); } }
  }
  const P = c.model.userData.paint;
  if (P) {
    const a = { brilho: [0.45, 0.28, 1], fosco: [0.1, 0.85, 0], metal: [0.9, 0.18, 1], cromo: [1, 0.04, 1] }[t.acab] || [0.45, 0.28, 1];
    P.metalness = a[0]; P.roughness = a[1]; if ('clearcoat' in P) P.clearcoat = a[2]; P.needsUpdate = true;
  }
  // neon embaixo do carro
  if (t.neon != null) {
    if (!c._neon) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 6, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -8 }));
      m.scale.set(c.T.w * 2.2, 1, c.T.l * 1.5); m.position.y = 0.05; m.renderOrder = 4; c.model.add(m); c._neon = m;
    }
    c._neon.material.color.set(t.neon); c._neon.visible = true;
  } else if (c._neon) c._neon.visible = false;
}
function setPaint(c, hex) { const u = c.model.userData; u.paint?.color.set(hex); u.paintLo?.color.set(hex); u.paintHex = hex; }

// nitro: Shift com o carro andando (cargas compradas na oficina)
const _upd = Car.prototype.update;
Car.prototype.update = function (dt) {
  _upd.call(this, dt);
  const t = this._tune; if (!t || this.wreck || this.driver !== 'player') return;
  const k = G.keys || {};
  if (t.nitro > 0 && (k.ShiftLeft || k.ShiftRight) && this.speed > 8 && !(this._nitroUntil > G.t)) {
    t.nitro--; this._nitroUntil = G.t + 2.6; this.boost = Math.max(this.boost || 0, G.t + 2.6); // [battle] não encurta a aditivada do posto (90 s)
    announce('🔥 NITRO', `${t.nitro} carga${t.nitro === 1 ? '' : 's'} restante${t.nitro === 1 ? '' : 's'}`, '#25f4ee');
  }
  if (this._nitroUntil > G.t) {
    this.speed += this.T.accel * 1.1 * dt; G.shake = Math.max(G.shake || 0, 0.08);
    const f = this.forward, side = new THREE.Vector3(f.z, 0, -f.x);
    for (const s of [-0.3, 0.3]) FX.glow({ pos: this.pos.clone().addScaledVector(f, -this.T.l / 2 - 0.15).addScaledVector(side, s).setY((this.model.position.y || 0) + 0.38), vel: f.clone().multiplyScalar(-6 + this.speed * 0.6), color: 0x9fe8ff, endColor: 0x2050ff, size: 0.45, endSize: 0.1, life: 0.18, alpha: 0.95 });
  }
};

// ---------------------------------------------------------------- menu
let open = null, sel = 0, items = [], el = null;
function css() {
  const s = document.createElement('style');
  s.textContent = `#oficina{position:fixed;left:40px;top:50%;transform:translateY(-50%);width:400px;max-height:84vh;overflow:auto;z-index:40;background:rgba(8,8,14,.92);border:1px solid rgba(255,255,255,.12);border-left:4px solid #ff2d7a;border-radius:10px;color:#fff;font:500 15px/1.3 "Segoe UI",Arial;box-shadow:0 20px 60px rgba(0,0,0,.6);display:none}
#oficina.show{display:block}#oficina h2{margin:0;padding:18px 20px 4px;font:900 28px/1 "Segoe UI";letter-spacing:.06em}#oficina h2 small{display:block;font:600 12px "Segoe UI";color:#ffd60a;letter-spacing:.2em;margin-top:6px}
#oficina .money{padding:6px 20px 12px;color:#30d158;font-weight:800;font-size:18px}#oficina .stats{padding:0 20px 10px}#oficina .stat{display:flex;align-items:center;gap:8px;font-size:12px;color:#aaa;margin:4px 0}#oficina .stat i{flex:1;height:6px;background:#222;border-radius:3px;overflow:hidden}#oficina .stat i b{display:block;height:100%;background:linear-gradient(90deg,#25f4ee,#ff2d7a)}
#oficina .cat{padding:10px 20px 4px;font:800 11px "Segoe UI";letter-spacing:.22em;color:#ff2d7a}#oficina .it{display:flex;align-items:center;gap:10px;padding:9px 20px;cursor:pointer}#oficina .it:hover,#oficina .it.sel{background:rgba(255,45,122,.18)}#oficina .it .sw{width:18px;height:18px;border-radius:50%;border:2px solid rgba(255,255,255,.5)}
#oficina .it span{flex:1}#oficina .it em{font-style:normal;font-weight:800;color:#ffd60a}#oficina .it.owned em{color:#30d158}#oficina .it.off{opacity:.45}#oficina .foot{padding:12px 20px 16px;color:#888;font-size:12px}`;
  document.head.appendChild(s);
  el = document.createElement('div'); el.id = 'oficina'; document.body.appendChild(el);
  el.addEventListener('click', e => { const it = e.target.closest('.it'); if (it) { sel = +it.dataset.i; buy(); } });
  el.addEventListener('mousemove', e => { const it = e.target.closest('.it'); if (it && +it.dataset.i !== sel) { sel = +it.dataset.i; render(); } });
}
const money = n => 'R$ ' + Math.floor(n).toLocaleString('pt-BR');
function list(c) {
  const t = tuneOf(c), dmg = G.nivelDano?.(c) ?? (1 - c.hp / c.maxHp), L = [];
  const fix = Math.round(80 + dmg * 900);
  L.push({ cat: 'CONSERTO' }, { name: dmg < 0.01 ? 'Carro em perfeito estado' : `Consertar tudo (${Math.round(dmg * 100)}% de dano)`, price: dmg < 0.01 ? 0 : fix, owned: dmg < 0.01, act: () => { G.repararCarro?.(c) ?? (c.hp = c.maxHp); applyTune(c); } });
  L.push({ cat: 'PINTURA' });
  for (const [n, hex] of PAINTS) L.push({ name: n, sw: hex, price: 350, owned: c.model.userData.paintHex === hex, act: () => setPaint(c, hex) });
  L.push({ cat: 'ACABAMENTO' });
  for (const [k, n, p] of [['brilho', 'Verniz brilhante', 0], ['metal', 'Metálico', 600], ['fosco', 'Fosco', 800], ['cromo', 'Cromado', 2500]]) L.push({ name: n, price: p, owned: t.acab === k, act: () => { t.acab = k; } });
  L.push({ cat: 'DESEMPENHO' });
  for (let i = 1; i <= 3; i++) L.push({ name: `Motor nível ${i}  (+${[10, 20, 32][i - 1]}%)`, price: [900, 1800, 3200][i - 1], owned: t.motor >= i, off: t.motor < i - 1, act: () => { t.motor = i; } });
  L.push({ name: 'Turbo (+30% arrancada)', price: 2200, owned: t.turbo, act: () => { t.turbo = true; } });
  L.push({ name: `Nitro: 3 cargas (Shift andando)${t.nitro ? ` — tem ${t.nitro}` : ''}`, price: 1200, owned: t.nitro >= 3, act: () => { t.nitro = 3; } });
  L.push({ name: 'Suspensão rebaixada', price: 700, owned: t.rebaixado, act: () => { t.rebaixado = true; } });
  L.push({ cat: 'PROTEÇÃO E ESTILO' });
  L.push({ name: 'Blindagem (2x vida, pneu e vidro à prova de bala)', price: 4500, owned: t.blindado, act: () => { t.blindado = true; } });
  L.push({ name: 'Vidro fumê', price: 450, owned: t.fume, act: () => { t.fume = true; } });
  for (const [n, hex] of NEONS) L.push({ name: `Neon embaixo: ${n}`, sw: hex, price: 900, owned: t.neon === hex, act: () => { t.neon = hex; } });
  if (t.neon != null) L.push({ name: 'Tirar o neon', price: 0, act: () => { t.neon = null; } });
  return L;
}
function render() {
  const c = open?.car; if (!c) return;
  items = list(c); const T = c.T, base = CAR_TYPES[c.type];
  const bar = (n, v) => `<div class="stat">${n}<i><b style="width:${Math.min(100, v * 100)}%"></b></i></div>`;
  let i = 0;
  el.innerHTML = `<h2>OFICINA<small>${(base?.name || c.type).toUpperCase()}</small></h2><div class="money">${money(G.money)}</div><div class="stats">${bar('Velocidade', T.max / 75)}${bar('Arrancada', T.accel / 45)}${bar('Resistência', c.maxHp / 1000)}${bar('Estado', c.hp / c.maxHp)}</div>` +
    items.map((it, k) => it.cat ? `<div class="cat">${it.cat}</div>` : `<div class="it ${k === sel ? 'sel' : ''} ${it.owned ? 'owned' : ''} ${it.off ? 'off' : ''}" data-i="${k}">${it.sw != null ? `<b class="sw" style="background:#${it.sw.toString(16).padStart(6, '0')}"></b>` : ''}<span>${it.name}</span><em>${it.owned ? '✓' : it.price ? money(it.price) : 'grátis'}</em></div>`).join('') +
    '<div class="foot">↑ ↓ escolhe • Enter compra • clique também funciona • Esc ou E sai</div>';
  if (items[sel]?.cat) sel = items.findIndex((x, k) => k > sel && !x.cat);
  el.querySelector('.it.sel')?.scrollIntoView({ block: 'nearest' });
}
let _acOficina = null;
const ctxOficina = () => (_acOficina ||= new (window.AudioContext || window.webkitAudioContext)());
function buy() {
  const it = items[sel], c = open?.car; if (!it || it.cat || !c) return;
  if (it.owned || it.off) { sfx.click?.(); return; }
  if (G.money < it.price) { announce('💸 DINHEIRO INSUFICIENTE', `precisa de ${money(it.price)}`, '#ff453a'); return; }
  if (it.price) addMoney(-it.price);
  it.act(); applyTune(c);
  // um único AudioContext para a oficina inteira (criar um por clique estourava o limite do navegador)
  if (!G.muted) try { const a = ctxOficina(); if (a.state === 'suspended') a.resume(); const S = G.settings || {}, vol = (S.volumeGeral ?? 0.8) * (S.volumeEfeitos ?? 1); const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(660, a.currentTime); o.frequency.setValueAtTime(990, a.currentTime + 0.08); g.gain.setValueAtTime(Math.max(0.0001, 0.12 * vol), a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.3); o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.32); } catch {}
  render();
}
function move(n) { if (!items.length) return; let k = sel; do { k = (k + n + items.length) % items.length; } while (items[k].cat); sel = k; render(); }
function openMenu(shop) {
  const c = G.player.inCar; if (!c || c.heli || c.boat) return;
  if (!el) css();
  open = { shop, car: c }; sel = 1; G.shopOpen = true; G.oficinaOpen = true; c.speed = 0;
  // estaciona o carro no meio do galpão, de frente para a saída
  c.pos.set(shop.x, c.pos.y, shop.z); c.yaw = shop.yaw + Math.PI; c.travel = c.yaw;
  document.exitPointerLock?.(); el.classList.add('show'); render();
}
function closeMenu() {
  if (!open) return; open = null; G.shopOpen = false; G.oficinaOpen = false; el.classList.remove('show');
  document.querySelector('#game canvas')?.requestPointerLock?.();
}
const prevKey = G.shopKey;
const shopKey = code => {
  if (!G.oficinaOpen) return (G._shopKeyPrev || prevKey)?.(code);
  if (code === 'Escape' || code === 'KeyE' || code === 'Backspace') closeMenu();
  else if (code === 'ArrowUp' || code === 'KeyW') move(-1);
  else if (code === 'ArrowDown' || code === 'KeyS') move(1);
  else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') buy();
};

// perto da entrada, de carro e devagar: "E entra na oficina"
function nearShop() {
  const P = G.player, c = P?.inCar; if (!c || c.heli || c.boat || c.T.tank || G.interior) return null;
  for (const s of SHOPS) {
    const dIn = Math.hypot(c.pos.x - s.x, c.pos.z - s.z), dDoor = Math.hypot(c.pos.x - s.door.x, c.pos.z - s.door.z);
    if ((dIn < 8 || dDoor < 6) && Math.abs(c.speed) < 6) return { help: '🔧 Aperte <kbd>E</kbd> para entrar na <b>oficina</b> (conserto, pintura e tuning).', act: () => openMenu(s) };
  }
  return null;
}

let placed = false;
onFrame(() => {
  if (!placed && G.world && G.scene && G.cars) { placed = true; try { place(); } catch (e) { console.warn('[oficina]', e); } }
  if (G.shopKey !== shopKey) { G._shopKeyPrev = G.shopKey; G.shopKey = shopKey; }
  if (G.nearDoor && !G._ofiEmbrulhou) { // [battle] embrulha UMA vez só (antes crescia a cada quadro = jogo ficava cada vez mais lento)
    G._ofiEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => nearShop() || prev();
  }
  if (open) { const c = open.car; c.speed = 0; if (!G.player.inCar) closeMenu(); }
  for (const s of SHOPS) s.neon.intensity = 14 + Math.sin((G.t || 0) * 3) * 2 + (Math.random() < 0.01 ? -10 : 0); // neon piscando de leve
});
G.oficinas = SHOPS;
G.marcarOficina = () => {
  const P = G.player, p = P.inCar ? P.inCar.pos : P.pos; let best = null, bd = Infinity;
  for (const s of SHOPS) { const d = Math.hypot(s.door.x - p.x, s.door.z - p.z); if (d < bd) { bd = d; best = s; } }
  if (best) { G.waypoint = { x: best.door.x, z: best.door.z, name: 'Oficina' }; announce('🔧 OFICINA MARCADA', 'siga a linha no radar', '#ff2d7a'); }
};
