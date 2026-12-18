// Battle Boys — VILA RIO SECO (velho oeste), porte do projeto da Unity: Editor/OpenWorldSetup.Oeste.cs + interiores da vila.
// Fica no extremo OESTE do mapa (x ≈ -1570 a -1225, z ≈ -120 a 100), num platô em cima dos morros (melhorias/plato.js),
// ligada à cidade por uma estrada de terra que sai da rua z = -144 na borda oeste.
// Rua principal de terra com saloon, banco, armazém, casas de madeira, "cidadezinha" com igreja e hotel, postes de madeira,
// caixa d'água, carroças, fazenda (estábulo, celeiro, feno, moinho, poço), curral com cavalos e vacas e gente na rua.
// Dá para ENTRAR (E na porta): Saloon Rio Seco (balcão, mesas, piano, dose no balcão) e as casas de madeira (cabana mobiliada).
// Modelos do Sketchfab (CC BY 4.0, créditos em assets/unity/LICENCAS.txt e no CREDITOS.md do projeto Unity):
// Western City (daspanjo), Old Western Bank With Interior (Elvair Lima), General Store (sixpence), Wild West small wooden house
// scene / Horse stable / Wild West - Carriage (ta.holovan), Old wooden barn (Elizabeth Watts), Old House Wooden Enterable
// (YadroGames), Countryside Home in USA (deerdesign.vn), Log Cabin Interior (ollimoisio), Low Poly Western Watertower (staticcc),
// Hay bales (Abby Crawford), Desert Western Village Town Modular (Marcel_022), Wild West (ruslans3d), Day 5 Western Saloon (Olyona Kuznetsova).
// Otimizados com otimizar.mjs (texturas 512 webp + Draco) em assets/unity/oeste/ (~11 MB, só baixa quando o jogador chega a 1 km;
// no celular/modo leve só a vila "vazia": platô, estrada, curral e placas).
// Console: G.velhoOeste.ir() • G.velhoOeste.saloon() • G.velhoOeste.marcar()
import { G, THREE, ASSETS, loadGLTF, makeLabel, rand, sfx } from '../engine.js';
import { addCollider } from '../world.js';
import { spawnActor } from '../actors.js';
import { hasQA } from '../models.js';
import { INTERIOR } from '../interiors.js';
import { addMoney, announce, feed } from '../hud.js';
import { onFrame } from './fx.js';
import { Kit, mat, TEX, matChao, placa, fita, leve, quandoIniciar, porDistancia, avisarMontado, irPara, juntarModelo, semente } from './kitlugares.js';
import { criarPlato, alturaComPlatos } from './plato.js';

const URL = '/jogo/assets/unity/oeste/';
const CX = -1400, SZ = -10;                                  // centro da vila e linha da rua principal
const R = { x0: -1570, x1: -1225, z0: -122, z1: 100 };      // platô
const RUA_W = 14;
let plato = null, raiz = null, Y = 0, montadoModelos = false, pedindo = false;
const portas = [];

// arquivo -> tamanho (maior lado da planta em metros; 0 = escala do arquivo), como no OesteModel da Unity
const TAM = { saloon: 30, banco: 0, armazem: 11, casa_velha: 0, casinha: 22, casa_eua: 15, vila: 0, poste: 4.2, caixadagua: 5.5, carroca: 9, estabulo: 32, celeiro: 13, feno: 8, moinho: 5, poco: 2.4 };
const geom = {}; // arquivo -> { pecas:[{geo,mat}], size, cols:[{x0,z0,x1,z1,h}] } já no tamanho certo, centrado e com o pé em y=0

function preparar(f) {
  if (geom[f]) return geom[f];
  const g = ASSETS.gltf['oeste_' + f]; if (!g) return null;
  const cena = g.scene; cena.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(cena), sz = b.getSize(new THREE.Vector3());
  const s = TAM[f] ? TAM[f] / Math.max(sz.x, sz.z) : 1;
  const norm = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2));
  const pecas = juntarModelo(cena, norm);
  // colisões: caixa de cada peça alta (casas com rua própria, estábulo aberto) — peças chatas (chão) ficam de fora
  const cols = []; const _b = new THREE.Box3();
  cena.traverse(o => { if (!o.isMesh || !o.geometry) return; o.geometry.computeBoundingBox(); _b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(norm); const h = _b.max.y - _b.min.y, w = _b.max.x - _b.min.x, d = _b.max.z - _b.min.z; if (h > 1.6 && w > 0.4 && d > 0.4 && w * d > 1.2) cols.push({ x0: _b.min.x, z0: _b.min.z, x1: _b.max.x, z1: _b.max.z, h: _b.max.y }); });
  // juntar caixas quase iguais (muitas peças da mesma parede)
  const tot = { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9, h: 0 }; for (const c of cols) { tot.x0 = Math.min(tot.x0, c.x0); tot.z0 = Math.min(tot.z0, c.z0); tot.x1 = Math.max(tot.x1, c.x1); tot.z1 = Math.max(tot.z1, c.z1); tot.h = Math.max(tot.h, c.h); }
  const size = new THREE.Vector3(sz.x * s, sz.y * s, sz.z * s);
  return (geom[f] = { pecas, size, cols, tot });
}
// coloca o modelo (centro x,z; giro ry de 90 em 90°) apoiado no chão do platô; colisão: 'caixa' (uma caixa) ou 'pecas'
function colocar(kit, f, x, z, ry = 0, { colisao = 'caixa', encolhe = 0.9 } = {}) {
  const P = preparar(f); if (!P) return null;
  const y = alturaComPlatos(x, z);
  for (const { geo, mat: m } of P.pecas) kit.geo(geo, m, x, y, z, ry);
  const c = Math.round(Math.cos(ry)), s = Math.round(Math.sin(ry));
  const gira = (bx, bz) => [x + bx * c + bz * s, z - bx * s + bz * c]; // mesma rotação do Kit (Euler Y)
  const caixa = (b, k = 1) => { const [ax, az] = gira(b.x0 * k, b.z0 * k), [bx, bz] = gira(b.x1 * k, b.z1 * k); addCollider({ x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), h: y + b.h }); };
  if (colisao === 'caixa' && P.tot.h > 0) caixa(P.tot, encolhe);
  else if (colisao === 'pecas') for (const b of P.cols) caixa(b, 0.96);
  return { y, size: P.size, w: Math.abs(c) ? P.size.x : P.size.z, d: Math.abs(c) ? P.size.z : P.size.x };
}

// ---------------------------------------------------------------- base (sempre, até no celular): platô, estradas, curral, placa
function montarBase() {
  plato = criarPlato(R, { cor: 0xc2a275, corTalude: 0x8e7656, nome: 'plato_rio_seco' }); Y = plato.y;
  raiz = new THREE.Group(); raiz.name = 'vila_rio_seco'; G.scene.add(raiz);
  const chao = new Kit(), kit = new Kit();
  const terra = matChao({ map: TEX.grao(), color: 0x9c7b55, roughness: 1 }, 5);
  const madeira = mat({ map: TEX.madeira(), color: 0xb89a7a, roughness: 0.85, tile: 1.5 });
  // rua principal (terra batida, um pouco mais escura) e a estrada até a cidade (rua z = -144 da borda oeste)
  chao.geo(fita([[R.x0 + 4, SZ], [R.x1 + 2, SZ]], RUA_W, terra, { altura: alturaComPlatos, suavizar: 0 }), terra);
  chao.geo(fita([[R.x1 - 2, SZ], [-1180, -30], [-1110, -95], [-1000, -138], [-880, -144], [-742, -144]], 9, terra, { altura: alturaComPlatos, suavizar: 4 }), terra);
  // curral redondo de troncos (cavalos e vacas) do lado sul da rua, no fim da vila
  const cur = { x: -1335, z: 40, r: 22 };
  for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; if (a > Math.PI * 1.40 && a < Math.PI * 1.58) continue; // porteira virada para a rua
    const x = cur.x + Math.cos(a) * cur.r, z = cur.z + Math.sin(a) * cur.r, y = alturaComPlatos(x, z);
    kit.geo(new THREE.CylinderGeometry(0.11, 0.13, 1.7, 6), madeira, x, y + 0.85, z);
    const a2 = (k + 1) / 40 * Math.PI * 2, x2 = cur.x + Math.cos(a2) * cur.r, z2 = cur.z + Math.sin(a2) * cur.r, L = Math.hypot(x2 - x, z2 - z);
    for (const hh of [0.75, 1.4]) kit.geo(new THREE.CylinderGeometry(0.07, 0.07, L, 5).rotateX(Math.PI / 2), madeira, (x + x2) / 2, y + hh, (z + z2) / 2, Math.atan2(x2 - x, z2 - z));
    addCollider({ x0: x - 1.1, x1: x + 1.1, z0: z - 1.1, z1: z + 1.1, h: y + 1.5 });
  }
  // cocho d'água no curral
  { const y = alturaComPlatos(cur.x, cur.z); kit.caixa(3, 0.6, 0.9, madeira, cur.x + 8, y + 0.3, cur.z); addCollider({ x0: cur.x + 6.5, x1: cur.x + 9.5, z0: cur.z - 0.45, z1: cur.z + 0.45, h: y + 0.6 }); }
  // placa de entrada
  { const x = R.x1 + 6, z = SZ - RUA_W / 2 - 3, y = alturaComPlatos(x, z);
    kit.caixa(0.22, 3.2, 0.22, madeira, x, y + 1.6, z - 2); kit.caixa(0.22, 3.2, 0.22, madeira, x, y + 1.6, z + 2); kit.caixa(0.12, 1.1, 4.7, madeira, x, y + 2.9, z);
    for (const s of [1, -1]) { const p = placa('VILA RIO SECO • pop. 312', { bg: '#5a3a1e', fg: '#f3e6c4', w: 4.4, h: 0.9, brilho: 0.05 }); p.position.set(x + s * 0.07, y + 2.9, z); p.rotation.y = s * Math.PI / 2; raiz.add(p); }
    addCollider({ x0: x - 0.2, x1: x + 0.2, z0: z - 2.4, z1: z + 2.4, h: y + 3.4 }); }
  for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  kit.build(raiz, !leve(), true);
  const lbl = makeLabel('🤠 Vila Rio Seco', '#ffe9b8', 'rgba(70,40,15,.8)', 3); lbl.position.set(CX, Y + 30, SZ); raiz.add(lbl);
  porDistancia(raiz, CX, SZ, 1500);
  G.velhoOeste.curral = cur;
  avisarMontado(raiz);
  console.log('[velho oeste] platô em y =', Y.toFixed(1));
}

// ---------------------------------------------------------------- casas e fazenda (modelos)
const FILA = ['saloon', 'banco', 'armazem', 'casa_velha', 'casinha', 'casa_eua', 'vila', 'poste', 'caixadagua', 'carroca', 'estabulo', 'celeiro', 'feno', 'moinho', 'poco', 'mesa', 'sofa', 'cabana_int'];
function carregar() {
  pedindo = true;
  let i = 0; const prox = () => { if (i >= FILA.length) { montarModelos(); return; } const f = FILA[i++]; loadGLTF('oeste_' + f, URL + f + '.glb').catch(e => console.warn('[velho oeste]', f, e)).finally(() => setTimeout(prox, 60)); };
  prox();
}
function porta(x, z, nx, nz, tipo, nome) {
  const d = { type: tipo, name: nome, x: x + nx * 1.2, z: z + nz * 1.2, nx, nz, yawOut: Math.atan2(nx, nz), cor: 0xffb347, oeste: true };
  d.ox = d.x; d.oz = d.z; (G.world.doors ||= []).push(d); portas.push(d); return d;
}
function montarModelos() {
  if (montadoModelos) return; montadoModelos = true;
  const kit = new Kit(), g = new THREE.Group(); g.name = 'vila_rio_seco_casas';
  // lado norte da rua (z < rua): frente para +z; lado sul: frente para -z
  const norte = [['saloon', 'saloon_oeste', 'Saloon Rio Seco'], ['banco'], ['armazem', 'casa_oeste', 'Armazém'], ['casa_velha'], ['casinha', 'casa_oeste', 'Casa de madeira'], ['casa_eua', 'casa_oeste', 'Casa da fazenda']];
  const sul = [['casa_eua', 'casa_oeste', 'Casa'], ['casa_velha'], ['casinha', 'casa_oeste', 'Casa de madeira']];
  let x = R.x0 + 16;
  for (const [f, tipo, nome] of norte) {
    const P = preparar(f); if (!P) { x += 14; continue; }
    const cx = x + P.size.x / 2, cz = SZ - RUA_W / 2 - 4 - P.size.z / 2;
    const r = colocar(kit, f, cx, cz, 0);
    if (tipo && r) porta(cx, cz + P.size.z / 2, 0, 1, tipo, nome);
    x += P.size.x + 6;
  }
  x = R.x0 + 26;
  for (const [f, tipo, nome] of sul) {
    const P = preparar(f); if (!P) { x += 14; continue; }
    const cx = x + P.size.x / 2, cz = SZ + RUA_W / 2 + 4 + P.size.z / 2;
    const r = colocar(kit, f, cx, cz, Math.PI);
    if (tipo && r) porta(cx, cz - P.size.z / 2, 0, -1, tipo, nome);
    x += P.size.x + 7;
  }
  // a "cidadezinha" (igreja, hotel, lojas com rua própria) saindo da rua principal para o sul
  { const P = preparar('vila'); if (P) colocar(kit, 'vila', x + 6 + P.size.x / 2, SZ + RUA_W / 2 + 2 + P.size.z / 2, 0, { colisao: 'pecas' }); }
  // postes de madeira com fios dos dois lados, caixa d'água e carroças
  for (let px = R.x0 + 8; px < R.x1 - 4; px += 34) { colocar(kit, 'poste', px, SZ - RUA_W / 2 - 1.2, Math.PI / 2, { colisao: 'none' }); addCollider({ x0: px - 0.2, x1: px + 0.2, z0: SZ - RUA_W / 2 - 1.4, z1: SZ - RUA_W / 2 - 1.0, h: Y + 7 }); }
  colocar(kit, 'caixadagua', -1392, SZ - 30, 0, { encolhe: 0.5 });
  colocar(kit, 'carroca', -1470, SZ - RUA_W / 2 + 1.8, Math.PI / 2, { encolhe: 0.8 });
  colocar(kit, 'carroca', -1300, SZ + RUA_W / 2 - 1.8, -Math.PI / 2, { encolhe: 0.8 });
  // fazenda atrás das casas do norte: estábulo, celeiro, feno, moinho e poço
  const fc = { x: -1318, z: -78 };
  colocar(kit, 'estabulo', fc.x - 36, fc.z, Math.PI / 2, { colisao: 'pecas' });
  colocar(kit, 'celeiro', fc.x + 14, fc.z + 6, 0);
  for (let i = 0; i < 3; i++) colocar(kit, 'feno', fc.x + 2 + i * 10, fc.z - 26, i * 0.65 > 1 ? Math.PI / 2 : 0, { encolhe: 0.85 });
  colocar(kit, 'moinho', fc.x + 40, fc.z - 8, 0, { encolhe: 0.3 });
  colocar(kit, 'poco', fc.x + 32, fc.z + 18, 0);
  kit.build(g, !leve(), true);
  raiz.add(g);
  avisarMontado(raiz);
  feed('🤠 <b>Vila Rio Seco</b> (velho oeste) chegou no extremo oeste do mapa — saloon e casas de madeira abertas (<kbd>E</kbd> na porta).', 'help');
  console.log('[velho oeste] casas montadas:', portas.length, 'portas');
}

// ---------------------------------------------------------------- gente e bichos (só com o jogador perto)
const meus = new Set();
function povoar() {
  for (const a of meus) if (a.dead && a.deadT > 20 || !G.actors.includes(a)) meus.delete(a);
  const n = k => { let c = 0; for (const a of meus) if (a.kind === k && !a.dead) c++; return c; };
  const cur = G.velhoOeste.curral, rua = { x: CX, z: SZ, r: 120 };
  const quer = [['cavalo', 4, cur, hasQA('horse')], ['vaca', 3, cur, hasQA('cow')], ['civil', 8, rua, true]];
  for (const [k, max, home, ok] of quer) {
    if (!ok || n(k) >= max) continue;
    const x = k === 'civil' ? R.x0 + 30 + Math.random() * (R.x1 - R.x0 - 60) : home.x + rand(-home.r, home.r) * 0.6;
    const z = k === 'civil' ? SZ + (Math.random() < 0.5 ? -1 : 1) * (RUA_W / 2 + 1.5) : home.z + rand(-home.r, home.r) * 0.6;
    const a = spawnActor(k, x, z); a.home = k === 'civil' ? { x, z, r: 25 } : { x: home.x, z: home.z, r: home.r * 0.7 }; a.fazenda = true; a.pos.y = alturaComPlatos(x, z); meus.add(a);
    return;
  }
}

// ---------------------------------------------------------------- interiores: saloon e casa de madeira
const { IX, IZ, BUILD, PROPS, PROP_URL, DEPTH, HOOKS, NAMES, prop, col, room, lights, canvasTex, planks } = INTERIOR;
PROP_URL.oeste_mesa = URL + 'mesa.glb'; PROP_URL.oeste_sofa = URL + 'sofa.glb'; PROP_URL.oeste_cabana_int = URL + 'cabana_int.glb';
PROPS.saloon_oeste = ['oeste_mesa', 'oeste_sofa', 'WoodenChair_01', 'potted_plant_01'];
PROPS.casa_oeste = ['oeste_cabana_int'];
DEPTH.saloon_oeste = 14; DEPTH.casa_oeste = 7;
if (NAMES) { NAMES.saloon_oeste = 'entrar no <b>Saloon Rio Seco</b>'; NAMES.casa_oeste = 'entrar na <b>casa de madeira</b>'; }
const tabuas = (x, w, h) => { for (let i = 0; i < 10; i++) { const v = 70 + Math.random() * 25; x.fillStyle = `rgb(${v + 40},${v + 12},${v - 18})`; x.fillRect(0, i * h / 10, w, h / 10); x.fillStyle = 'rgba(20,10,4,.7)'; x.fillRect(0, i * h / 10, w, 2); } for (let k = 0; k < 400; k++) { x.fillStyle = `rgba(30,15,5,${Math.random() * 0.15})`; x.fillRect(Math.random() * w, Math.random() * h, 30 + Math.random() * 60, 1); } };
const papel = (x, w, h) => { x.fillStyle = '#6b2a24'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(230,190,120,.22)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.beginPath(); x.arc(i * w / 8 + w / 16, j * h / 8 + h / 16 + (i % 2) * h / 16, 9, 0, Math.PI * 2); x.fill(); } for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(40,10,8,.35)'; x.fillRect(i * w / 8, 0, 3, h); } };
function caixaM(root, w, h, d, cor, x, y, z, solido = true) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.7 })); m.position.set(IX + x, y, IZ + z); m.castShadow = m.receiveShadow = true; root.add(m); if (solido) col(root, IX + x - w / 2, IZ + z - d / 2, IX + x + w / 2, IZ + z + d / 2, y + h / 2); return m; }
function modelo(root, id, alvo, x, z, ry = 0, y = 0, eixo = 'xz') {
  const gl = ASSETS.gltf[id]; if (!gl) return null;
  const o = gl.scene.clone(true); o.rotation.y = ry; o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()), k = alvo / (eixo === 'y' ? s.y : Math.max(s.x, s.z));
  o.scale.multiplyScalar(k); o.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(o);
  o.position.set(IX + x - (b2.min.x + b2.max.x) / 2, y - b2.min.y, IZ + z - (b2.min.z + b2.max.z) / 2);
  o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; if (m.geometry) m.geometry.userData.shared = true; } });
  root.add(o); o.updateMatrixWorld(true); return { o, box: new THREE.Box3().setFromObject(o) };
}
BUILD.saloon_oeste = (root) => {
  const W = 16, D = 14, H = 4.4;
  const parede = new THREE.MeshStandardMaterial({ map: canvasTex('oeste_papel', 256, 256, papel, [6, 2]), roughness: 0.8 });
  room(root, W, D, H, parede, new THREE.MeshStandardMaterial({ map: canvasTex('oeste_tabua', 512, 512, tabuas, [4, 4]), roughness: 0.6 }));
  // balcão comprido de madeira escura no fundo + prateleiras de garrafas e espelho
  caixaM(root, 9, 1.1, 0.9, 0x3b2414, -1.5, 0.55, -D / 2 + 2.4); caixaM(root, 9.2, 0.07, 1.05, 0x6b4426, -1.5, 1.12, -D / 2 + 2.4, false);
  caixaM(root, 9, 0.06, 0.35, 0x4a2e18, -1.5, 1.6, -D / 2 + 0.25, false); caixaM(root, 9, 0.06, 0.35, 0x4a2e18, -1.5, 2.2, -D / 2 + 0.25, false);
  const esp = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.3), new THREE.MeshStandardMaterial({ color: 0xb8c4c8, metalness: 0.9, roughness: 0.08 })); esp.position.set(IX - 1.5, 3.1, IZ - D / 2 + 0.03); root.add(esp);
  { const cores = [0x5a2a0c, 0x2b5a1d, 0x8a6a1a, 0x1d2a5a, 0x6a1a1a, 0xd8d0b0], g = new THREE.CylinderGeometry(0.045, 0.05, 0.3, 8), im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 }), 44), m4 = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < 44; i++) { m4.makeTranslation(IX - 5.8 + (i % 22) * 0.39, i < 22 ? 1.78 : 2.38, IZ - D / 2 + 0.25); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHex(cores[i % cores.length])); } root.add(im); }
  // mesas redondas do saloon (modelo) com cadeiras, piano, sofá e palco
  for (const [x, z] of [[-4.5, 1], [0, 2.5], [4, 0.5], [-1, -1.5]]) { const r = modelo(root, 'oeste_mesa', 2.2, x, z, 0); if (r) col(root, r.box.min.x + 0.3, r.box.min.z + 0.3, r.box.max.x - 0.3, r.box.max.z - 0.3, 0.8); prop(root, 'WoodenChair_01', IX + x - 1.4, IZ + z, Math.PI / 2, 1, 0, false); prop(root, 'WoodenChair_01', IX + x + 1.4, IZ + z, -Math.PI / 2, 1, 0, false); }
  { const r = modelo(root, 'oeste_sofa', 2.3, W / 2 - 1.2, 3.5, -Math.PI / 2); if (r) col(root, r.box.min.x, r.box.min.z, r.box.max.x, r.box.max.z, 0.8); }
  caixaM(root, 1.6, 1.3, 0.6, 0x1a0f08, W / 2 - 1, 0.65, -2.5); caixaM(root, 1.5, 0.08, 0.2, 0xf2efe6, W / 2 - 1.05, 1.0, -2.15, false); // piano
  caixaM(root, 5, 0.45, 3, 0x5a3a20, W / 2 - 2.6, 0.22, -D / 2 + 1.6); // palquinho
  // cartaz de procurado
  { const t = canvasTex('procurado', 256, 340, (x, w, h) => { x.fillStyle = '#e8d6a8'; x.fillRect(0, 0, w, h); x.fillStyle = '#3a2410'; x.font = '900 44px Georgia'; x.textAlign = 'center'; x.fillText('PROCURADO', w / 2, 56); x.fillRect(48, 80, w - 96, 150); x.font = '700 26px Georgia'; x.fillText('VIVO OU MORTO', w / 2, 270); x.font = '900 34px Georgia'; x.fillText('R$ 5.000', w / 2, 315); }, [1, 1]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); m.position.set(IX - W / 2 + 0.03, 1.9, IZ + 1); m.rotation.y = Math.PI / 2; root.add(m); }
  // garçom atrás do balcão
  const a = spawnActor('civil', IX - 1.5, IZ - D / 2 + 1.3, { label: 'Barman' }); a.stay = true; a.yaw = 0; a.inside = true; root.userData.npc.push(a); root.userData.barman = a;
  lights(root, [[-4, 0, 3.6], [3, 2, 3.6], [-1.5, -4.5, 3.4]], 0xffc98a, 26);
};
HOOKS.saloon_oeste = {
  onEnter() { announce('🥃 SALOON RIO SECO', 'balcão: E para tomar uma dose (R$ 20)', '#ffb347'); },
  near(I, P) {
    if (Math.abs(P.pos.x - (IX - 1.5)) < 4.6 && P.pos.z < IZ - 14 / 2 + 3.9 && P.pos.z > IZ - 14 / 2 + 2.6) {
      const b = I.root.userData.barman; if (b?.dead) return null;
      return { help: 'Aperte <kbd>E</kbd> para tomar uma dose (R$ 20, +25 de vida).', act: () => {
        if ((G.money || 0) < 20) { b?.say?.('Sem dinheiro, sem bebida, forasteiro.', 3); return; }
        addMoney(-20); const P2 = G.player; P2.hp = Math.min(P2.maxHp || 100, (P2.hp || 0) + 25); sfx.click?.(); b?.say?.(['Saúde!', 'Essa é da casa… brincadeira, são 20.', 'Cuidado com o xerife.'][Math.floor(Math.random() * 3)], 3);
        G.shake = Math.max(G.shake || 0, 0.15);
      } };
    }
    return null;
  },
};
BUILD.casa_oeste = (root) => {
  // cabana por dentro (modelo "Log Cabin Interior": lareira, sofá, cama, mesa, tapetes) dentro de uma casca de troncos
  const W = 6.4, D = 7, H = 3.4;
  const tora = new THREE.MeshStandardMaterial({ map: canvasTex('oeste_tora', 256, 256, (x, w, h) => { for (let i = 0; i < 8; i++) { const v = 60 + Math.random() * 20; const g = x.createLinearGradient(0, i * h / 8, 0, (i + 1) * h / 8); g.addColorStop(0, `rgb(${v + 20},${v},${v - 20})`); g.addColorStop(0.5, `rgb(${v + 50},${v + 25},${v})`); g.addColorStop(1, `rgb(${v},${v - 15},${v - 30})`); x.fillStyle = g; x.fillRect(0, i * h / 8, w, h / 8); } }, [3, 2]), roughness: 0.85 });
  room(root, W, D, H, tora, new THREE.MeshStandardMaterial({ map: canvasTex('oeste_tabua', 512, 512, tabuas, [2, 2]), roughness: 0.6 }));
  const r = modelo(root, 'oeste_cabana_int', D - 0.6, 0, -0.1, 0);
  if (r) { // o chão do modelo fica um pouco acima do piso; os móveis maiores ganham colisão por peça
    r.o.traverse(m => { if (!m.isMesh) return; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); const h = b.max.y - b.min.y; if (h > 0.4 && h < 2.4 && (b.max.x - b.min.x) < 3 && (b.max.z - b.min.z) < 3 && (b.max.x - b.min.x) * (b.max.z - b.min.z) > 0.15 && Math.abs((b.min.z + b.max.z) / 2 - (IZ + D / 2 - 1.3)) > 1.2) col(root, b.min.x, b.min.z, b.max.x, b.max.z, b.max.y); });
  }
  lights(root, [[0, 0, 2.8], [-1.5, -2.2, 1.2]], 0xffc890, 10);
};

// ---------------------------------------------------------------- liga tudo
G.velhoOeste = {
  ir: () => irPara(R.x1 - 10, SZ, -Math.PI / 2),
  saloon: () => { const d = portas.find(p => p.type === 'saloon_oeste'); if (d) irPara(d.x + d.nx * 3, d.z + d.nz * 3, Math.atan2(-d.nx, -d.nz)); else G.velhoOeste.ir(); },
  marcar: () => (G.waypoint = { x: R.x1 - 5, z: SZ, name: 'Vila Rio Seco' }),
  R, SZ, portas, plato: () => plato,
};
quandoIniciar(() => { montarBase(); }, 5);
let tPop = 0;
onFrame(dt => {
  if (!raiz || !G.camera) return;
  const c = G.camera.position, d = Math.hypot(c.x - CX, c.z - SZ);
  if (!pedindo && !leve() && d < 1000) carregar();
  if ((tPop -= dt) <= 0) { tPop = 0.6; if (d < 260 && !G.interior) { try { povoar(); } catch (e) { console.warn('[velho oeste] povo', e); } } }
});
