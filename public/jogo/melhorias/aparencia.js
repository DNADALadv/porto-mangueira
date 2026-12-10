// Battle Boys — APARÊNCIA do herói (vindo do jogo Unity): loja de roupas, barbearia/salão e estúdio de tatuagem.
//   G.aparencia.abrir('roupas' | 'salao' | 'tatuagem')  → abre o menu (setas/W S escolhem, ENTER compra,
//                                                         A D / ← → giram o personagem, ESC ou E saem)
//   G.aparencia.aplicar(model)                          → reaplica o visual salvo num herói (re)construído
// Como funciona (leve para o Intel Iris Xe: nada de malha nova pesada, nada de textura gigante):
// - roupas: cada vértice do corpo sabe a que região pertence pelos pesos do esqueleto (tronco/braço/antebraço,
//   quadril/coxa/canela, pé). Um atributo por vértice diz a cor da peça e se ela cobre a pele; o shader troca a
//   cor da pele pela cor da roupa mantendo o relevo da textura original. Óculos e boné são feitos por código.
// - salão: o mesmo cabelo do herói (Quaternius, CC0) deformado em cortes diferentes + tintura sobre uma versão
//   em tons de cinza da textura do cabelo (multiplicar cor sobre o castanho não deixava ficar loiro).
// - tatuagem: os desenhos (feitos por código para o jogo Unity) são "pintados" numa cópia 1024×1024 da textura
//   da pele, por projeção plana em cada lugar do corpo — a tatuagem acompanha o corpo, a sombra e as animações.
// O visual e as peças compradas ficam salvos no localStorage ('pm_aparencia') e voltam ao renascer/trocar herói.
import { G, THREE, sfx } from '../engine.js';
import { announce, feed } from '../hud.js';

const CHAVE = 'pm_aparencia';
const DIR_TATU = '/jogo/assets/unity/aparencia/tatuagens/';

// ------------------------------------------------------------------ catálogo
const CORES_ROUPA = {
  preto: ['Preto', 0x303033], branco: ['Branco', 0xf2f2f2], vermelho: ['Vermelho', 0xc4161c], azul: ['Azul', 0x1f4fb8],
  verde: ['Verde-bandeira', 0x1f8a3a], amarelo: ['Amarelo-canarinho', 0xf2c418], cinza: ['Cinza', 0x7a7d82], rosa: ['Rosa', 0xe46aa0],
  laranja: ['Laranja', 0xe8741c], roxo: ['Roxo', 0x6a2fb0], jeans: ['Jeans', 0x3b5578], caqui: ['Cáqui', 0xb59a6a],
  militar: ['Verde-militar', 0x4b5a32], neon: ['Verde-neon', 0x7cff3a], marrom: ['Marrom', 0x5a3a22],
};
const CAMISA_ESTILOS = { longa: ['Manga longa', 0, 'cobre os braços inteiros'], camiseta: ['Camiseta', 150, 'manga curta — mostra o antebraço'], regata: ['Regata', 120, 'mostra os braços (e as tatuagens)'], nenhuma: ['Sem camisa', 0, 'peito de fora, estilo praia'] };
const CAMISA_CORES = { preto: 0, branco: 90, vermelho: 110, azul: 110, verde: 120, amarelo: 120, cinza: 80, rosa: 110, laranja: 110, roxo: 120 };
const CALCA_ESTILOS = { calca: ['Calça comprida', 0, 'clássica'], bermuda: ['Bermuda', 110, 'até o joelho — mostra a panturrilha'] };
const CALCA_CORES = { preto: 0, jeans: 140, caqui: 120, branco: 120, cinza: 100, militar: 130, vermelho: 150, marrom: 110 };
const TENIS_CORES = { preto: 0, branco: 200, vermelho: 220, azul: 220, amarelo: 220, neon: 250, rosa: 220 };
const OCULOS = { escuro: ['Óculos escuros', 250, 0x111114, 0x1a1a1a], aviador: ['Óculos aviador dourado', 380, 0x3a2a12, 0xd4a640], espelhado: ['Óculos espelhado azul', 320, 0x2a6ad8, 0xc8c8c8] };
const BONES = { preto: 180, vermelho: 180, azul: 180, branco: 180, verde: 180, amarelo: 180, rosa: 200 };

const CORTES = {
  repartido: ['Repartido (clássico)', 40, 'o corte de sempre'], curto: ['Curtinho', 40, 'rente, arrumado'],
  topete: ['Topete', 60, 'franja levantada'], moicano: ['Moicano', 80, 'laterais raspadas'],
  volumoso: ['Black power', 80, 'volume total'], raspado: ['Raspado na máquina', 30, 'máquina zero'],
};
// tintura: [nome, preço, cor; null = cor natural da textura]; 'sob' = sobrancelha acompanha
const TINTAS = {
  natural: ['Castanho natural', 50, null, true], preto: ['Preto', 50, 0x1c1714, true], castanho: ['Castanho claro', 70, 0x6a4428, true],
  loiro: ['Loiro', 120, 0xe0bb72, true], ruivo: ['Ruivo', 120, 0xb4481e, true], grisalho: ['Grisalho', 100, 0xa8a8a8, true],
  platinado: ['Platinado', 150, 0xf2efe6, false], azul: ['Azul', 180, 0x2a5bd8, false], rosa: ['Rosa', 180, 0xe8559a, false],
  verde: ['Verde', 180, 0x2fbe4a, false], roxo: ['Roxo', 180, 0x7a3ad0, false], vermelho: ['Vermelho', 180, 0xd0202a, false],
};

const DESENHOS = { ancora: 'Âncora', caveira: 'Caveira', coracao_mae: 'Coração "Mãe"', cruz: 'Cruz', estrela_nautica: 'Estrela náutica', infinito_fe: 'Infinito "Fé"', mandala: 'Mandala', onda: 'Onda', raio: 'Raio', rosa_dos_ventos: 'Rosa dos ventos', teia: 'Teia', tribal: 'Tribal' };
// lugares (corpo em pose T, olhando para +Z; a direita do personagem é -X):
// ossos da região, vizinhos aceitos, lado de fora, "para cima" do desenho, tamanho (m), preço
const LUGARES = {
  braco_d: { nome: 'Braço direito', ossos: ['upperarm_r'], perto: ['clavicle_r', 'lowerarm_r'], fora: [0, 1, 0.25], cima: [1, 0, 0], tam: 0.13, preco: 350 },
  braco_e: { nome: 'Braço esquerdo', ossos: ['upperarm_l'], perto: ['clavicle_l', 'lowerarm_l'], fora: [0, 1, 0.25], cima: [-1, 0, 0], tam: 0.13, preco: 350 },
  antebraco_d: { nome: 'Antebraço direito', ossos: ['lowerarm_r'], perto: ['upperarm_r', 'hand_r'], fora: [0, 0.6, 0.8], cima: [1, 0, 0], tam: 0.11, preco: 300 },
  antebraco_e: { nome: 'Antebraço esquerdo', ossos: ['lowerarm_l'], perto: ['upperarm_l', 'hand_l'], fora: [0, 0.6, 0.8], cima: [-1, 0, 0], tam: 0.11, preco: 300 },
  peito: { nome: 'Peito', ossos: ['spine_03', 'spine_02'], centro: ['spine_03'], perto: ['clavicle_l', 'clavicle_r', 'spine_01', 'neck_01'], fora: [0, 0, 1], cima: [0, 1, 0], tam: 0.22, preco: 600 },
  costas: { nome: 'Costas', ossos: ['spine_03', 'spine_02', 'spine_01'], centro: ['spine_03', 'spine_02'], perto: ['clavicle_l', 'clavicle_r', 'neck_01', 'pelvis'], fora: [0, 0, -1], cima: [0, 1, 0], tam: 0.32, preco: 800 },
  panturrilha_d: { nome: 'Panturrilha direita', ossos: ['calf_r'], perto: ['thigh_r', 'foot_r'], fora: [-0.25, 0, -1], cima: [0, 1, 0], tam: 0.11, preco: 300 },
  panturrilha_e: { nome: 'Panturrilha esquerda', ossos: ['calf_l'], perto: ['thigh_l', 'foot_l'], fora: [0.25, 0, -1], cima: [0, 1, 0], tam: 0.11, preco: 300 },
};

// ------------------------------------------------------------------ estado salvo
const PADRAO = () => ({
  camisa: { estilo: 'longa', cor: 'preto' }, calca: { estilo: 'calca', cor: 'preto' }, tenis: 'preto', oculos: null, bone: null,
  cabelo: { corte: 'repartido', tinta: 'natural' }, tatu: {},
});
const DONOS_INICIAIS = ['camisa:longa', 'camisa:nenhuma', 'camisa:cor:preto', 'calca:calca', 'calca:cor:preto', 'tenis:preto'];
let salvo = carregar();
function carregar() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch {}
  const p = PADRAO(), l = s.look || {};
  const look = { ...p, ...l, camisa: { ...p.camisa, ...l.camisa }, calca: { ...p.calca, ...l.calca }, cabelo: { ...p.cabelo, ...l.cabelo }, tatu: { ...(l.tatu || {}) } };
  // valida (catálogo pode ter mudado)
  if (!CAMISA_ESTILOS[look.camisa.estilo]) look.camisa.estilo = 'longa'; if (!CORES_ROUPA[look.camisa.cor]) look.camisa.cor = 'preto';
  if (!CALCA_ESTILOS[look.calca.estilo]) look.calca.estilo = 'calca'; if (!CORES_ROUPA[look.calca.cor]) look.calca.cor = 'preto';
  if (!CORES_ROUPA[look.tenis]) look.tenis = 'preto'; if (look.oculos && !OCULOS[look.oculos]) look.oculos = null; if (look.bone && !BONES[look.bone]) look.bone = null;
  if (!CORTES[look.cabelo.corte]) look.cabelo.corte = 'repartido'; if (!TINTAS[look.cabelo.tinta]) look.cabelo.tinta = 'natural';
  for (const k of Object.keys(look.tatu)) if (!LUGARES[k] || !DESENHOS[look.tatu[k]]) delete look.tatu[k];
  return { look, donos: new Set([...DONOS_INICIAIS, ...(Array.isArray(s.donos) ? s.donos : [])]) };
}
function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify({ v: 1, look: salvo.look, donos: [...salvo.donos] })); } catch {} }
const copia = o => JSON.parse(JSON.stringify(o));

// ------------------------------------------------------------------ achar as peças do herói
function partes(model) {
  const raiz = model?.root || model; if (!raiz?.traverse) return null;
  let corpo = null, cabelo = null; const sob = [];
  raiz.traverse(o => {
    if (!o.isSkinnedMesh) return;
    if (o.userData.corpoHeroi || (!corpo && o.material?.name?.startsWith('MI_Superhero'))) corpo ||= o;
    else if (o.userData.cabeloHeroi) cabelo = o;
    else if (o.material?.name?.startsWith('MI_Hair')) { if (/hair/i.test(o.name) && !cabelo) cabelo = o; else sob.push(o); }
  });
  return corpo ? { raiz, corpo, cabelo, sob } : null;
}

// ------------------------------------------------------------------ regiões do corpo (uma vez só)
const CAT = n => /^(spine_0\d|clavicle_[lr])$/.test(n) ? 0 : /^upperarm_/.test(n) ? 1 : /^lowerarm_/.test(n) ? 2 : n === 'pelvis' ? 3 : /^thigh_/.test(n) ? 4 : /^calf_/.test(n) ? 5 : /^(foot|ball)_/.test(n) ? 6 : -1;
let REG = null; // { n, w: Float32Array(n*7), tBraco, tCoxa, osso: string[] (dominante), pos, nrm, uv, idx }
function regioes(mesh) {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count;
  if (REG && REG.n === n) return REG;
  const bones = mesh.skeleton.bones, invBind = new THREE.Matrix4().copy(mesh.bindMatrix).invert();
  const posOsso = nome => { const i = bones.findIndex(b => b.name === nome); if (i < 0) return null; return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(mesh.skeleton.boneInverses[i]).invert()).applyMatrix4(invBind); };
  const seg = s => [posOsso('upperarm_' + s), posOsso('lowerarm_' + s), posOsso('thigh_' + s), posOsso('calf_' + s)];
  const S = { l: seg('l'), r: seg('r') };
  const w = new Float32Array(n * 7), tBraco = new Float32Array(n), tCoxa = new Float32Array(n), osso = new Array(n), pos = g.attributes.position;
  const v = new THREE.Vector3(), ab = new THREE.Vector3();
  const t = (a, b) => { if (!a || !b) return 0.5; ab.subVectors(b, a); return THREE.MathUtils.clamp(v.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); };
  for (let i = 0; i < n; i++) {
    let melhor = -1, nome = '';
    for (let k = 0; k < 4; k++) {
      const p = sw.getComponent(i, k); if (p <= 0) continue;
      const nm = bones[si.getComponent(i, k)]?.name || '', c = CAT(nm);
      if (c >= 0) w[i * 7 + c] += p;
      if (p > melhor) { melhor = p; nome = nm; }
    }
    osso[i] = nome; v.fromBufferAttribute(pos, i);
    const lado = v.x < 0 ? S.r : S.l; // direita do personagem = -X
    tBraco[i] = t(lado[0], lado[1]); tCoxa[i] = t(lado[2], lado[3]);
  }
  return (REG = { n, w, tBraco, tCoxa, osso });
}

// ------------------------------------------------------------------ roupas (atributo por vértice + shader)
const _c = new THREE.Color();
const EXTRA = new WeakMap(); // material do corpo -> { mapaOrig (uniforme), mapaPele }; fora do userData (que é clonado via JSON)
const CAB_ORIG = new WeakMap(); // material do cabelo/sobrancelha deste herói -> textura original
function corLin(hex) { return _c.setHex(hex); } // THREE.Color já converte sRGB → linear
function pintarRoupa(mesh, look) {
  const R = regioes(mesh), g = mesh.geometry, n = R.n;
  let at = g.attributes.aRoupa;
  if (!at || at.count !== n) { at = new THREE.BufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('aRoupa', at); }
  const cs = look.camisa.estilo, cl = look.calca.estilo;
  const cc = corLin(CORES_ROUPA[look.camisa.cor][1]).toArray(), cp = corLin(CORES_ROUPA[look.calca.cor][1]).toArray(), ct = corLin(CORES_ROUPA[look.tenis][1]).toArray();
  const a = at.array, w = R.w;
  for (let i = 0; i < n; i++) {
    const o = i * 7;
    const mc = cs === 'nenhuma' ? 0 : w[o] + w[o + 1] * (cs === 'longa' || (cs === 'camiseta' && R.tBraco[i] < 0.5) ? 1 : 0) + w[o + 2] * (cs === 'longa' ? 1 : 0);
    const mp = w[o + 3] + w[o + 4] * (cl === 'calca' || R.tCoxa[i] < 0.8 ? 1 : 0) + w[o + 5] * (cl === 'calca' ? 1 : 0);
    const mt = w[o + 6], tot = mc + mp + mt, j = i * 4;
    if (tot <= 0.5) { a[j] = a[j + 1] = a[j + 2] = 1; a[j + 3] = 0; continue; }
    const c = mt >= mc && mt >= mp ? ct : mp >= mc ? cp : cc;
    a[j] = c[0]; a[j + 1] = c[1]; a[j + 2] = c[2]; a[j + 3] = 1;
  }
  at.needsUpdate = true;
  const m = mesh.material;
  if (!EXTRA.has(m)) {
    EXTRA.set(m, { mapaOrig: { value: m.map }, mapaPele: m.map });
    m.vertexColors = false; // a cor agora vem do aRoupa
    m.onBeforeCompile = sh => {
      sh.uniforms.mapaOrig = EXTRA.get(m).mapaOrig;
      sh.vertexShader = 'attribute vec4 aRoupa;\nvarying vec4 vRoupa;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoupa = aRoupa;');
      sh.fragmentShader = 'varying vec4 vRoupa;\nuniform sampler2D mapaOrig;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  if (vRoupa.a > 0.001) { // roupa: cor da peça com o relevo (claro/escuro) da pele original — sem tatuagem por baixo
    float lumR = dot(texture2D(mapaOrig, vMapUv).rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(diffuseColor.rgb, vRoupa.rgb * (0.5 + 0.9 * lumR), vRoupa.a);
  }
#endif`);
    };
    m.customProgramCacheKey = () => 'aparencia-roupa-1';
    m.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ acessórios (feitos por código, presos ao osso da cabeça)
const geoCache = {};
function acessorios(p, look) {
  const mesh = p.corpo, bones = mesh.skeleton.bones, hi = bones.findIndex(b => b.name === 'Head'); if (hi < 0) return;
  const head = bones[hi];
  let grupo = head.children.find(c => c.userData.acessoriosHeroi);
  if (!grupo) {
    grupo = new THREE.Group(); grupo.userData.acessoriosHeroi = true;
    // as peças são montadas no espaço do corpo em repouso (metros, frente +Z); esta matriz leva para o osso
    new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[hi], mesh.bindMatrix).decompose(grupo.position, grupo.quaternion, grupo.scale);
    head.add(grupo);
  }
  const chave = (look.oculos || '-') + '|' + (look.bone || '-');
  if (grupo.userData.chave === chave) return;
  grupo.userData.chave = chave;
  for (const c of [...grupo.children]) { grupo.remove(c); c.traverse(o => o.material?.dispose?.()); }
  const sombra = o => { o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.frustumCulled = false; } }); return o; };
  if (look.oculos) {
    const [, , lente, arm] = OCULOS[look.oculos];
    const mL = new THREE.MeshStandardMaterial({ color: lente, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.92 });
    const mA = new THREE.MeshStandardMaterial({ color: arm, roughness: 0.3, metalness: look.oculos === 'escuro' ? 0.2 : 0.9 });
    const g = new THREE.Group();
    const disco = geoCache.disco ||= new THREE.CylinderGeometry(0.021, 0.021, 0.003, 20).rotateX(Math.PI / 2);
    const aro = geoCache.aro ||= new THREE.TorusGeometry(0.0215, 0.0022, 6, 24);
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(disco, mL); l.position.set(s * 0.033, 1.701, 0.112); l.scale.set(1, 0.85, 1); g.add(l);
      const r = new THREE.Mesh(aro, mA); r.position.copy(l.position); r.scale.set(1, 0.85, 1); g.add(r);
      const h = new THREE.Mesh(geoCache.haste ||= new THREE.BoxGeometry(0.004, 0.004, 0.11), mA); h.position.set(s * 0.079, 1.706, 0.058); h.rotation.y = s * 0.12; g.add(h);
      const e = new THREE.Mesh(geoCache.dob ||= new THREE.BoxGeometry(0.026, 0.004, 0.004), mA); e.position.set(s * 0.065, 1.706, 0.111); g.add(e);
    }
    const ponte = new THREE.Mesh(geoCache.ponte ||= new THREE.BoxGeometry(0.022, 0.003, 0.003), mA); ponte.position.set(0, 1.709, 0.116); g.add(ponte);
    grupo.add(sombra(g));
  }
  if (look.bone) {
    const cor = CORES_ROUPA[look.bone]?.[1] ?? 0x222222;
    const m = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.85 }), m2 = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    const g = new THREE.Group();
    const cupula = new THREE.Mesh(geoCache.cupula ||= new THREE.SphereGeometry(0.1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), m);
    cupula.position.set(0, 1.752, -0.012); cupula.scale.set(1.0, 0.92, 1.1); g.add(cupula);
    const aba = new THREE.Mesh(geoCache.aba ||= new THREE.CylinderGeometry(0.088, 0.088, 0.006, 22, 1, false, -Math.PI / 2, Math.PI), m);
    aba.position.set(0, 1.757, 0.05); aba.scale.set(0.95, 1, 1.05); aba.rotation.x = 0.12; g.add(aba);
    const sob = new THREE.Mesh(geoCache.abaSob ||= new THREE.CylinderGeometry(0.087, 0.087, 0.002, 22, 1, false, -Math.PI / 2, Math.PI), m2);
    sob.position.set(0, 1.7535, 0.05); sob.scale.copy(aba.scale); sob.rotation.x = 0.12; g.add(sob);
    const botao = new THREE.Mesh(geoCache.botao ||= new THREE.SphereGeometry(0.008, 8, 6), m); botao.position.set(0, 1.845, -0.012); g.add(botao);
    grupo.add(sombra(g));
  }
}

// ------------------------------------------------------------------ cabelo: cortes (deformação) e tintura
const cortesGeo = new Map(); // corte -> geometria (compartilhada entre heróis)
const C_CAB = new THREE.Vector3(0, 1.72, -0.015); // centro da cabeça (espaço do corpo)
function geoCorte(orig, corte) {
  if (corte === 'repartido') return orig;
  const k = orig.uuid + corte; if (cortesGeo.has(k)) return cortesGeo.get(k);
  const g = orig.clone(), p = g.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3();
  const ss = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); d.subVectors(v, C_CAB);
    const h = THREE.MathUtils.clamp((v.y - 1.66) / 0.18, 0, 1);
    if (corte === 'curto') v.copy(C_CAB).addScaledVector(d, 0.94);
    else if (corte === 'volumoso') { v.copy(C_CAB).addScaledVector(d, 1 + 0.55 * Math.pow(h, 0.8)); v.y += 0.02 * h; }
    else if (corte === 'topete') { const f = ss(-0.01, 0.07, v.z) * ss(1.73, 1.82, v.y); v.y += 0.05 * f; v.z += 0.028 * f; }
    else if (corte === 'moicano') { const t = ss(0.016, 0.038, Math.abs(v.x)); v.copy(C_CAB).addScaledVector(d, (1 + 0.45 * h) * (1 - t) + 0.8 * t); v.y += 0.035 * h * (1 - t); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true; g.computeBoundingSphere();
  cortesGeo.set(k, g); return g;
}
let texCinza = null;
function texturaCinza(map) {
  if (texCinza) return texCinza;
  const img = map?.image; if (!img) return null;
  try {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, N, N);
    const d = cx.getImageData(0, 0, N, N), a = d.data;
    let soma = 0; for (let i = 0; i < a.length; i += 4) soma += a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
    const med = soma / (a.length / 4) || 1;
    for (let i = 0; i < a.length; i += 4) { const l = Math.min(255, ((a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) / med) * 190); a[i] = a[i + 1] = a[i + 2] = l; }
    cx.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.channel = map.channel;
    return (texCinza = t);
  } catch (e) { console.warn('[aparencia] cabelo cinza', e); return null; }
}
function tingir(mesh, tinta, segue) {
  const m = mesh.material; if (!m) return;
  if (!CAB_ORIG.has(m)) { mesh.material = m.clone(); CAB_ORIG.set(mesh.material, m.map); } // material próprio deste herói
  const mt = mesh.material, [, , cor] = TINTAS[tinta] || TINTAS.natural, natural = cor == null || !segue;
  const cinza = natural ? null : texturaCinza(CAB_ORIG.get(mt));
  if (natural || !cinza) { mt.map = CAB_ORIG.get(mt); mt.color.setHex(0x2b1d14); } // castanho-escuro original do heroi.js
  else { mt.map = cinza; mt.color.setHex(cor); }
}
function pentear(p, look) {
  const cab = p.cabelo, c = look.cabelo;
  if (cab) {
    cab.userData.geoOrig ||= cab.geometry;
    let corte = c.corte;
    if (look.bone && corte !== 'raspado') corte = 'curto'; // com boné o cabelo fica por baixo
    cab.visible = corte !== 'raspado';
    cab.geometry = geoCorte(cab.userData.geoOrig, corte);
    tingir(cab, c.tinta, true);
  }
  for (const s of p.sob) tingir(s, c.tinta, TINTAS[c.tinta]?.[3]);
}

// ------------------------------------------------------------------ tatuagens (pintadas na textura da pele)
const imgs = {};
function carregarImg(nome) {
  return (imgs[nome] ||= new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = DIR_TATU + nome + '.png'; }));
}
let TRI = null; // lugar -> Float32Array [u,v,px,py] × 3 por triângulo
function triangulosLugares(mesh) {
  if (TRI) return TRI;
  const R = regioes(mesh), g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, I = g.index;
  if (!N || !UV || !I) return (TRI = {});
  const n = P.count, pos = new Array(n), nrm = new Array(n);
  for (let i = 0; i < n; i++) { pos[i] = new THREE.Vector3().fromBufferAttribute(P, i); nrm[i] = new THREE.Vector3().fromBufferAttribute(N, i).normalize(); }
  TRI = {};
  for (const [id, L] of Object.entries(LUGARES)) {
    const fora = new THREE.Vector3(...L.fora).normalize(), reg = new Set(L.ossos), meio = new Set(L.centro || L.ossos), ok = new Set([...L.ossos, ...L.perto]);
    const c = new THREE.Vector3(); let cnt = 0;
    for (let i = 0; i < n; i++) if (meio.has(R.osso[i]) && nrm[i].dot(fora) > 0.5) { c.add(pos[i]); cnt++; } // centro do desenho (peito: só a parte de cima)
    if (cnt < 10) { TRI[id] = new Float32Array(0); continue; }
    c.divideScalar(cnt);
    const cima = new THREE.Vector3(...L.cima).projectOnPlane(fora).normalize();
    const dir = new THREE.Vector3().crossVectors(cima, fora).normalize(); // direita de quem olha a tatuagem
    const out = [], d = new THREE.Vector3();
    const pr = i => { d.subVectors(pos[i], c); return [d.dot(dir) / L.tam + 0.5, d.dot(cima) / L.tam + 0.5]; };
    for (let k = 0; k < I.count; k += 3) {
      const a = I.getX(k), b = I.getX(k + 1), e = I.getX(k + 2);
      let bom = true, dentro = false;
      for (const v of [a, b, e]) { if (!ok.has(R.osso[v]) || nrm[v].dot(fora) < 0.05) { bom = false; break; } if (reg.has(R.osso[v])) dentro = true; }
      if (!bom || !dentro) continue;
      const pa = pr(a), pb = pr(b), pe = pr(e);
      if (Math.max(pa[0], pb[0], pe[0]) < 0 || Math.min(pa[0], pb[0], pe[0]) > 1 || Math.max(pa[1], pb[1], pe[1]) < 0 || Math.min(pa[1], pb[1], pe[1]) > 1) continue;
      for (const [v, q] of [[a, pa], [b, pb], [e, pe]]) out.push(UV.getX(v), UV.getY(v), q[0], q[1]);
    }
    TRI[id] = new Float32Array(out);
  }
  return TRI;
}
const peles = new Map(); // chave das tatuagens -> CanvasTexture (poucas, reaproveitadas ao renascer)
async function texturaTatuada(mesh, tatu) {
  const chave = Object.keys(tatu).sort().map(k => k + '=' + tatu[k]).join(',');
  if (peles.has(chave)) { const t = peles.get(chave); peles.delete(chave); peles.set(chave, t); return t; }
  const base = EXTRA.get(mesh.material)?.mapaPele, T = triangulosLugares(mesh);
  const lista = await Promise.all(Object.entries(tatu).map(async ([l, d]) => [l, await carregarImg(d)]));
  if (peles.has(chave)) return peles.get(chave);
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const cx = cv.getContext('2d'); cx.drawImage(base.image, 0, 0, S, S);
  for (const [l, img] of lista) {
    const tri = T[l]; if (!img || !tri) continue;
    const W = img.width, H = img.height;
    cx.globalAlpha = 0.9; // tinta um pouco translúcida (parece pele)
    for (let k = 0; k + 11 < tri.length; k += 12) {
      // destino (pixels da textura da pele) e origem (pixels do desenho)
      const dx = [tri[k] * S, tri[k + 4] * S, tri[k + 8] * S], dy = [tri[k + 1] * S, tri[k + 5] * S, tri[k + 9] * S];
      const sx = [tri[k + 2] * W, tri[k + 6] * W, tri[k + 10] * W], sy = [(1 - tri[k + 3]) * H, (1 - tri[k + 7]) * H, (1 - tri[k + 11]) * H];
      const den = sx[0] * (sy[1] - sy[2]) + sx[1] * (sy[2] - sy[0]) + sx[2] * (sy[0] - sy[1]); if (Math.abs(den) < 1e-6) continue;
      // transformação afim origem -> destino
      const a = (dx[0] * (sy[1] - sy[2]) + dx[1] * (sy[2] - sy[0]) + dx[2] * (sy[0] - sy[1])) / den;
      const c = (dx[0] * (sx[2] - sx[1]) + dx[1] * (sx[0] - sx[2]) + dx[2] * (sx[1] - sx[0])) / den;
      const e = (dx[0] * (sx[1] * sy[2] - sx[2] * sy[1]) + dx[1] * (sx[2] * sy[0] - sx[0] * sy[2]) + dx[2] * (sx[0] * sy[1] - sx[1] * sy[0])) / den;
      const b = (dy[0] * (sy[1] - sy[2]) + dy[1] * (sy[2] - sy[0]) + dy[2] * (sy[0] - sy[1])) / den;
      const d = (dy[0] * (sx[2] - sx[1]) + dy[1] * (sx[0] - sx[2]) + dy[2] * (sx[1] - sx[0])) / den;
      const f = (dy[0] * (sx[1] * sy[2] - sx[2] * sy[1]) + dy[1] * (sx[2] * sy[0] - sx[0] * sy[2]) + dy[2] * (sx[0] * sy[1] - sx[1] * sy[0])) / den;
      // recorte no triângulo, alargado ~1 px para não ficar fresta entre triângulos
      const mx = (dx[0] + dx[1] + dx[2]) / 3, my = (dy[0] + dy[1] + dy[2]) / 3;
      cx.save(); cx.beginPath();
      for (let j = 0; j < 3; j++) { const ex = dx[j] - mx, ey = dy[j] - my, L = Math.hypot(ex, ey) || 1, q = (L + 1) / L; cx[j ? 'lineTo' : 'moveTo'](mx + ex * q, my + ey * q); }
      cx.closePath(); cx.clip(); cx.setTransform(a, b, c, d, e, f); cx.drawImage(img, 0, 0); cx.restore();
    }
    cx.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(cv);
  t.flipY = base.flipY; t.colorSpace = base.colorSpace; t.wrapS = base.wrapS; t.wrapT = base.wrapT; t.channel = base.channel; t.anisotropy = 4;
  peles.set(chave, t);
  // guarda só as últimas 4 (provar no estúdio gera várias); a do visual salvo nunca sai
  for (const k0 of [...peles.keys()]) { if (peles.size <= 4) break; if (k0 !== chave && k0 !== chaveSalva()) { peles.get(k0).dispose(); peles.delete(k0); } }
  return t;
}
const chaveSalva = () => Object.keys(salvo.look.tatu).sort().map(k => k + '=' + salvo.look.tatu[k]).join(',');
let seqTatu = 0;
function tatuar(mesh, tatu) {
  const m = mesh.material, base = EXTRA.get(m)?.mapaPele;
  if (!base) return;
  const seq = ++seqTatu; mesh.userData.seqTatu = seq;
  if (!Object.keys(tatu).length) { m.map = base; return; }
  texturaTatuada(mesh, tatu).then(t => { if (mesh.userData.seqTatu === seq && t) m.map = t; }).catch(e => console.warn('[aparencia] tatuagem', e));
}

// ------------------------------------------------------------------ aplicar o visual num herói
function aplicarVisual(model, look) {
  const p = partes(model); if (!p) return false;
  try {
    pintarRoupa(p.corpo, look);
    pentear(p, look);
    acessorios(p, look);
    tatuar(p.corpo, look.tatu);
  } catch (e) { console.warn('[aparencia]', e); }
  return true;
}
function aplicar(model) { return aplicarVisual(model || G.player?.model, salvo.look); }

// reaplica sozinho quando o herói do jogador é (re)construído (renascer, troca de personagem...)
let ultimo = null;
(function vigiar() {
  const m = G.player?.model, r = m?.root;
  if (r && r !== ultimo) { ultimo = r; if (m.heroi) aplicar(m); }
  requestAnimationFrame(vigiar);
})();

// ------------------------------------------------------------------ menu
const TITULOS = {
  roupas: ['LOJA DE ROUPAS', 'ROUPAS, TÊNIS E ACESSÓRIOS', 'linear-gradient(90deg,#3a1670,#7b2fd0)'],
  salao: ['BARBEARIA & SALÃO', 'CORTES E TINTURA', 'linear-gradient(90deg,#7a5a08,#d4a017)'],
  tatuagem: ['ESTÚDIO TINTA FORTE', 'TATUAGENS — ESCOLHA O LUGAR E O DESENHO', 'linear-gradient(90deg,#111,#5a0b0b)'],
};
const hex = n => '#' + n.toString(16).padStart(6, '0');
const amostra = (cor, extra = '') => `<span class="amo" style="background:${hex(cor)}">${extra}</span>`;
const emo = e => `<span class="emo">${e}</span>`;
function itens(tipo) {
  const L = [], look = salvo.look;
  // id (posse), nome, desc, preço, ícone, já em uso?, função que muda o visual, serviço (paga sempre)
  const add = o => L.push(o);
  if (tipo === 'roupas') {
    L.push({ sec: 'CAMISA — MODELO' });
    for (const [k, [nm, pr, ds]] of Object.entries(CAMISA_ESTILOS)) add({ id: 'camisa:' + k, nome: nm, desc: ds, preco: pr, icone: emo(k === 'nenhuma' ? '💪' : k === 'regata' ? '🎽' : '👕'), usando: look.camisa.estilo === k, muda: l => { l.camisa.estilo = k; } });
    L.push({ sec: 'CAMISA — COR' });
    for (const [k, pr] of Object.entries(CAMISA_CORES)) add({ id: 'camisa:cor:' + k, nome: 'Camisa ' + CORES_ROUPA[k][0].toLowerCase(), desc: look.camisa.estilo === 'nenhuma' ? 'vista uma camisa para ver a cor' : '', preco: pr, icone: amostra(CORES_ROUPA[k][1]), usando: look.camisa.cor === k, muda: l => { l.camisa.cor = k; if (l.camisa.estilo === 'nenhuma') l.camisa.estilo = 'longa'; } });
    L.push({ sec: 'CALÇA' });
    for (const [k, [nm, pr, ds]] of Object.entries(CALCA_ESTILOS)) add({ id: 'calca:' + k, nome: nm, desc: ds, preco: pr, icone: emo(k === 'bermuda' ? '🩳' : '👖'), usando: look.calca.estilo === k, muda: l => { l.calca.estilo = k; } });
    for (const [k, pr] of Object.entries(CALCA_CORES)) add({ id: 'calca:cor:' + k, nome: (look.calca.estilo === 'bermuda' ? 'Bermuda ' : 'Calça ') + CORES_ROUPA[k][0].toLowerCase(), desc: '', preco: pr, icone: amostra(CORES_ROUPA[k][1]), usando: look.calca.cor === k, muda: l => { l.calca.cor = k; } });
    L.push({ sec: 'TÊNIS' });
    for (const [k, pr] of Object.entries(TENIS_CORES)) add({ id: 'tenis:' + k, nome: 'Tênis ' + CORES_ROUPA[k][0].toLowerCase(), desc: '', preco: pr, icone: amostra(CORES_ROUPA[k][1], '👟'), usando: look.tenis === k, muda: l => { l.tenis = k; } });
    L.push({ sec: 'ACESSÓRIOS' });
    for (const [k, [nm, pr, lente]] of Object.entries(OCULOS)) add({ id: 'oculos:' + k, nome: nm, desc: '', preco: pr, icone: amostra(lente, '🕶️'), usando: look.oculos === k, muda: l => { l.oculos = k; } });
    add({ id: 'oculos:-', nome: 'Tirar os óculos', desc: '', preco: 0, gratis: true, icone: emo('🚫'), usando: !look.oculos, muda: l => { l.oculos = null; } });
    for (const [k, pr] of Object.entries(BONES)) add({ id: 'bone:' + k, nome: 'Boné ' + CORES_ROUPA[k][0].toLowerCase(), desc: '', preco: pr, icone: amostra(CORES_ROUPA[k][1], '🧢'), usando: look.bone === k, muda: l => { l.bone = k; } });
    add({ id: 'bone:-', nome: 'Tirar o boné', desc: '', preco: 0, gratis: true, icone: emo('🚫'), usando: !look.bone, muda: l => { l.bone = null; } });
  } else if (tipo === 'salao') {
    L.push({ sec: 'CORTE' });
    for (const [k, [nm, pr, ds]] of Object.entries(CORTES)) add({ id: 'corte:' + k, servico: true, nome: nm, desc: ds + (look.bone ? ' • tire o boné para ver' : ''), preco: pr, icone: emo('💈'), usando: look.cabelo.corte === k, muda: l => { l.cabelo.corte = k; } });
    L.push({ sec: 'TINTURA' });
    for (const [k, [nm, pr, cor]] of Object.entries(TINTAS)) add({ id: 'tinta:' + k, servico: true, nome: nm, desc: '', preco: pr, icone: amostra(cor ?? 0x2b1d14), usando: look.cabelo.tinta === k, muda: l => { l.cabelo.tinta = k; } });
  } else {
    for (const [lug, Lg] of Object.entries(LUGARES)) {
      L.push({ sec: Lg.nome.toUpperCase() + (look.tatu[lug] ? ' — ' + DESENHOS[look.tatu[lug]].toUpperCase() : '') });
      for (const [k, nm] of Object.entries(DESENHOS)) add({ id: 'tatu:' + lug + ':' + k, servico: true, nome: nm, desc: Lg.nome, preco: Lg.preco, icone: `<img class="tat" src="${DIR_TATU}${k}.png">`, usando: look.tatu[lug] === k, muda: l => { l.tatu[lug] = k; } });
      if (look.tatu[lug]) add({ id: 'tatu:' + lug + ':-', servico: true, nome: 'Remover a laser', desc: Lg.nome + ' — ' + DESENHOS[look.tatu[lug]], preco: Math.round(Lg.preco * 0.5), icone: emo('✨'), usando: false, muda: l => { delete l.tatu[lug]; } });
    }
  }
  return L;
}

let aberto = null, sel = 0, lista = [], giro = Math.PI, girou = null;
function estilos() {
  if (document.getElementById('aparenciaCss')) return;
  const st = document.createElement('style'); st.id = 'aparenciaCss';
  st.textContent = `
  #aparencia { z-index: 36; background: rgba(0,0,0,.35); align-items: flex-start; justify-content: flex-start; padding: 60px; pointer-events: auto; }
  #aparencia .panel { width: 560px; max-height: calc(100vh - 120px); display: flex; flex-direction: column; background: rgba(12,12,16,.94); border-radius: 4px; overflow: hidden; box-shadow: 0 10px 40px #000; color: #fff; }
  #aparencia .hd { padding: 18px 22px; font: italic 900 32px 'Arial Black', Arial; letter-spacing: 1px; }
  #aparencia .sub { padding: 8px 22px; background: #000; color: #ccc; font-weight: 700; display: flex; justify-content: space-between; }
  #aparencia .list { overflow-y: auto; flex: 1; }
  #aparencia .sec { padding: 8px 22px 4px; font: 900 12px Arial; letter-spacing: 2px; color: #ff6b6b; background: #0006; }
  #aparencia .it { display: grid; grid-template-columns: 70px 1fr auto; gap: 14px; align-items: center; padding: 8px 22px; border-bottom: 1px solid #ffffff10; cursor: pointer; }
  #aparencia .it:hover, #aparencia .it.sel { background: rgba(255,255,255,.12); }
  #aparencia .it .emo { font-size: 28px; }
  #aparencia .it .amo { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 30px; border-radius: 4px; border: 2px solid #ffffff40; font-size: 16px; }
  #aparencia .it .tat { width: 46px; height: 46px; background: #e3b48c; border-radius: 6px; padding: 2px; }
  #aparencia .it .nm { font-weight: 800; font-size: 16px; } #aparencia .it .ds { font-size: 13px; color: #aaa; }
  #aparencia .it .pr { font: italic 900 19px 'Arial Black', Arial; color: #72e66e; } #aparencia .it.no .pr { color: #ff5c5c; } #aparencia .it.uso .pr { color: #ffd60a; font-size: 14px; }
  #aparencia .ft { padding: 10px 22px; color: #aaa; font-size: 13px; }`;
  document.head.appendChild(st);
}
function caixa() {
  let el = document.getElementById('aparencia');
  if (!el) { el = document.createElement('div'); el.id = 'aparencia'; el.className = 'screen'; document.body.appendChild(el); }
  return el;
}
const preco = it => (it.servico || it.gratis || !salvo.donos.has(it.id) ? it.preco : 0);
function render() {
  const el = caixa(), [t, s, cor] = TITULOS[aberto];
  lista = itens(aberto);
  if (!lista[sel] || lista[sel].sec) sel = lista.findIndex(x => !x.sec);
  el.innerHTML = `<div class="panel"><div class="hd" style="background:${cor}">${t}</div><div class="sub"><span>${s}</span><span>R$ ${Math.floor(G.money || 0).toLocaleString('pt-BR')}</span></div><div class="list">` +
    lista.map((it, i) => {
      if (it.sec) return `<div class="sec">${it.sec}</div>`;
      const pr = preco(it), dono = !it.servico && !it.gratis && salvo.donos.has(it.id);
      const prTxt = it.usando ? 'USANDO' : pr ? 'R$ ' + pr.toLocaleString('pt-BR') : dono ? 'SEU' : 'GRÁTIS';
      return `<div class="it ${i === sel ? 'sel' : ''} ${it.usando ? 'uso' : ''} ${pr > (G.money || 0) ? 'no' : ''}" data-i="${i}"><div>${it.icone}</div><div><div class="nm">${it.nome}${dono ? ' ✔' : ''}</div>${it.desc ? `<div class="ds">${it.desc}</div>` : ''}</div><div class="pr">${prTxt}</div></div>`;
    }).join('') + `</div><div class="ft">↑ ↓ escolher (prova na hora) • ENTER comprar • ← → girar • ESC sair${aberto === 'tatuagem' ? '<br>As tatuagens aparecem com regata, bermuda ou sem camisa.' : ''}</div></div>`;
  for (const d of el.querySelectorAll('.it')) d.onclick = () => { const i = Number(d.dataset.i); if (i === sel) comprar(); else { sel = i; provar(); render(); } };
  el.querySelector('.it.sel')?.scrollIntoView({ block: 'nearest' });
}
// visual de prova: o salvo + o item escolhido (na tatuagem, sem camisa e de bermuda para ver a pele)
function provar() {
  const it = lista[sel]; const l = copia(salvo.look);
  if (it && !it.sec) it.muda(l);
  if (aberto === 'tatuagem') { l.camisa.estilo = 'nenhuma'; l.calca.estilo = 'bermuda'; }
  aplicarVisual(G.player?.model, l);
}
function comprar() {
  const it = lista[sel]; if (!it || it.sec) return;
  if (it.usando) { sfx.click?.(); announce('VOCÊ JÁ ESTÁ USANDO', it.nome, '#ffd60a'); return; }
  const pr = preco(it);
  if ((G.money || 0) < pr) { sfx.click?.(); announce('SEM DINHEIRO', `faltam R$ ${(pr - (G.money || 0)).toLocaleString('pt-BR')}`, '#ff5c5c'); return; }
  if (pr > 0) (G.addMoney || (() => {}))(-pr, aberto === 'roupas' ? 'loja' : aberto === 'salao' ? 'salão' : 'tatuagem');
  if (!it.servico && !it.gratis) salvo.donos.add(it.id);
  it.muda(salvo.look); gravar();
  sfx.cash?.();
  const msg = aberto === 'tatuagem' ? (it.id.endsWith(':-') ? 'TATUAGEM REMOVIDA' : 'TATUAGEM FEITA!') : aberto === 'salao' ? 'NOVO VISUAL!' : 'COMPROU!';
  announce(msg, it.nome, '#72e66e');
  if (aberto === 'tatuagem' && !it.id.endsWith(':-')) feed?.(`🖋️ O streamer fez uma tatuagem: <b>${it.nome}</b> (${it.desc})`, 'legend');
  render(); provar();
}
function mover(dir) {
  if (!lista.length) return;
  let i = sel;
  for (let n = 0; n < lista.length; n++) { i = (i + dir + lista.length) % lista.length; if (!lista[i].sec) break; }
  sel = i; provar(); render();
}
function girar(d) { giro += d; const b = G.player?.model?.body; if (b) b.rotation.y = giro; }
function abrir(tipo = 'roupas') {
  if (!TITULOS[tipo]) { console.warn('[aparencia] tipo desconhecido:', tipo); return false; }
  const P = G.player;
  if (!P || P.dead || P.inCar) return false;
  if (!partes(P.model)) { announce('SÓ PARA O HOMEM DE PRETO', 'troque o personagem nas configurações', '#ff5c5c'); return false; }
  if (aberto) fechar(true);
  estilos(); aberto = tipo; sel = 0; G.shopOpen = true; G._aparenciaAberta = true; // shopOpen: congela a câmera e não pausa ao soltar o mouse
  document.exitPointerLock?.();
  const b = P.model.body; girou = b ? b.rotation.y : null; giro = Math.PI; if (b) b.rotation.y = giro; // vira de frente para a câmera
  render(); provar(); caixa().classList.add('show');
  sfx.pickup?.();
  return true;
}
function fechar(semMouse) {
  if (!aberto) return;
  aberto = null; G.shopOpen = false; G._aparenciaAberta = false;
  caixa().classList.remove('show');
  const b = G.player?.model?.body; if (b && girou != null) b.rotation.y = girou;
  aplicar(G.player?.model); // volta ao visual comprado
  if (!semMouse) document.querySelector('#game canvas')?.requestPointerLock?.();
}
// teclado: captura antes do jogo (o main.js mandaria as teclas para a loja de armas)
addEventListener('keydown', e => {
  if (!aberto) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const c = e.code;
  if (c === 'ArrowUp' || c === 'KeyW') mover(-1);
  else if (c === 'ArrowDown' || c === 'KeyS') mover(1);
  else if (c === 'ArrowLeft' || c === 'KeyA') girar(-0.5);
  else if (c === 'ArrowRight' || c === 'KeyD') girar(0.5);
  else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') { if (!e.repeat) comprar(); }
  else if (c === 'Escape' || c === 'KeyE' || c === 'Backspace' || c === 'KeyQ') { if (!e.repeat) fechar(); }
}, true);
// se algo tirar o jogador dali (morte, sair do interior), fecha o menu
setInterval(() => { if (aberto && (!G.player || G.player.dead || G.player.inCar || !G.shopOpen)) fechar(true); }, 300);

G.aparencia = {
  abrir, fechar: () => fechar(), aplicar,
  get aberto() { return aberto; },
  get look() { return copia(salvo.look); },
  // para testes no console: G.aparencia.resetar() volta ao padrão (mantém o dinheiro)
  resetar() { salvo = { look: PADRAO(), donos: new Set(DONOS_INICIAIS) }; gravar(); aplicar(G.player?.model); },
};
