// Battle Boys — PESCA, PEIXARIA e TUBARÕES (portado do projeto da Unity: Player/FishingRod.cs, Core/FishBag.cs,
// World/FishMarket.cs e World/SharkSwim.cs).
// • No píer ou na beira do mar (água à frente), tecla B = pegar/guardar a vara (longe da água o B continua marcando a loja de armas).
//   Segure o botão esquerdo para carregar e SOLTE para arremessar • espere a boia afundar • CLIQUE na hora da mordida •
//   SEGURE para puxar e SOLTE quando a linha esticar (barra vermelha) • botão direito recolhe.
// • Peixes do mar (água mais funda = peixe maior): tainha, dourada, atum-amarelo e marlim-azul, com peso e preço por kg.
//   Recordes ficam salvos no navegador. Venda tudo na barraca PEIXARIA ao lado do píer (tecla E).
// • Tubarões-martelo dão voltas no mar aberto com a barbatana de fora. Quem NADA longe da praia vira alvo: ele ataca.
// Modelos: peixes e tubarão do projeto da Unity (Sketchfab — créditos abaixo), otimizados em assets/unity/pesca/.
// Vara, linha, boia e barraca são feitas por código. Desempenho: nada roda enquanto a vara está guardada; os tubarões só
// animam perto da câmera e somem longe (3 tubarões x 6 peças).
// Créditos: dourada "Bream Fish (Dorade Royale)" BlueMesh (VapTor) CC BY 4.0 • tainha "Flathead Mullet" ffish.asia/floraZia CC0 •
// atum "Tuna Fish" GoldenZtuff CC BY 4.0 • marlim "Sword Fish" Carlos.Maciel CC BY 4.0 • tubarão "Great Hammerhead Shark" canyutsai1 CC BY 4.0.
import { G, THREE, loadGLTF, rand, sfx, mergeGeometries } from '../engine.js';
import { terrainH, WATER_Y, HALF, addCollider } from '../world.js';
import { encaixar } from './novos.js';
import { onFrame, FX } from './fx.js';

const BASE = '/jogo/assets/unity/pesca/';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const aguaY = (x, z) => WATER_Y + 0.03 + Math.sin(G.t * 1.7 + x * 0.31 + z * 0.17) * 0.03;
const ehAgua = (x, z) => terrainH(x, z) < WATER_Y - 0.15;

// ---------------------------------------------------------------- espécies (preço por kg; fundo = profundidade mínima)
const RAR = { comum: ['Comum', '#d0d4d8'], incomum: ['Incomum', '#4cd964'], raro: ['Raro', '#0a84ff'], lendario: ['Lendário', '#ff9f0a'] };
const ESPECIES = [
  { id: 'tainha', nome: 'Tainha', rar: 'comum', min: 0.5, max: 2.8, kg: 15, chance: 46, forca: 0.25, comp: 0.45, fundo: 0 },
  { id: 'dourada', nome: 'Dourada', rar: 'incomum', min: 0.8, max: 4.5, kg: 26, chance: 26, forca: 0.4, comp: 0.42, fundo: 0 },
  { id: 'atum', nome: 'Atum-amarelo', rar: 'raro', min: 14, max: 60, kg: 12, chance: 9, forca: 0.75, comp: 1.3, fundo: 2.5 },
  { id: 'marlim', nome: 'Marlim-azul', rar: 'lendario', min: 90, max: 250, kg: 9, chance: 2.5, forca: 1, comp: 2.8, fundo: 4.5 },
];
function sortear(fundo) {
  const ok = ESPECIES.filter(e => fundo >= e.fundo), tot = ok.reduce((s, e) => s + e.chance, 0);
  let r = Math.random() * tot, e = ok[0]; for (const x of ok) { if ((r -= x.chance) <= 0) { e = x; break; } }
  const kg = e.min + (e.max - e.min) * Math.pow(Math.random(), 2.2); // peixe grande é mais raro
  return { e, kg, valor: Math.max(1, Math.round(kg * e.kg)) };
}
const REC = 'pesca_recordes_v1';
const recordes = (() => { try { return JSON.parse(localStorage.getItem(REC)) || {}; } catch { return {}; } })();
G.pesca = { bolsa: [], especies: ESPECIES, recordes };

// ---------------------------------------------------------------- vara, linha e boia (feitas por código)
let vara = null, linha = null, boia = null, peixeMostrado = null;
const LN = 14, linhaPos = new Float32Array(LN * 3);
function criarVara() {
  const blank = new THREE.CylinderGeometry(0.006, 0.016, 2.4, 6).translate(0, 1.2, 0);
  const cabo = new THREE.CylinderGeometry(0.022, 0.024, 0.45, 8).translate(0, 0.22, 0);
  const mol = new THREE.CylinderGeometry(0.045, 0.045, 0.05, 10).rotateZ(Math.PI / 2).translate(-0.05, 0.5, 0);
  vara = new THREE.Group(); vara.name = 'varaDePesca';
  vara.add(new THREE.Mesh(blank, new THREE.MeshStandardMaterial({ color: 0x1b2633, roughness: 0.35, metalness: 0.2 })));
  vara.add(new THREE.Mesh(mergeGeometries([cabo, mol]), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 })));
  vara.traverse(o => { if (o.isMesh) o.castShadow = true; });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(linhaPos, 3));
  linha = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xeeeeea, transparent: true, opacity: 0.75 })); linha.frustumCulled = false;
  boia = new THREE.Group();
  const bv = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8).scale(1, 1.3, 1), new THREE.MeshStandardMaterial({ color: 0xe8261a, roughness: 0.5 }));
  const bb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 })); bb.position.y = 0.06;
  boia.add(bv, bb);
  G.scene.add(vara, linha, boia); vara.visible = linha.visible = boia.visible = false;
}

// ---------------------------------------------------------------- painel (dica + barra)
let ui = null, uiTxt = null, uiBar = null, uiFill = null, txtAtual = '', dicaAte = 0;
function painel() {
  if (ui) return;
  ui = document.createElement('div');
  ui.style.cssText = 'position:fixed;left:50%;bottom:21%;transform:translateX(-50%);z-index:30;pointer-events:none;text-align:center;font:600 15px "Segoe UI",Arial,sans-serif;color:#fff;text-shadow:0 2px 4px #000;display:none;min-width:320px';
  uiTxt = document.createElement('div'); uiTxt.style.marginBottom = '6px';
  uiBar = document.createElement('div'); uiBar.style.cssText = 'margin:0 auto;width:260px;height:12px;border:2px solid rgba(255,255,255,.8);border-radius:7px;background:rgba(0,0,0,.45);overflow:hidden;display:none';
  uiFill = document.createElement('div'); uiFill.style.cssText = 'height:100%;width:0;background:#30d158';
  uiBar.appendChild(uiFill); ui.append(uiTxt, uiBar); document.body.appendChild(ui);
}
function dizer(html, seg = 2.5) { painel(); dicaAte = G.t + seg; if (html !== txtAtual) { uiTxt.innerHTML = html; txtAtual = html; } }
function barra(v, cor) { if (v == null) { uiBar.style.display = 'none'; return; } uiBar.style.display = 'block'; uiFill.style.width = Math.round(Math.max(0, Math.min(1, v)) * 100) + '%'; uiFill.style.background = cor; }

// ---------------------------------------------------------------- estado
let estado = 'off', carga = 0, cargaT = 0, swing = 0, tensao = 0, dist = 0, puxao = 0, corridaAte = 0, proxCorrida = 0, ondula = 0;
let mordidaEm = 0, mordidaFim = 0, beliscaEm = 0, pegoAte = 0, peixe = null, fundo = 0;
const bVel = V(), fishDir = V(), origem = V(), _f = V(), _r = V(), _d = V(), _g = V(), _tip = V(), _a = V(), _m = V();
let press = false, held = false, release = false, cancel = false;
const pier = () => G.world?.pier;
function noPier(p) { const P = pier(); return P && Math.abs(p.x - P.x) < 2.6 && p.z > P.z0 - 1 && p.z < P.z1 + 1 && p.y > 0.9; }
function apto() { const P = G.player; return P && !P.dead && !P.inCar && !P.animal && !P.flying && !P.swim && !G.interior && G.heroi?.skin !== 'montaria'; }
function podePescar() {
  if (!apto()) return false; const P = G.player;
  if (noPier(P.pos)) return true;
  if (P.pos.z < HALF - 10) return false; // só na orla/praia
  G.camera.getWorldDirection(_f); _f.y = 0; _f.normalize();
  for (const d of [3, 6, 10, 14]) if (ehAgua(P.pos.x + _f.x * d, P.pos.z + _f.z * d)) return true;
  return false;
}
G.pesca.podePescar = podePescar;
let modelosPedidos = false;
function sacar() {
  if (!vara) criarVara();
  if (!modelosPedidos) { modelosPedidos = true; for (const e of ESPECIES) loadGLTF('n_pz_' + e.id, BASE + e.id + '.glb'); }
  estado = 'pronto'; swing = 0; G.mouse.down = false; vara.visible = true; boia.visible = linha.visible = false;
  sfx.pickup?.(); dizer('🎣 Vara de pesca: <b>segure o botão esquerdo</b> e solte para arremessar • <kbd>B</kbd> guarda', 4);
}
function guardar() { limparPeixe(); estado = 'off'; if (vara) vara.visible = boia.visible = linha.visible = false; if (ui) ui.style.display = 'none'; }
function recolher() { boia.visible = linha.visible = false; estado = 'pronto'; tensao = 0; }
function limparPeixe() { if (peixeMostrado) { G.scene.remove(peixeMostrado); peixeMostrado = null; } }

// teclado: B (só quando dá para pescar ou com a vara na mão — senão o B normal do jogo funciona)
const ehCampo = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
addEventListener('keydown', e => {
  if (e.code !== 'KeyB' || e.repeat || !G.started || G.paused || G.shopOpen || G.mapOpen || ehCampo()) return;
  if (estado !== 'off') guardar(); else if (podePescar()) sacar(); else return;
  e.stopImmediatePropagation(); e.preventDefault();
}, true);
// mouse: com a vara na mão o clique é da pesca (não atira)
addEventListener('mousedown', e => {
  if (estado === 'off' || !G.locked || e.target !== G.renderer?.domElement) return;
  if (e.button === 0) { press = true; held = true; } else if (e.button === 2) cancel = true; else return;
  e.stopImmediatePropagation();
}, true);
addEventListener('mouseup', e => { if (e.button === 0 && held) { held = false; release = true; } }, true); // não bloqueia (o jogo precisa soltar o gatilho)
addEventListener('blur', () => { held = false; });

// ---------------------------------------------------------------- arremesso, boia e briga com o peixe
function arremessar() {
  const pw = 0.25 + 0.75 * carga; G.camera.getWorldDirection(_d);
  _f.copy(_d).setY(0).normalize();
  bVel.copy(_f).addScaledVector(UP, 0.55 + Math.max(0, _d.y)).normalize().multiplyScalar(8 + 15 * pw);
  boia.position.copy(_tip); boia.visible = linha.visible = true; estado = 'voando'; origem.copy(G.player.pos);
  sfx.whoosh?.();
}
function respingo(p, k = 1) {
  for (let i = 0; i < 7 * k; i++) FX.drop({ pos: p.clone(), vel: V(rand(-1.2, 1.2) * k, rand(1.6, 3.4) * k, rand(-1.2, 1.2) * k), color: 0xdfeef8, size: rand(0.03, 0.06), life: 1, gravity: 9.8, drag: 0.3 });
  FX.smoke({ pos: p.clone(), vel: V(0, 0.4, 0), color: 0xeaf4fb, size: 0.25 * k, endSize: 0.9 * k, life: 0.5, alpha: 0.5, drag: 2 });
}
function voar(dt) {
  const p = boia.position; bVel.y -= 9.8 * dt; bVel.multiplyScalar(1 - 0.12 * dt);
  _a.copy(p).addScaledVector(bVel, dt);
  if (noPier(_a) && _a.y < 1.5 || _a.y < terrainH(_a.x, _a.z) + 0.02 && !ehAgua(_a.x, _a.z)) { dizer('A isca caiu fora d\'água. Mire na água.'); recolher(); return; }
  if (_a.y <= WATER_Y + 0.03 && ehAgua(_a.x, _a.z)) {
    p.set(_a.x, aguaY(_a.x, _a.z), _a.z); fundo = WATER_Y - terrainH(p.x, p.z);
    respingo(p, 0.6); estado = 'esperando'; mordidaEm = G.t + rand(4, 11); beliscaEm = G.t + rand(1.5, 3);
    dizer(fundo > 4.5 ? 'Água funda: peixe GRANDE pode morder...' : 'Agora espere a boia afundar.', 3); return;
  }
  p.copy(_a);
  if (p.distanceTo(G.player.pos) > 60 || p.y < -20) recolher();
}
function boiar(dt) {
  const p = boia.position, y = aguaY(p.x, p.z); let mergulho = 0;
  if (estado === 'mordida') mergulho = 0.16 + Math.sin(G.t * 22) * 0.04; // afundou: é agora!
  else if (G.t >= beliscaEm) { const k = G.t - beliscaEm; if (k < 0.35) mergulho = Math.sin(k * 40) * 0.03; else beliscaEm = G.t + rand(1.2, 3.5); }
  p.y += (y - mergulho - p.y) * Math.min(1, dt * 10);
}
function fisgar() {
  const P = G.player.pos; _a.set(boia.position.x - P.x, 0, boia.position.z - P.z); dist = _a.length(); fishDir.copy(_a).normalize();
  peixe = sortear(fundo); const kgN = (peixe.kg - peixe.e.min) / (peixe.e.max - peixe.e.min);
  puxao = peixe.e.forca * (0.7 + 0.3 * kgN); tensao = 0.15; proxCorrida = G.t + rand(1.5, 3); corridaAte = 0; estado = 'puxando';
  respingo(boia.position, 1);
  dizer(peixe.e.rar === 'raro' || peixe.e.rar === 'lendario' ? '<b>Peixe GRANDE!</b> Segure para puxar, solte quando a linha esticar.' : 'Segure para puxar, solte quando a linha esticar.', 3);
}
function puxar(dt) {
  let corre = G.t < corridaAte;
  if (!corre && G.t > proxCorrida) { corridaAte = G.t + rand(1.2, 2.6) * (0.6 + puxao); proxCorrida = corridaAte + rand(2.5, 6); corre = true; }
  const forca = puxao * (corre ? 0.95 : 0.33) * (0.85 + 0.3 * (0.5 + 0.5 * Math.sin(G.t * 1.3) * Math.cos(G.t * 0.7)));
  if (held) { dist -= dt * 2.7 * (1 - 0.7 * forca); tensao += dt * (0.1 + 0.95 * forca); }
  else { dist += dt * 1.7 * forca; tensao -= dt * 0.6; }
  tensao = Math.max(0, Math.min(1.2, tensao)); ondula += dt * (corre ? 2.4 : 1);
  const P = G.player.pos; _r.set(-fishDir.z, 0, fishDir.x);
  _a.copy(P).addScaledVector(fishDir, dist).addScaledVector(_r, Math.sin(ondula) * Math.min(4, dist * 0.25));
  _a.y = aguaY(_a.x, _a.z) - (corre ? 0.12 : 0.05);
  boia.position.lerp(_a, Math.min(1, dt * 5));
  if (corre && Math.random() < dt * 3) respingo(boia.position, 0.4 + puxao * 0.6);
  barra(tensao, tensao > 0.8 ? '#ff453a' : tensao > 0.55 ? '#ffd60a' : '#30d158');
  dizer(`${corre ? '⚠️ O peixe está correndo! ' : ''}Linha: ${Math.round(dist)} m`, 0.5);
  if (tensao >= 1) { dizer('<span style="color:#ff6b6b">A linha arrebentou!</span> Alivie quando a linha esticar.', 3.5); sfx.click?.(); recolher(); barra(null); return; }
  if (dist > 55) { dizer('O peixe levou toda a linha e escapou.', 3); recolher(); barra(null); return; }
  if (dist < 2.2) pegou();
}
function pegou() {
  const c = peixe; barra(null); G.pesca.bolsa.push(c); boia.visible = linha.visible = false; estado = 'pego'; pegoAte = G.t + 3.2;
  const rec = c.kg > (recordes[c.e.id] || 0); if (rec) { recordes[c.e.id] = +c.kg.toFixed(2); try { localStorage.setItem(REC, JSON.stringify(recordes)); } catch {} }
  const [rn, cor] = RAR[c.e.rar];
  dizer(`<span style="color:${cor}">${rn}</span>: <b>${c.e.nome}</b> ${c.kg.toFixed(1)} kg (R$ ${c.valor.toLocaleString('pt-BR')})${rec ? ' — <b>RECORDE!</b>' : ''}<br><small>${G.pesca.bolsa.length} peixe(s) na bolsa • venda na PEIXARIA do píer</small>`, 4);
  sfx.pickup?.(); respingo(G.player.pos.clone().setY(aguaY(G.player.pos.x, G.player.pos.z)), 0.5);
  if (c.e.rar === 'raro' || c.e.rar === 'lendario') G.announce?.(`🎣 ${c.e.nome.toUpperCase()}!`, `${c.kg.toFixed(1)} kg • R$ ${c.valor.toLocaleString('pt-BR')}`, cor);
  G.feed?.(`🎣 Pescou <b>${c.e.nome}</b> de ${c.kg.toFixed(1)} kg`, 'help');
  const r = encaixar('pz_' + c.e.id, c.e.comp * Math.max(0.6, Math.min(1.6, Math.cbrt(c.kg / ((c.e.min + c.e.max) * 0.35)))), { clone: true });
  if (r) { limparPeixe(); peixeMostrado = r.holder; peixeMostrado.position.copy(_tip); G.scene.add(peixeMostrado); }
}

// ---------------------------------------------------------------- todo quadro (só com a vara na mão)
onFrame(dt => {
  if (estado === 'off') return;
  const P = G.player;
  if (!apto()) { guardar(); return; }
  if (estado !== 'pronto' && estado !== 'carregando' && estado !== 'pego' && P.pos.distanceTo(origem) > 5) { dizer('Você se afastou e a linha soltou.'); recolher(); barra(null); }
  switch (estado) {
    case 'pronto': if (press) { estado = 'carregando'; cargaT = G.t; carga = 0; } break;
    case 'carregando': {
      const k = ((G.t - cargaT) / 1.1) % 2; carga = k < 1 ? k : 2 - k; swing = Math.max(-1, swing - dt * 4);
      barra(carga, '#25f4ee'); dizer('Força do arremesso — solte!', 0.3);
      if (cancel) { estado = 'pronto'; barra(null); } else if (release || !held) { barra(null); arremessar(); }
      break;
    }
    case 'voando': voar(dt); if (cancel) recolher(); break;
    case 'esperando':
      boiar(dt);
      if (press) { dizer('Cedo demais — espere a boia afundar.'); mordidaEm = G.t + rand(3, 7); _a.copy(P.pos).sub(boia.position).setY(0).normalize(); boia.position.addScaledVector(_a, 0.6); }
      if (cancel) recolher(); else if (G.t >= mordidaEm) { estado = 'mordida'; mordidaFim = G.t + 1; respingo(boia.position, 0.5); dizer('<b style="font-size:22px;color:#ffd60a">FISGOU! CLIQUE!</b>', 1); }
      break;
    case 'mordida':
      boiar(dt);
      if (press) fisgar(); else if (G.t > mordidaFim) { dizer('O peixe comeu a isca e fugiu...'); estado = 'esperando'; mordidaEm = G.t + rand(4, 10); }
      if (cancel) recolher();
      break;
    case 'puxando': puxar(dt); break;
    case 'pego': if (G.t > pegoAte) { limparPeixe(); estado = 'pronto'; } break;
  }
  press = release = cancel = false;
  // pose da vara: 35° acima do horizonte; carregando vai para trás do ombro; arremessando vem para a frente
  if (estado !== 'carregando') swing += ((estado === 'voando' ? 1 : 0) - swing) * Math.min(1, dt * (estado === 'voando' ? 9 : 2.5));
  let pitch = 35 - swing * (swing < 0 ? 85 : -20);
  if (estado === 'puxando') pitch = 55 + Math.sin(G.t * 18) * 2 * tensao; else if (estado === 'mordida') pitch = 30;
  G.camera.getWorldDirection(_f); _f.y = 0; _f.normalize(); _r.crossVectors(_f, UP);
  const pr = pitch * Math.PI / 180; _d.copy(_f).multiplyScalar(Math.cos(pr)).addScaledVector(UP, Math.sin(pr)).normalize();
  if (G.fp) _g.copy(G.camera.position).addScaledVector(_r, 0.22).addScaledVector(UP, -0.42).addScaledVector(_f, 0.25);
  else _g.copy(P.pos).addScaledVector(UP, 1.15).addScaledVector(_r, 0.3).addScaledVector(_f, 0.35);
  vara.position.copy(_g).addScaledVector(_d, -0.35); vara.quaternion.setFromUnitVectors(UP, _d);
  _tip.copy(vara.position).addScaledVector(_d, 2.4);
  if (boia.visible) { // linha com barriga (estica quando o peixe puxa)
    const b = boia.position, L = _tip.distanceTo(b); let sag = (estado === 'puxando' ? 0.18 * (1 - Math.min(1, tensao * 1.3 + 0.3)) : 0.18) * L; if (estado === 'voando') sag *= 0.3;
    _m.copy(_tip).add(b).multiplyScalar(0.5); _m.y -= sag;
    for (let i = 0; i < LN; i++) { const t = i / (LN - 1), a = (1 - t) * (1 - t), m = 2 * (1 - t) * t, c = t * t; linhaPos[i * 3] = a * _tip.x + m * _m.x + c * b.x; linhaPos[i * 3 + 1] = a * _tip.y + m * _m.y + c * b.y + (i === LN - 1 ? 0.06 : 0); linhaPos[i * 3 + 2] = a * _tip.z + m * _m.z + c * b.z; }
    linha.geometry.attributes.position.needsUpdate = true;
  }
  if (peixeMostrado) { _a.copy(_tip).addScaledVector(UP, -0.9); peixeMostrado.position.lerp(_a, Math.min(1, dt * 6)); peixeMostrado.rotation.set(-1.4, G.t * 0.7, Math.sin(G.t * 9) * 0.45); }
  if (ui) { ui.style.display = G.t < dicaAte || estado === 'puxando' || estado === 'carregando' ? 'block' : 'none'; if (estado !== 'puxando' && estado !== 'carregando') barra(null); }
});

// ---------------------------------------------------------------- PEIXARIA (barraca de praia ao lado do píer)
let barraca = null;
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function construirBarraca() {
  const P = pier(); if (!P) return false;
  const x = P.x + 6.8, z = HALF + 19.5, y = terrainH(x, z);
  const g = new THREE.Group(); g.name = 'peixaria'; g.position.set(x, y, z);
  const madeira = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.85 });
  const lona = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: canvasTex(256, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#f4f4ee' : '#1f6fd1'; c.fillRect(i * w / 8, 0, w / 8, h); } }) });
  const isopor = new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.7 });
  const box = (w, h, d, px, py, pz) => new THREE.BoxGeometry(w, h, d).translate(px, py, pz);
  const pernas = [], tampo = [];
  for (const sx of [-1.4, 1.4]) for (const sz of [-0.9, 0.9]) pernas.push(box(0.1, 2.6, 0.1, sx, 1.3, sz));
  tampo.push(box(3, 0.08, 1.2, 0, 1, 0.3), box(3, 0.9, 0.06, 0, 0.55, 0.9));
  g.add(new THREE.Mesh(mergeGeometries([...pernas, ...tampo]), madeira));
  const teto = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.3).rotateX(-Math.PI / 2 + 0.18).translate(0, 2.65, 0), lona); g.add(teto);
  g.add(new THREE.Mesh(mergeGeometries([box(1.1, 0.5, 0.6, -0.8, 1.29, 0.2), box(1.1, 0.5, 0.6, 0.6, 1.29, 0.2)]), isopor));
  // peixes no gelo (enfeite)
  const pm = new THREE.MeshStandardMaterial({ color: 0xaab7c2, roughness: 0.3, metalness: 0.6 }), pg = [];
  for (let i = 0; i < 5; i++) pg.push(new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.5, 3).translate(-1.1 + (i % 3) * 0.28, 1.56, 0.1 + (i > 2 ? 0.2 : 0)));
  g.add(new THREE.Mesh(mergeGeometries(pg), pm));
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 128, (c, w, h) => { c.fillStyle = '#103b6e'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#fff'; c.font = '900 64px "Segoe UI",Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🐟 PEIXARIA', w / 2, h / 2 + 3); }) }));
  placa.position.set(0, 3.05, -1.05); placa.rotation.y = Math.PI; g.add(placa); // virada para a calçada (o jogador chega da cidade)
  const p2 = placa.clone(); p2.position.z = 1.15; p2.rotation.y = 0; g.add(p2);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  G.scene.add(g); barraca = { x, z };
  addCollider({ x0: x - 1.5, z0: z - 0.2, x1: x + 1.5, z1: z + 1, h: y + 1.05 });
  return true;
}
function vender() {
  const B = G.pesca.bolsa; if (!B.length) return;
  const tot = B.reduce((s, c) => s + c.valor, 0), n = B.length; B.length = 0;
  G.addMoney?.(tot, 'peixes'); sfx.cash?.();
  G.announce?.('🐟 PEIXES VENDIDOS', `${n} peixe(s) • R$ ${tot.toLocaleString('pt-BR')}`, '#30d158');
}
G.pesca.vender = vender;
function pertoBarraca() {
  const P = G.player; if (!barraca || !P || P.inCar || P.dead || G.interior || Math.hypot(P.pos.x - barraca.x, P.pos.z - barraca.z) > 3.6) return null;
  const B = G.pesca.bolsa, tot = B.reduce((s, c) => s + c.valor, 0);
  return B.length ? { help: `Aperte <kbd>E</kbd> para <b>vender ${B.length} peixe(s)</b> — R$ ${tot.toLocaleString('pt-BR')}`, act: vender } : { help: '🐟 <b>Peixaria</b>: pesque no píer (tecla <kbd>B</kbd>) e venda aqui.', act: null };
}

// ---------------------------------------------------------------- TUBARÕES-MARTELO
const TUB = [];
let tubCarregado = false, tubPedido = false, avisoT = 0, tubFlip = 0;
function frenteLarga(obj) { // de que lado (±Z) está a cabeça: o martelo é a ponta mais larga
  obj.updateMatrixWorld(true); const v = V(); let zMin = 1e9, zMax = -1e9; const pts = [];
  obj.traverse(o => { if (!o.isMesh || !o.geometry?.attributes?.position) return; o.skeleton?.update(); const n = o.geometry.attributes.position.count, s = Math.max(1, Math.floor(n / 1500));
    for (let i = 0; i < n; i += s) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); pts.push(v.x, v.z); zMin = Math.min(zMin, v.z); zMax = Math.max(zMax, v.z); } });
  const L = zMax - zMin; let wF = 0, wB = 0;
  for (let i = 0; i < pts.length; i += 2) { const x = Math.abs(pts[i]), z = pts[i + 1]; if (z > zMax - L * 0.22) wF = Math.max(wF, x); else if (z < zMin + L * 0.22) wB = Math.max(wB, x); }
  return wF >= wB ? 0 : Math.PI;
}
function criarTubaroes() {
  const P = pier(); if (!P) return;
  const CENTROS = [[-190, 270, 34], [70, 390, 42], [280, 300, 30]];
  CENTROS.forEach(([dx, dz, r], i) => {
    const e = encaixar('pz_tubarao', 4.2, { clone: true }); if (!e) return;
    if (i === 0) tubFlip = (G.tubaraoGiro ?? frenteLarga(e.holder));
    const g = new THREE.Group(), vira = new THREE.Group(); vira.rotation.y = tubFlip; vira.add(e.holder); g.add(vira);
    e.inner.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    const mixer = new THREE.AnimationMixer(e.inner); if (e.anims?.[0]) mixer.clipAction(e.anims[0]).play();
    const cx = P.x + dx, cz = HALF + dz, ang = Math.random() * 6.28;
    const t = { g, mixer, c: { x: cx, z: cz }, r, ang, dir: Math.random() < 0.5 ? -1 : 1, estado: 'nadar', t: 0, mordeCd: 0, alt: e.size.y, pos: V(cx + Math.cos(ang) * r, 0, cz + Math.sin(ang) * r), yaw: 0, seed: Math.random() * 100 };
    g.position.copy(t.pos); G.scene.add(g); TUB.push(t);
  });
}
const _alvo = V();
let tubAcc = 0;
function atualizarTubaroes(dt) {
  const cam = G.camera.position, P = G.player;
  const longe = cam.z < HALF - 150 || G.interior;
  if (longe) { for (const t of TUB) t.g.visible = false; return; }
  // quem nada longe da praia vira alvo (só um tubarão caça por vez)
  const nadandoLonge = P && !P.dead && P.swim && !P.inCar && P.pos.z > HALF + 110;
  let cacador = null, md = 95;
  if (nadandoLonge) for (const t of TUB) { const d = Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z); if (d < md) { md = d; cacador = t; } }
  for (const t of TUB) {
    t.mordeCd -= dt; t.t -= dt;
    if (t === cacador && t.estado === 'nadar') { t.estado = 'caca'; if (G.t > avisoT) { avisoT = G.t + 25; G.announce?.('🦈 TUBARÃO!', 'saia da água — nade de volta para a praia', '#ff453a'); } }
    if (t !== cacador && t.estado === 'caca') t.estado = 'nadar';
    let vel;
    if (t.estado === 'caca') { _alvo.set(P.pos.x, 0, P.pos.z); vel = 6.6; }
    else if (t.estado === 'recua') { vel = 5; _alvo.set(t.pos.x + Math.sin(t.yaw) * 10, 0, t.pos.z + Math.cos(t.yaw) * 10); if (t.t <= 0) t.estado = cacador === t ? 'caca' : 'nadar'; }
    else {
      const r = t.r * (0.85 + 0.15 * Math.sin(G.t * 0.05 + t.seed));
      t.ang += t.dir * 2.4 / Math.max(1, r) * dt; _alvo.set(t.c.x + Math.cos(t.ang) * r, 0, t.c.z + Math.sin(t.ang) * r); vel = 3.2;
    }
    const dx = _alvo.x - t.pos.x, dz = _alvo.z - t.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.01) { const want = Math.atan2(dx, dz); let da = want - t.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); t.yaw += da * Math.min(1, dt * (t.estado === 'caca' ? 3 : 1.6)); const s = Math.min(vel * dt, d); t.pos.x += Math.sin(t.yaw) * s; t.pos.z += Math.cos(t.yaw) * s; }
    if (terrainH(t.pos.x, t.pos.z) > WATER_Y - 2.5) { t.estado = 'nadar'; t.pos.z += dt * 6; } // não entra no raso
    // mordida
    if (t.estado === 'caca' && t.mordeCd <= 0 && Math.hypot(P.pos.x - t.pos.x, P.pos.z - t.pos.z) < 2.6) {
      t.mordeCd = 1.6; t.estado = 'recua'; t.t = 2.2;
      P.damage?.(rand(20, 30), null); G.shake = Math.max(G.shake || 0, 0.6);
      const bp = V(P.pos.x, WATER_Y + 0.1, P.pos.z);
      for (let i = 0; i < 6; i++) FX.smoke({ pos: bp, vel: V(rand(-1.5, 1.5), rand(0, 0.6), rand(-1.5, 1.5)), color: 0x8a0a0a, endColor: 0x5a0505, size: 0.6, endSize: 2.4, life: 2.5, alpha: 0.7, drag: 2 });
      respingo(bp, 1.4);
    }
    const sobe = t.estado === 'caca' ? 0.12 : 0;
    t.g.position.set(t.pos.x, WATER_Y + 0.32 + sobe - t.alt + Math.sin(G.t * 0.3 + t.seed) * 0.05, t.pos.z); t.g.rotation.y = t.yaw;
    const dc = Math.hypot(t.pos.x - cam.x, t.pos.z - cam.z);
    t.g.visible = dc < 320;
    if (dc < 140) t.mixer.update(dt * (t.estado === 'caca' ? 1.8 : 1));
  }
}

// ---------------------------------------------------------------- liga tudo (depois que a partida começa)
let tIni = 5, embrulhou = false, montou = false;
onFrame(dt => {
  if (!G.started) return;
  if ((tIni -= dt) > 0) return;
  if (!montou && pier()) montou = construirBarraca() || montou;
  if (!embrulhou && G.nearDoor) { // E na barraca vende; dica de pesca perto da água
    embrulhou = true; const prev = G.nearDoor;
    G.nearDoor = () => { const b = pertoBarraca(); if (b) return b; const r = prev(); if (r) return r; return estado === 'off' && podePescarCache ? { help: '🎣 Aperte <kbd>B</kbd> para <b>pescar</b>', act: null } : null; };
  }
  if ((cacheT -= dt) <= 0) { cacheT = 0.3; podePescarCache = estado === 'off' && G.player?.pos.z > HALF - 10 && podePescar(); }
  if (!tubPedido) { tubPedido = true; loadGLTF('n_pz_tubarao', BASE + 'tubarao.glb').then(g => { tubCarregado = !!g; }); }
  if (tubCarregado && !TUB.length && pier()) { tubCarregado = false; try { criarTubaroes(); } catch (e) { console.warn('[pesca] tubarões', e); } }
  if (TUB.length) { tubAcc += dt; if (tubAcc > 0) { atualizarTubaroes(tubAcc); tubAcc = 0; } }
});
let podePescarCache = false, cacheT = 0;
