// [battle] Lojas de serviço (portado do jogo da Unity: Shop.cs, Hospital.cs, PoliceStation.cs):
//  Lanchonete (comida recupera vida), Farmácia (curativo, vitamina = colete, kit médico),
//  Hospital (balcão da recepção: cura paga / SUS grátis), Delegacia (pagar fiança para limpar estrelas),
//  Loja de Roupas, Salão/Barbearia e Estúdio de Tatuagem (no balcão chama G.aparencia.abrir(...)).
// Os prédios são os da própria cidade: alguns "Mercadinhos 24h" viram estas lojas (placa nova na fachada),
// e o hospital e a delegacia ganham porta de recepção. Interior montado longe (x = 8000) pelo interiors.js.
// Móveis CC0 do Poly Haven (otimizados em assets/unity/lojas/) só carregam quando o jogador entra.
import { G, THREE, rand, randInt, pick, sfx } from '../engine.js';
import { pbr } from '../world.js';
import { spawnActor } from '../actors.js';
import { feed, announce, addMoney } from '../hud.js';
import { INTERIOR } from '../interiors.js';

const { IX, IZ, BUILD, PROPS, PROP_URL, HOOKS, TICKS, prop, col, room, lights, canvasTex, tiles, planks, concrete } = INTERIOR;
const LP = '/jogo/assets/unity/lojas/';
for (const id of ['BarberShopChair_01', 'medical_box', 'wheelchair_01', 'security_camera_01', 'ornate_mirror_01', 'wooden_display_shelves_01']) PROP_URL[id] = `${LP}${id}.glb`;

// ---------------------------------------------------------------- quando o mundo fica pronto
// banco.js e lojas.js escolhem prédios depois que a cidade foi montada (prioridade menor roda antes)
const fila = [];
export function aoIniciar(fn, prioridade = 1) { fila.push([prioridade, fn]); }
const espera = setInterval(() => {
  if (!G.started || !G.world?.doors?.length || !G.scene) return;
  clearInterval(espera);
  fila.sort((a, b) => a[0] - b[0]);
  for (const [, fn] of fila) { try { fn(); } catch (e) { console.error('[lojas]', e); } }
}, 500);

// ---------------------------------------------------------------- fachada: placa nova no lugar da do mercadinho
let placasVelhas = null;
function placaTex(texto, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(6, 6, 500, 116);
  x.fillStyle = fg; let s = 64; x.font = `italic 900 ${s}px Arial Black, Arial`;
  while (x.measureText(texto).width > 470 && s > 28) { s -= 4; x.font = `italic 900 ${s}px Arial Black, Arial`; }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texto, 256, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const matPlaca = {};
function placaMat(texto, bg, fg) {
  const k = texto + bg + fg;
  if (!matPlaca[k]) { const t = placaTex(texto, bg, fg); matPlaca[k] = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5 }); }
  return matPlaca[k];
}
// troca a placa de uma porta de loja existente (d.x/d.z já é o ponto na calçada, 1,3 m para fora)
export function fachada(d, texto, bg, fg, largura = 5.2, altura = 1.3, y = 3.55) {
  const wx = d.x - d.nx * 1.3, wz = d.z - d.nz * 1.3;
  if (!placasVelhas) placasVelhas = G.scene.children.filter(o => o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters?.width === 5 && o.geometry.parameters?.height === 1.25);
  for (const o of placasVelhas) if (Math.hypot(o.position.x - (wx + d.nx * 0.42), o.position.z - (wz + d.nz * 0.42)) < 0.3) o.visible = false;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(largura, altura), placaMat(texto, bg, fg));
  m.position.set(wx + d.nx * 0.46, y, wz + d.nz * 0.46); m.rotation.y = Math.atan2(d.nx, d.nz); G.scene.add(m);
  return m;
}

// ---------------------------------------------------------------- tipos de loja
// cor = anel no chão e cabeçalho do painel; balcao = quem atende
export const TIPOS = {
  lanchonete: { nome: 'Lanchonete do Zé', placa: ['LANCHONETE', '#c0392b', '#ffd60a'], cor: 0xffa21a, hd: '#b35400, #ff8a00', qtd: 3, atendente: 'Chapeiro', emo: '🍔', dica: 'peça um lanche no balcão (E)' },
  farmacia: { nome: 'Farmácia Popular', placa: ['FARMÁCIA', '#0b7a3b', '#ffffff'], cor: 0x2ee87a, hd: '#0b6b34, #19b25a', qtd: 2, atendente: 'Farmacêutica', emo: '💊', dica: 'remédios e kits no balcão (E)' },
  roupas: { nome: 'Loja de Roupas', placa: ['MODA & ESTILO', '#1b1b1b', '#ff7ad9'], cor: 0xff7ad9, hd: '#7a1b5c, #d63ca0', qtd: 1, atendente: 'Vendedora', emo: '👕', ap: 'roupas', dica: 'troque o visual no balcão (E)' },
  salao: { nome: 'Barbearia & Salão', placa: ['BARBEARIA', '#f2f2f2', '#c62828'], cor: 0x5ac8fa, hd: '#1c4f8a, #3a8be0', qtd: 1, atendente: 'Barbeiro', emo: '💈', ap: 'salao', dica: 'corte de cabelo e barba no balcão (E)' },
  tatuagem: { nome: 'Estúdio de Tatuagem', placa: ['TATTOO STUDIO', '#0d0d0d', '#ff2d55'], cor: 0xbf5af2, hd: '#3a0d4a, #8e2bb0', qtd: 1, atendente: 'Tatuador', emo: '🖋️', ap: 'tatuagem', dica: 'escolha uma tatuagem no balcão (E)' },
  hospital: { nome: 'Hospital', cor: 0xff3b3b, hd: '#8a1010, #e53935', atendente: 'Enfermeira', emo: '🏥', dica: 'recepção: tratamento no balcão (E)' },
  delegacia: { nome: 'Delegacia', cor: 0x4a8bff, hd: '#0d2a6b, #2d5fd1', atendente: 'Escrivão', emo: '🚔', dica: 'pague a fiança no balcão (E)' },
};
PROPS.lanchonete = ['CashRegister_01', 'potted_plant_01', 'modern_ceiling_lamp_01'];
PROPS.farmacia = ['steel_frame_shelves_01', 'CashRegister_01', 'medical_box', 'modern_ceiling_lamp_01', 'potted_plant_01'];
PROPS.roupas = ['wooden_display_shelves_01', 'ornate_mirror_01', 'CashRegister_01', 'modern_ceiling_lamp_01', 'potted_plant_01'];
PROPS.salao = ['BarberShopChair_01', 'ornate_mirror_01', 'CashRegister_01', 'modern_ceiling_lamp_01', 'potted_plant_01'];
PROPS.tatuagem = ['BarberShopChair_01', 'CashRegister_01', 'modern_ceiling_lamp_01'];
PROPS.hospital = ['wheelchair_01', 'medical_box', 'potted_plant_01', 'modern_ceiling_lamp_01'];
PROPS.delegacia = ['security_camera_01', 'old_military_crate', 'modern_ceiling_lamp_01'];

// ---------------------------------------------------------------- montagem do interior
const W = 14, D = 10;
// objetos repetidos num só draw call
function inst(root, geo, mat, lista, cores) {
  if (!lista.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, lista.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), e = new THREE.Euler(), c = new THREE.Color();
  lista.forEach((p, i) => { e.set(0, p[3] || 0, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, s); im.setMatrixAt(i, m4); if (cores) im.setColorAt(i, c.setHex(cores[i % cores.length])); });
  im.castShadow = im.receiveShadow = true; root.add(im); return im;
}
// quadro desenhado (cardápio, cartazes, letreiro)
function quadro(root, x, y, z, ry, w, h, desenho, chave) {
  const t = canvasTex(chave, 512, Math.round(512 * h / w), desenho, [1, 1]);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.6 }));
  m.position.set(IX + x, y, IZ + z); m.rotation.y = ry; root.add(m); return m;
}
const letreiro = (texto, bg, fg) => (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 10; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = fg; let s = h * 0.5; x.font = `italic 900 ${s}px Arial Black, Arial`; while (x.measureText(texto).width > w - 50 && s > 20) { s -= 4; x.font = `italic 900 ${s}px Arial Black, Arial`; } x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texto, w / 2, h / 2 + 4); };

function base(root, d, tipo, paredeMat, pisoMat, corBalcao) {
  const T = TIPOS[tipo];
  room(root, W, D, 3.4, paredeMat, pisoMat);
  const balcao = new THREE.Mesh(new THREE.BoxGeometry(6, 1.05, 1), new THREE.MeshStandardMaterial({ color: corBalcao, roughness: 0.45 }));
  balcao.position.set(IX, 0.52, IZ - 2.6); balcao.castShadow = balcao.receiveShadow = true; root.add(balcao);
  const tampo = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.05, 1.1), new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.3 }));
  tampo.position.set(IX, 1.07, IZ - 2.6); root.add(tampo);
  col(root, IX - 3, IZ - 3.1, IX + 3, IZ - 2.1, 1.05);
  prop(root, 'CashRegister_01', IX + 2.2, IZ - 2.6, 0, 1, 1.09, false);
  quadro(root, 0, 2.75, -D / 2 + 0.03, 0, 6, 1.1, letreiro((T.placa?.[0] || T.nome.toUpperCase()), T.placa?.[1] || '#111', T.placa?.[2] || '#fff'), 'letreiro_' + tipo);
  prop(root, 'modern_ceiling_lamp_01', IX - 3, IZ, 0, 1, 2.75, false); prop(root, 'modern_ceiling_lamp_01', IX + 3, IZ, 0, 1, 2.75, false);
  const a = spawnActor('civil', IX, IZ - 3.6, { label: T.atendente }); a.stay = true; a.yaw = 0; a.inside = true;
  root.userData.npc.push(a); root.userData.atendente = a;
}
const parede = (cor, tex = 'reboco', rep = [4, 1.2]) => { const m = pbr(tex, 2, { color: cor }); m.map?.repeat.set(rep[0], rep[1]); return m; };
const pisoTex = (k, fn, rep, rough = 0.4) => new THREE.MeshStandardMaterial({ map: canvasTex(k, 512, 512, fn, rep), roughness: rough });

BUILD.lanchonete = (root, d) => {
  base(root, d, 'lanchonete', parede(0xf3e2b8), pisoTex('tiles', tiles, [7, 5], 0.35), 0xb5361f);
  // cardápio iluminado acima do balcão
  quadro(root, 0, 2.05, -D / 2 + 0.04, 0, 5.4, 0.55, (x, w, h) => { x.fillStyle = '#1a1a1a'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd60a'; x.font = 'bold 34px Arial'; x.textBaseline = 'middle'; x.fillText('COXINHA 15 • X-TUDO 35 • PF 50 • AÇAÍ 25', 18, h / 2); }, 'cardapio');
  // chapa e geladeira de bebidas atrás do balcão
  const chapa = new THREE.Mesh(new THREE.BoxGeometry(2, 0.95, 0.8), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.7, roughness: 0.35 })); chapa.position.set(IX - 4.5, 0.47, IZ - 4.4); root.add(chapa); col(root, IX - 5.5, IZ - 4.85, IX - 3.5, IZ - 4, 1);
  const gel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.1, 0.8), new THREE.MeshStandardMaterial({ color: 0xd0202a, roughness: 0.4, emissive: 0x220000 })); gel.position.set(IX + 4.8, 1.05, IZ - 4.5); root.add(gel); col(root, IX + 4.1, IZ - 4.95, IX + 5.5, IZ - 4.1, 2.1);
  // mesas com banquetas (3 draw calls para tudo)
  const mesas = [[-4.5, 1.2], [-1.5, 2.6], [2.5, 2.6], [5, 1]], tops = [], pes = [], bancos = [];
  for (const [x, z] of mesas) { tops.push([IX + x, 0.76, IZ + z]); pes.push([IX + x, 0.38, IZ + z]); for (const k of [-1, 1]) bancos.push([IX + x + k * 0.85, 0.45, IZ + z]); col(root, IX + x - 0.45, IZ + z - 0.45, IX + x + 0.45, IZ + z + 0.45, 0.8); }
  inst(root, new THREE.CylinderGeometry(0.55, 0.55, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), tops);
  inst(root, new THREE.CylinderGeometry(0.05, 0.08, 0.76, 8), new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.3 }), pes.concat(bancos.map(b => [b[0], 0.22, b[2]])));
  inst(root, new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.5 }), bancos);
  // copos e lanches no balcão
  inst(root, new THREE.CylinderGeometry(0.04, 0.035, 0.13, 8), new THREE.MeshStandardMaterial({ roughness: 0.5 }), [-2.4, -2.1, -1.8, -0.6].map(x => [IX + x, 1.16, IZ - 2.5]), [0xff3b30, 0xffd60a, 0x30d158, 0x0a84ff]);
  prop(root, 'potted_plant_01', IX + 6.3, IZ + 4.3);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xffe6b8, 11);
};
BUILD.farmacia = (root, d) => {
  base(root, d, 'farmacia', new THREE.MeshStandardMaterial({ color: 0xf2f7f4, roughness: 0.85 }), pisoTex('tiles', tiles, [7, 5], 0.3), 0x1d8a4a);
  // prateleiras com caixinhas de remédio
  const caixas = [];
  for (const [x, z, ry] of [[-6.2, -1, Math.PI / 2], [-6.2, 2.2, Math.PI / 2], [6.2, 0.5, -Math.PI / 2], [6.2, 3.2, -Math.PI / 2]]) {
    const sh = prop(root, 'steel_frame_shelves_01', IX + x, IZ + z, ry);
    if (sh) { const b = new THREE.Box3().setFromObject(sh); for (let lv = 0; lv < 4; lv++) for (let i = 0; i < 7; i++) caixas.push([(b.min.x + b.max.x) / 2 + rand(-0.06, 0.06), b.min.y + 0.1 + lv * (b.max.y - b.min.y) / 4.2, b.min.z + 0.12 + i * (b.max.z - b.min.z - 0.24) / 6]); }
  }
  inst(root, new THREE.BoxGeometry(0.1, 0.16, 0.12), new THREE.MeshStandardMaterial({ roughness: 0.6 }), caixas, [0xffffff, 0x2e86de, 0xe74c3c, 0x27ae60, 0xf1c40f, 0xecf0f1]);
  prop(root, 'medical_box', IX - 1.8, IZ - 2.6, 0, 1, 1.09, false);
  // cruz verde luminosa
  quadro(root, -4.6, 2.5, -D / 2 + 0.05, 0, 1, 1, (x, w, h) => { x.fillStyle = '#0b3'; x.fillRect(w * 0.35, 0, w * 0.3, h); x.fillRect(0, h * 0.35, w, h * 0.3); }, 'cruzverde');
  prop(root, 'potted_plant_01', IX + 6.3, IZ + 4.3);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xf4fbff, 11);
};
BUILD.roupas = (root, d) => {
  base(root, d, 'roupas', parede(0xf4ecef), pisoTex('planks', planks, [3, 3], 0.55), 0x2b2b2b);
  prop(root, 'wooden_display_shelves_01', IX - 6.3, IZ - 1.5, Math.PI / 2); prop(root, 'wooden_display_shelves_01', IX - 6.3, IZ + 1.5, Math.PI / 2);
  prop(root, 'wooden_display_shelves_01', IX + 6.3, IZ - 1.5, -Math.PI / 2);
  prop(root, 'ornate_mirror_01', IX + 6.9, IZ + 2.6, -Math.PI / 2, 1.2, 0.3, false);
  // araras com camisetas penduradas
  const barras = [], camisas = [];
  for (const [x, z] of [[-2.5, 1.8], [2.5, 1.8]]) {
    barras.push([IX + x, 1.55, IZ + z]); col(root, IX + x - 1.2, IZ + z - 0.3, IX + x + 1.2, IZ + z + 0.3, 1.6);
    for (let i = 0; i < 9; i++) camisas.push([IX + x - 1 + i * 0.25, 1.15, IZ + z, Math.PI / 2]);
  }
  const barra = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 8); barra.rotateZ(Math.PI / 2);
  inst(root, barra, new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 }), barras);
  const pernas = []; for (const [x, z] of [[-2.5, 1.8], [2.5, 1.8]]) for (const k of [-1.15, 1.15]) pernas.push([IX + x + k, 0.78, IZ + z]);
  inst(root, new THREE.CylinderGeometry(0.025, 0.025, 1.56, 8), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 }), pernas);
  inst(root, new THREE.BoxGeometry(0.06, 0.75, 0.55), new THREE.MeshStandardMaterial({ roughness: 0.95 }), camisas, [0xe74c3c, 0x2c3e50, 0xf1c40f, 0x16a085, 0xffffff, 0x8e44ad, 0xff7ad9, 0x111111, 0x3498db]);
  prop(root, 'potted_plant_01', IX + 6.3, IZ + 4.3);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xfff0f6, 11);
};
BUILD.salao = (root, d) => {
  base(root, d, 'salao', parede(0xe9f1f7), pisoTex('xadrez', (x, w, h) => { const n = 8; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? '#f2f2f2' : '#1a1a1a'; x.fillRect(i * w / n, j * h / n, w / n, h / n); } }, [5, 4], 0.25), 0x3a8be0);
  // cadeiras de barbeiro de frente para os espelhos da parede esquerda
  for (let i = 0; i < 3; i++) { const z = -1.2 + i * 2.2; prop(root, 'BarberShopChair_01', IX - 5.2, IZ + z, -Math.PI / 2); prop(root, 'ornate_mirror_01', IX - 6.9, IZ + z, Math.PI / 2, 1, 1.0, false); }
  // poste de barbearia (listras)
  quadro(root, 6.95, 1.8, 2, -Math.PI / 2, 0.4, 1.6, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.lineWidth = 40; for (let k = -h; k < h * 2; k += 120) { x.strokeStyle = (k / 120) % 2 ? '#c62828' : '#1c4f8a'; x.beginPath(); x.moveTo(0, k); x.lineTo(w, k + w * 0.8); x.stroke(); } }, 'postebarbearia');
  prop(root, 'potted_plant_01', IX + 6.3, IZ + 4.3);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xf4f8ff, 11);
};
BUILD.tatuagem = (root, d) => {
  base(root, d, 'tatuagem', new THREE.MeshStandardMaterial({ color: 0x2a2730, roughness: 0.9 }), pisoTex('concrete', concrete, [4, 3], 0.7), 0x111111);
  prop(root, 'BarberShopChair_01', IX - 4.5, IZ + 1, Math.PI / 2); prop(root, 'BarberShopChair_01', IX + 4.5, IZ + 1, -Math.PI / 2);
  // cartazes de desenhos (flash) nas paredes
  const flash = (x, w, h) => { x.fillStyle = '#efe6d2'; x.fillRect(0, 0, w, h); const cores = ['#c62828', '#1b5e20', '#0d47a1', '#111', '#ff8f00']; for (let i = 0; i < 9; i++) { const cx = (i % 3 + 0.5) * w / 3, cy = (Math.floor(i / 3) + 0.5) * h / 3; x.fillStyle = cores[i % 5]; x.strokeStyle = '#111'; x.lineWidth = 5; x.beginPath(); if (i % 3 === 0) { x.moveTo(cx, cy + 40); x.bezierCurveTo(cx - 70, cy - 10, cx - 30, cy - 60, cx, cy - 25); x.bezierCurveTo(cx + 30, cy - 60, cx + 70, cy - 10, cx, cy + 40); } else if (i % 3 === 1) { for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, r = k % 2 ? 22 : 50; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); } else { x.arc(cx, cy, 40, 0, Math.PI * 2); } x.fill(); x.stroke(); } };
  quadro(root, -6.95, 1.8, -1.5, Math.PI / 2, 1.6, 1.6, flash, 'flash1'); quadro(root, -6.95, 1.8, 1.5, Math.PI / 2, 1.6, 1.6, flash, 'flash1');
  quadro(root, 6.95, 1.8, -1.5, -Math.PI / 2, 1.6, 1.6, flash, 'flash1');
  // neon rosa
  const neon = new THREE.PointLight(0xff2d95, 6, 9, 1.6); neon.position.set(IX, 2.6, IZ - 4.2); root.add(neon);
  lights(root, [[-3, 0, 3], [3, 0, 3]], 0xd8c8ff, 7);
};
BUILD.hospital = (root, d) => {
  base(root, d, 'hospital', new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.8 }), pisoTex('tiles', tiles, [7, 5], 0.3), 0xdfe6ea);
  prop(root, 'wheelchair_01', IX + 5.5, IZ + 3.5, -2.4); prop(root, 'wheelchair_01', IX + 4.4, IZ + 3.8, -2.1);
  prop(root, 'medical_box', IX - 1.8, IZ - 2.6, 0, 1, 1.09, false);
  // fileira de cadeiras de espera
  const assentos = []; for (let i = 0; i < 6; i++) assentos.push([IX - 6.4, 0.45, IZ - 1.5 + i * 0.6]);
  inst(root, new THREE.BoxGeometry(0.5, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0x2e86de, roughness: 0.5 }), assentos);
  inst(root, new THREE.BoxGeometry(0.06, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x2e86de, roughness: 0.5 }), assentos.map(a => [a[0] - 0.24, 0.72, a[2]]));
  col(root, IX - 6.8, IZ - 1.9, IX - 6.1, IZ + 1.9, 0.9);
  quadro(root, 4.6, 2.5, -D / 2 + 0.05, 0, 1, 1, (x, w, h) => { x.fillStyle = '#e00'; x.fillRect(w * 0.35, 0, w * 0.3, h); x.fillRect(0, h * 0.35, w, h * 0.3); }, 'cruzvermelha');
  prop(root, 'potted_plant_01', IX - 6.3, IZ + 4.3);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xf2f8ff, 12);
};
BUILD.delegacia = (root, d) => {
  base(root, d, 'delegacia', parede(0xb9c6d6), pisoTex('concrete', concrete, [4, 3], 0.8), 0x1e3a6b);
  // cela com grades no canto esquerdo
  const grades = []; for (let i = 0; i <= 14; i++) grades.push([IX - 6.9 + i * 0.2, 1.4, IZ + 1.2]);
  for (let i = 0; i <= 12; i++) grades.push([IX - 4.1, 1.4, IZ + 1.2 + i * 0.2]);
  inst(root, new THREE.CylinderGeometry(0.025, 0.025, 2.8, 6), new THREE.MeshStandardMaterial({ color: 0x555a60, metalness: 0.9, roughness: 0.35 }), grades);
  col(root, IX - 7, IZ + 1.1, IX - 4, IZ + 1.3, 2.8); col(root, IX - 4.2, IZ + 1.1, IX - 4, IZ + 3.7, 2.8);
  // cartazes de procurado
  const procurado = (x, w, h) => { x.fillStyle = '#e9dcb8'; x.fillRect(0, 0, w, h); x.fillStyle = '#3a2a10'; x.font = '900 70px Arial Black, Arial'; x.textAlign = 'center'; x.fillText('PROCURADO', w / 2, 90); x.fillStyle = '#5a4a30'; x.fillRect(w * 0.25, 130, w * 0.5, h * 0.45); x.font = 'bold 44px Arial'; x.fillStyle = '#3a2a10'; x.fillText('R$ 5.000', w / 2, h - 60); };
  quadro(root, 3, 1.8, -D / 2 + 0.05, 0, 0.9, 1.2, procurado, 'procurado'); quadro(root, 4.3, 1.8, -D / 2 + 0.05, 0, 0.9, 1.2, procurado, 'procurado');
  prop(root, 'security_camera_01', IX + 6.7, IZ - 4.6, -Math.PI * 0.75, 1, 2.9, false);
  prop(root, 'old_military_crate', IX + 6, IZ + 3.6, 0.2);
  lights(root, [[-3, 0, 3], [3, 0, 3], [0, 3, 3]], 0xe8f0ff, 10);
};

// ---------------------------------------------------------------- painel de compra (mesmo visual do #shop)
const vidaCheia = () => G.player.hp >= 100;
const cura = n => () => { const P = G.player; P.hp = Math.min(100, P.hp + n); };
const colete = n => () => { const P = G.player; P.armor = Math.min(100, (P.armor || 0) + n); };
let susT = -999;
const estrelas = () => Math.ceil((G.wanted || 0) - 0.001);
const MENUS = {
  lanchonete: () => [
    { sec: 'LANCHES' },
    { emo: '🥟', nome: 'Coxinha', desc: '+20 de vida', preco: 15, ok: () => !vidaCheia() || 'vida cheia', usar: cura(20), msg: 'comeu uma coxinha' },
    { emo: '🍹', nome: 'Açaí na tigela', desc: '+30 de vida', preco: 25, ok: () => !vidaCheia() || 'vida cheia', usar: cura(30), msg: 'tomou um açaí' },
    { emo: '🍔', nome: 'X-Tudo', desc: '+45 de vida', preco: 35, ok: () => !vidaCheia() || 'vida cheia', usar: cura(45), msg: 'devorou um X-Tudo' },
    { emo: '🍛', nome: 'Prato feito', desc: '+70 de vida', preco: 50, ok: () => !vidaCheia() || 'vida cheia', usar: cura(70), msg: 'almoçou um PF' },
    { emo: '🍟', nome: 'Combo do Zé', desc: 'vida cheia', preco: 80, ok: () => !vidaCheia() || 'vida cheia', usar: cura(100), msg: 'pediu o Combo do Zé' },
  ],
  farmacia: () => [
    { sec: 'REMÉDIOS' },
    { emo: '🩹', nome: 'Curativo', desc: '+25 de vida', preco: 30, ok: () => !vidaCheia() || 'vida cheia', usar: cura(25), msg: 'passou um curativo' },
    { emo: '💊', nome: 'Vitamina turbinada', desc: '+35 de colete (pele dura)', preco: 60, ok: () => (G.player.armor || 0) < 100 || 'colete cheio', usar: colete(35), msg: 'tomou vitamina turbinada' },
    { emo: '❤️', nome: 'Kit médico', desc: 'vida cheia', preco: 150, ok: () => !vidaCheia() || 'vida cheia', usar: cura(100), msg: 'comprou um kit médico' },
    { emo: '🛡️', nome: 'Kit completo', desc: 'vida e colete cheios', preco: 500, ok: () => !vidaCheia() || (G.player.armor || 0) < 100 || 'já está tudo cheio', usar: () => { cura(100)(); G.player.armor = 100; }, msg: 'comprou o kit completo' },
  ],
  hospital: () => [
    { sec: 'ATENDIMENTO' },
    { emo: '🩺', nome: 'Atendimento SUS', desc: G.t - susT < 60 ? `fila cheia: volte em ${Math.ceil(60 - (G.t - susT))} s` : '+25 de vida • grátis (1 vez por minuto)', preco: 0, ok: () => G.t - susT < 60 ? 'fila do SUS cheia' : vidaCheia() ? 'vida cheia' : true, usar: () => { susT = G.t; cura(25)(); }, msg: 'foi atendido pelo SUS' },
    { emo: '💉', nome: 'Consulta particular', desc: '+60 de vida', preco: 120, ok: () => !vidaCheia() || 'vida cheia', usar: cura(60), msg: 'pagou uma consulta particular' },
    { emo: '🏥', nome: 'Tratamento completo', desc: 'vida cheia + 25 de colete', preco: 300, ok: () => !vidaCheia() || (G.player.armor || 0) < 25 || 'você está ótimo', usar: () => { cura(100)(); G.player.armor = Math.max(G.player.armor || 0, 25); }, msg: 'fez o tratamento completo' },
  ],
  delegacia: () => {
    const s = estrelas();
    return [
      { sec: s ? `VOCÊ ESTÁ COM ${'★'.repeat(s)}` : 'FICHA LIMPA' },
      { emo: '⭐', nome: 'Pagar 1 estrela', desc: s ? 'a polícia baixa um nível' : 'você não está sendo procurado', preco: 1200 * Math.max(1, s), ok: () => s > 0 || 'ficha limpa', usar: () => { G.wanted = Math.max(0, s - 1); G.wantedTimer = 0; }, msg: 'pagou propina para baixar uma estrela' },
      { emo: '🧾', nome: 'Fiança: limpar a ficha', desc: s ? 'zera todas as estrelas' : 'você não está sendo procurado', preco: 2000 * Math.max(1, s), ok: () => s > 0 || 'ficha limpa', usar: () => { G.wanted = 0; G.wantedTimer = 0; }, msg: 'pagou a fiança e limpou a ficha' },
    ];
  },
};
let painel = null; // { tipo, itens, sel }
const fmt = n => 'R$ ' + Math.floor(n).toLocaleString('pt-BR');
function compraveis() { return painel.itens.map((it, i) => it.sec ? -1 : i).filter(i => i >= 0); }
function desenhar() {
  const T = TIPOS[painel.tipo], el = document.getElementById('shop'); if (!el) return;
  painel.itens = MENUS[painel.tipo]();
  el.innerHTML = `<div class="panel"><div class="hd" style="background:linear-gradient(90deg,${T.hd})">${T.emo} ${T.nome.toUpperCase()}</div><div class="sub"><span>${T.dica.replace(/ no balcão.*$/, '').toUpperCase()}</span><span>${fmt(G.money)}</span></div><div class="list">` +
    painel.itens.map((it, i) => {
      if (it.sec) return `<div class="sec">${it.sec}</div>`;
      const ok = it.ok(), pode = ok === true && G.money >= it.preco;
      return `<div class="it ${i === painel.sel ? 'sel' : ''} ${pode ? '' : 'no'}" data-i="${i}"><div><span class="emo">${it.emo}</span></div><div><div class="nm">${it.nome}</div><div class="ds">${ok === true ? it.desc : ok}</div></div><div class="pr">${it.preco ? fmt(it.preco) : 'GRÁTIS'}</div></div>`;
    }).join('') + `</div><div class="ft">↑ ↓ escolher • ENTER comprar • ESC sair</div></div>`;
  for (const it of el.querySelectorAll('.it')) it.onclick = () => { painel.sel = Number(it.dataset.i); comprar(); };
  el.querySelector('.it.sel')?.scrollIntoView({ block: 'nearest' });
}
function comprar() {
  const it = painel.itens[painel.sel]; if (!it || it.sec) return;
  const ok = it.ok();
  if (ok !== true) { sfx.click(); announce(String(ok).toUpperCase(), '', '#ff5c5c'); return; }
  if (G.money < it.preco) { sfx.click(); announce('SEM DINHEIRO', `faltam ${fmt(it.preco - G.money)}`, '#ff5c5c'); return; }
  if (it.preco) addMoney(-it.preco, it.nome);
  it.usar(); sfx.cash?.(); sfx.pickup?.();
  feed(`${it.emo} O streamer ${it.msg} na <b>${TIPOS[painel.tipo].nome}</b>`, 'help');
  desenhar();
}
function abrirPainel(tipo) {
  painel = { tipo, itens: MENUS[tipo](), sel: 0 }; painel.sel = compraveis()[0];
  G.shopOpen = true; G.painelExtra = teclas; G.fecharPainelExtra = fecharPainel;
  document.exitPointerLock?.(); desenhar(); document.getElementById('shop')?.classList.add('show');
  G.interior?.root.userData.atendente?.say?.(pick(['Bom dia! O que vai ser?', 'Pois não?', 'Fala, chefe!', 'Em que posso ajudar?']), 3);
}
function fecharPainel() {
  if (!painel) return; painel = null;
  G.shopOpen = false; G.painelExtra = null; G.fecharPainelExtra = null;
  document.getElementById('shop')?.classList.remove('show');
  if (!G.paused) document.querySelector('#game canvas')?.requestPointerLock?.();
}
function teclas(code) {
  if (!painel) { G.painelExtra = null; return; }
  const L = compraveis(), k = L.indexOf(painel.sel);
  if (code === 'ArrowUp' || code === 'KeyW') { painel.sel = L[(k + L.length - 1) % L.length]; desenhar(); }
  else if (code === 'ArrowDown' || code === 'KeyS') { painel.sel = L[(k + 1) % L.length]; desenhar(); }
  else if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') comprar();
  else if (code === 'Escape' || code === 'Backspace' || code === 'KeyE' || code === 'KeyQ') fecharPainel();
}

// ---------------------------------------------------------------- balcão (tecla E)
function balcao(tipo) {
  const T = TIPOS[tipo];
  return (I, P) => {
    if (Math.hypot(P.pos.x - IX, P.pos.z - (IZ - 1.6)) > 2.2) return null;
    const at = I.root.userData.atendente; if (at?.dead) return { help: `O ${T.atendente.toLowerCase()} não pode mais atender…` };
    if (T.ap) {
      const ok = typeof G.aparencia?.abrir === 'function';
      return { help: ok ? `Aperte <kbd>E</kbd> para ${tipo === 'roupas' ? 'escolher roupas' : tipo === 'salao' ? 'cortar o cabelo' : 'fazer uma tatuagem'}.` : `<b>${T.nome}</b>: FECHADO no momento.`, act: () => { if (ok) G.aparencia.abrir(tipo); else { sfx.click(); announce('🚧 FECHADO', 'volte mais tarde', '#ff9f0a'); } } };
    }
    return { help: `Aperte <kbd>E</kbd> para ${tipo === 'delegacia' ? 'falar com o escrivão' : tipo === 'hospital' ? 'falar com a recepção' : tipo === 'farmacia' ? 'ver os remédios' : 'ver o cardápio'}.<br><small>Seu dinheiro: ${fmt(G.money)}</small>`, act: () => abrirPainel(tipo) };
  };
}
for (const tipo of Object.keys(TIPOS)) {
  HOOKS[tipo] = {
    near: balcao(tipo),
    onEnter: () => announce(`${TIPOS[tipo].emo} ${TIPOS[tipo].nome.toUpperCase()}`, TIPOS[tipo].dica, '#' + TIPOS[tipo].cor.toString(16).padStart(6, '0')),
    onLeave: () => fecharPainel(),
  };
}
// se o jogador morrer ou for jogado para fora com o painel aberto
TICKS.push(() => { if (painel && (!G.interior || G.player?.dead)) fecharPainel(); });

// ---------------------------------------------------------------- escolha dos prédios
// lojas: mercadinhos viram lanchonete/farmácia/roupas/salão/tatuagem (perto do início primeiro, espalhadas)
function escolherLojas() {
  const W = G.world, ini = W.spawn || { x: 0, z: 0 };
  const livres = W.doors.filter(d => d.type === 'loja').sort((a, b) => Math.hypot(a.x - ini.x, a.z - ini.z) - Math.hypot(b.x - ini.x, b.z - ini.z));
  const feitas = W.doors.filter(d => d.servico || d.type === 'banco');
  const total = livres.length;
  for (let rodada = 0; rodada < 3; rodada++) for (const tipo of ['lanchonete', 'farmacia', 'roupas', 'salao', 'tatuagem']) {
    const T = TIPOS[tipo]; if (rodada >= T.qtd) continue;
    if (livres.length < total * 0.4) break; // sempre sobra mercadinho para assaltar
    const mesmos = feitas.filter(d => d.type === tipo);
    const i = livres.findIndex(d => feitas.every(o => Math.hypot(o.x - d.x, o.z - d.z) > 30) && mesmos.every(o => Math.hypot(o.x - d.x, o.z - d.z) > 220));
    if (i < 0) continue;
    const d = livres.splice(i, 1)[0];
    d.type = tipo; d.name = T.nome; d.cor = T.cor; d.servico = true; feitas.push(d);
    fachada(d, ...T.placa);
  }
}
// hospital e delegacia: porta de recepção na frente do prédio especial (bloco do world.js)
function portasEspeciais() {
  const W = G.world;
  const vidro = new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.08, metalness: 0.6 });
  for (const tipo of ['hospital', 'delegacia']) {
    const blk = (W.blocks || []).find(b => b.type === (tipo === 'hospital' ? 'hospital' : 'policia')); if (!blk) continue;
    const x = (blk.x0 + blk.x1) / 2, z = blk.z1 - 14; // fachada do prédio (world.js: z1 - 14)
    const porta = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.1), vidro); porta.position.set(x, 1.3, z + 0.05); G.scene.add(porta);
    const T = TIPOS[tipo];
    const d = { type: tipo, name: T.nome, x, z, nx: 0, nz: 1, district: blk.district, cor: T.cor, servico: true };
    fachada({ x, z: z + 1.3, nx: 0, nz: 1 }, tipo === 'hospital' ? '✚ RECEPÇÃO' : '★ ATENDIMENTO', tipo === 'hospital' ? '#ffffff' : '#0d2a6b', tipo === 'hospital' ? '#d32f2f' : '#ffffff', 4.4, 1.1, 3.3);
    d.ox = x; d.oz = z + 1.3; d.x = d.ox; d.z = d.oz; d.yawOut = 0;
    W.doors.push(d);
  }
}
aoIniciar(() => {
  escolherLojas(); portasEspeciais();
  const n = G.world.doors.filter(d => d.servico).length;
  feed(`🏪 ${n} lojas abertas: lanchonete, farmácia, roupas, barbearia, tatuagem, hospital e delegacia (aperte <b>E</b> na porta)`, 'help');
}, 1);
