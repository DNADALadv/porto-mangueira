// =====================================================================================
// TERRENO INFINITO (o "Terrain3D" do Battle Boys, feito para o navegador)
//  • Relevo procedural sem fim EM VOLTA do mapa atual: serras com neve, campos, matas, cerrado, dunas,
//    rios, lagos, praias e mar aberto ao sul. Na borda (1700 m) continua exatamente o terreno do world.js.
//  • Árvore de detalhe (quadtree, 5 níveis: 8,5 m perto -> 136 m longe) com abas contra frestas,
//    gerada num Worker em segundo plano (sem travar) e descartada quando fica longe (sem vazamento).
//  • Texturas Poly Haven (CC0) misturadas no shader: grama, mata, cerrado, areia, rocha nas encostas, neve no alto.
//  • Vegetação e pedras instanciadas (7 tipos, 5 grupos fixos por tipo = nada é criado/destruído ao viajar), com vento.
//  • Estradas de terra saindo da cidade (leste e oeste) e ramos para o norte e para o litoral; o relevo é aplainado nelas.
//  • Mar aberto que acompanha a câmera; aviso ao entrar numa região nova.
//  • API: G.terreno.altura(x, z) — o world.js (terrainH) usa fora da malha dele, então jogador, carros e bichos andam no relevo.
// Mesmo relevo para todos no online: semente de /api/mp/seed.
// =====================================================================================
import { G, THREE, ASSETS, mergeGeometries } from '../engine.js';
import { HALF, terrainH, WATER_Y } from '../world.js';
import { onFrame } from './fx.js';
import { criarCampo, BORDA, RAIZ, NIVEIS, TIPOS, LARG_ESTRADA } from './terreno-campo.js';

while (!G.scene || !G.world || !G.camera) await new Promise(r => setTimeout(r, 250)); // pode ser importado antes do mundo ficar pronto
const T0 = performance.now();
// ---------------------------------------------------------------- semente (a mesma do servidor online)
const SRV = new URLSearchParams(location.search).get('servidor');
const seedUrl = SRV ? SRV.replace(/^ws/, 'http').replace(/\/ws\/?$/, '') + '/api/mp/seed' : '/api/mp/seed';
const seed = (G.seedMundo ?? (await fetch(seedUrl).then(r => r.json()).catch(() => null))?.seed ?? 1337) >>> 0;
const C = criarCampo(seed, HALF);
const ST = { nos: 0, pedidos: 0, prontos: 0, descartados: 0, veg: 0, msMax: 0, erros: 0 };
let estradasOk = false;

// ---------------------------------------------------------------- worker (com plano B na linha principal)
let worker = null, emVoo = 0, vooNo = 0, vooVeg = 0; const MAX_VOO = 3, filaLocal = []; // pedaços e vegetação têm filas separadas
const responder = m => {
  if (m.tipo === 'estradas') { C.definirEstradas(m.est); C.cache.clear(); estradasOk = true; montarEstradas(m.est); return; }
  emVoo = Math.max(0, emVoo - 1); if (m.tipo === 'veg' || m.veg) vooVeg = Math.max(0, vooVeg - 1); else vooNo = Math.max(0, vooNo - 1);
  if (m.tipo === 'no') receberNo(m); else if (m.tipo === 'veg') receberVeg(m);
  else if (m.tipo === 'erro') { ST.erros++; console.warn('[terreno] worker', m.msg); const n = NOS.get(m.chave); if (n) n.estado = 0; }
};
function iniciarLocal() { const est = C.gerarEstradas(); responder({ tipo: 'estradas', est }); }
function pedir(msg) { emVoo++; if (msg.tipo === 'veg') vooVeg++; else vooNo++; ST.pedidos++; if (worker) worker.postMessage(msg); else filaLocal.push(msg); }
function rodarLocal() { // sem worker: no máximo 1 tarefa por quadro
  const m = filaLocal.shift(); if (!m) return;
  if (m.tipo === 'no') responder({ tipo: 'no', chave: m.chave, ...C.gerarNo(m.L, m.i, m.j) });
  else responder({ tipo: 'veg', chave: m.chave, v: C.gerarVeg(m.i, m.j) });
}

// ---------------------------------------------------------------- texturas
const texLoader = new THREE.TextureLoader(), DIR = '/jogo/assets/terreno/';
const tex = nome => { const t = texLoader.load(DIR + nome); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.leve ? 2 : 4; return t; };
const TX = { floresta: tex('floresta.jpg'), seco: tex('seco.jpg'), deserto: tex('deserto.jpg'), neve: tex('neve.jpg'), estrada: tex('estrada.jpg'), rocha2: tex('rocha.jpg') };
const tGrass = ASSETS.tex.grama_cor || TX.floresta, tRock = ASSETS.tex.rocha_cor || TX.rocha2;
for (const t of [tGrass, tRock]) t.wrapS = t.wrapT = THREE.RepeatWrapping;

// ---------------------------------------------------------------- material do terreno
const matTerreno = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
const U = { tGrass: { value: tGrass }, tRock: { value: tRock }, tFor: { value: TX.floresta }, tSeco: { value: TX.seco }, tDes: { value: TX.deserto }, tNeve: { value: TX.neve }, tEst: { value: TX.estrada } };
matTerreno.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 pesos; attribute vec2 aux; varying vec4 vPes; varying vec2 vAux; varying vec3 vTP; varying vec3 vTN;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvPes = pesos; vAux = aux; vTP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tGrass, tRock, tFor, tSeco, tDes, tNeve, tEst; varying vec4 vPes; varying vec2 vAux; varying vec3 vTP; varying vec3 vTN;')
    .replace('#include <color_fragment>', `#include <color_fragment>
    {
      vec3 n = normalize(vTN); float slope = 1.0 - n.y; vec2 p = vTP.xz;
      float macro = texture2D(tRock, p / 310.0).g;
      vec3 grass = texture2D(tGrass, p / 6.0).rgb * mix(vec3(1.0), texture2D(tGrass, p / 47.0).rgb * 2.4, 0.5) * 1.55;
      vec3 c = grass * (0.85 + macro * 0.35);
      c = mix(c, texture2D(tFor, p / 7.0).rgb * vec3(0.85, 0.95, 0.75) * 1.05, vPes.x * 0.85);
      c = mix(c, texture2D(tSeco, p / 9.0).rgb * vec3(1.05, 0.95, 0.75), vPes.y);
      float beach = smoothstep(3.4, 1.2, vTP.y) * (1.0 - smoothstep(0.5, 0.8, slope));
      c = mix(c, texture2D(tDes, p / 11.0).rgb * 1.05, max(vPes.z, beach));
      c *= 1.0 - smoothstep(0.9, -0.4, vTP.y) * 0.35 - vAux.y * 0.12;
      c = mix(c, texture2D(tEst, p / 6.0).rgb * vec3(1.05, 0.95, 0.85), vAux.x * 0.9);
      vec3 bw = pow(abs(n), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
      vec3 rock = texture2D(tRock, vTP.zy / 18.0).rgb * bw.x + texture2D(tRock, p / 18.0).rgb * bw.y + texture2D(tRock, vTP.xy / 18.0).rgb * bw.z;
      rock *= mix(1.0, texture2D(tRock, p / 140.0).g * 2.0, 0.4) * vec3(1.12, 1.03, 0.9);
      c = mix(c, rock, smoothstep(0.28, 0.55, slope) * (1.0 - vAux.x));
      c = mix(c, texture2D(tNeve, p / 13.0).rgb * 1.08, vPes.w * (1.0 - smoothstep(0.42, 0.72, slope)));
      diffuseColor.rgb *= c;
    }`);
};
matTerreno.customProgramCacheKey = () => 'terreno_inf_v1';

// ---------------------------------------------------------------- grupo na cena
const grupo = new THREE.Group(); grupo.name = 'terrenoInfinito'; G.scene.add(grupo);
const grpNos = new THREE.Group(); grupo.add(grpNos);

// ---------------------------------------------------------------- pedaços (quadtree)
const NOS = new Map(); // chave -> { L, i, j, estado (0 nada, 1 pedido, 2 pronto), mesh, usado, hmax }
const VEG = new Map(); // chave "i_j" (células de 212,5 m) -> { estado, v, ymin, ymax }
const chaveNo = (L, i, j) => L + '_' + i + '_' + j;
function receberNo(m) {
  const n = NOS.get(m.chave); if (!n || n.estado !== 1) return; // descartado enquanto calculava
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(m.cor, 3, true));
  g.setAttribute('pesos', new THREE.BufferAttribute(m.pes, 4, true));
  g.setAttribute('aux', new THREE.BufferAttribute(m.aux, 2, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, matTerreno); mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false;
  mesh.userData.semLonge = true; mesh.userData.no = n; mesh.name = 'terreno_' + m.chave;
  n.mesh = mesh; n.estado = 2; n.hmax = m.hmax; ST.prontos++;
  if (m.hs) C.guardarGrade(m.gx0, m.gz0, m.n, m.hs);
}
function liberar(n) { if (n.mesh) { n.mesh.removeFromParent(); n.mesh.geometry.dispose(); n.mesh = null; ST.descartados++; } n.estado = 0; }

// ---------------------------------------------------------------- configuração por qualidade
function cfg() {
  const q = G.settings?.qualidade || 'medio';
  const K = { baixo: 1.0, medio: 1.2, alto: 1.4, ultra: 1.7 }[q] ?? 1.2, VR = { baixo: 260, medio: 420, alto: 600, ultra: 800 }[q] ?? 420;
  return { K: G.leve ? 0.9 : K, vegR: G.leve ? 200 : VR, far: (G.camera?.far || 2000) * 1.02 };
}

// ---------------------------------------------------------------- vegetação (geometrias próprias, estilo das árvores do world.js)
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), R = Math.random;
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 14, 14); // cantinho branco: troncos/cactos (a cor vem dos vértices)
  const tufo = (cx, cy, hue, sat, lum, n) => {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, r = Math.sqrt(R()) * 108, px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      x.save(); x.translate(px, py); x.rotate(R() * 6.283);
      x.fillStyle = `hsl(${hue[0] + R() * (hue[1] - hue[0])},${sat[0] + R() * (sat[1] - sat[0])}%,${(lum[0] + R() * (lum[1] - lum[0])) * (1 - r / 220) + (py < cy ? 5 : 0)}%)`;
      x.beginPath(); x.ellipse(0, 0, 4 + R() * 5, 2 + R() * 1.8, 0, 0, 6.283); x.fill(); x.restore();
    }
  };
  tufo(128, 128, [85, 125], [35, 60], [18, 38], 1500);   // folha larga
  tufo(128, 384, [48, 75], [30, 55], [24, 44], 1200);    // cerrado (folha seca/oliva)
  for (let y = 20; y < 250; y += 3) { // galho de pinheiro
    const k = (y - 20) / 230, len = 115 * Math.sin(k * Math.PI * 0.95);
    for (const sd of [-1, 1]) { x.strokeStyle = `hsl(${120 + R() * 30},${30 + R() * 25}%,${14 + R() * 16}%)`; x.lineWidth = 2 + R() * 2; x.beginPath(); x.moveTo(384, y); x.lineTo(384 + sd * len * (0.6 + R() * 0.4), y + 14 + R() * 10); x.stroke(); }
  }
  for (let y = 500; y > 266; y -= 4) { // folha de palmeira
    const k = (500 - y) / 234, len = 116 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5) * (1 - k * 0.55);
    for (const sd of [-1, 1]) { x.strokeStyle = `hsl(${80 + R() * 25},${40 + R() * 15}%,${24 + R() * 12}%)`; x.lineWidth = 3 + R() * 1.5; x.beginPath(); x.moveTo(384, y); x.quadraticCurveTo(384 + sd * len * 0.5, y - 8, 384 + sd * len, y - 20); x.stroke(); }
  }
  x.strokeStyle = '#6b7a3a'; x.lineWidth = 4; x.beginPath(); x.moveTo(384, 510); x.lineTo(384, 268); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const SLOT = { folha: [0, 0.5, 0.5, 1], pinho: [0.5, 0.5, 1, 1], seco: [0, 0, 0.5, 0.5], palma: [0.5, 0, 1, 0.5] }, BRANCO = [8 / 512, 1 - 8 / 512];
const _col = new THREE.Color();
function pintar(g, cor, uv) {
  g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new Float32Array(n * 3); _col.set(cor);
  for (let i = 0; i < n; i++) c.set([_col.r, _col.g, _col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (uv) { const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = uv[0]; a[i * 2 + 1] = uv[1]; } g.setAttribute('uv', new THREE.BufferAttribute(a, 2)); }
  return g;
}
function card(w, h, slot) {
  const g = new THREE.PlaneGeometry(w, h, 1, 2), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, slot[0] + uv.getX(i) * (slot[2] - slot[0]), slot[1] + uv.getY(i) * (slot[3] - slot[1]));
  return g;
}
function normaisCopa(g, cx, cy, cz) { const p = g.attributes.position, nr = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - cx, (p.getY(i) - cy) * 1.2 + 0.4, p.getZ(i) - cz).normalize(); nr.setXYZ(i, v.x, v.y, v.z); } return g; }
const rr = (a, b) => a + Math.random() * (b - a);
function geoVeg(tipo) {
  const P = [];
  if (tipo === 'arvore') {
    P.push(pintar(new THREE.CylinderGeometry(0.17, 0.32, 4.2, 6, 1, true).translate(0, 2.1, 0), 0x56432f, BRANCO));
    for (let b = 0; b < 3; b++) P.push(pintar(new THREE.CylinderGeometry(0.06, 0.13, 2.2, 4, 1, true).translate(0, 1.1, 0).rotateZ(0.7).rotateY(b * 2.1).translate(0, 3.2, 0), 0x56432f, BRANCO));
    for (let k = 0; k < 15; k++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 1.7, cy = 4.9 + rr(-0.9, 1.4);
      const g = card(rr(2.2, 2.9), rr(2.2, 2.9), SLOT.folha).rotateX(rr(-1.1, 1.1)).rotateY(rr(0, 3.14)).translate(Math.cos(a) * r, cy, Math.sin(a) * r);
      P.push(pintar(normaisCopa(g, 0, 5, 0), 0xd2e0c0));
    }
  } else if (tipo === 'pinheiro') {
    P.push(pintar(new THREE.CylinderGeometry(0.1, 0.3, 9, 5, 1, true).translate(0, 4.5, 0), 0x4a3828, BRANCO));
    for (let k = 0; k < 6; k++) {
      const y = 2.1 + k * 1.35, R = 2.7 * (1 - k / 6.6) + 0.35;
      for (let m = 0; m < 3; m++) { const g = card(R * 2, R * 1.2, SLOT.pinho).rotateX(-0.18).rotateY(k * 0.55 + m * Math.PI / 3).translate(0, y, 0); P.push(pintar(normaisCopa(g, 0, y - 0.5, 0), 0xc8d6c0)); }
    }
  } else if (tipo === 'cerrado') {
    P.push(pintar(new THREE.CylinderGeometry(0.1, 0.17, 1.8, 5, 1, true).translate(0, 0.9, 0).rotateZ(0.25), 0x5a4636, BRANCO));
    P.push(pintar(new THREE.CylinderGeometry(0.07, 0.1, 1.6, 5, 1, true).translate(0, 0.8, 0).rotateZ(-0.45).translate(-0.45, 1.65, 0), 0x5a4636, BRANCO));
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 6.28 + rr(-0.3, 0.3), r = rr(0.3, 1.3);
      const g = card(rr(1.6, 2.2), rr(1.4, 1.9), SLOT.seco).rotateX(-Math.PI / 2 + rr(-0.5, 0.5)).rotateY(rr(0, 3.14)).translate(Math.cos(a) * r - 0.4, rr(2.6, 3.3), Math.sin(a) * r);
      P.push(pintar(normaisCopa(g, -0.4, 2.6, 0), 0xe0dcc0));
    }
  } else if (tipo === 'palmeira') {
    const tr = new THREE.CylinderGeometry(0.15, 0.24, 8.5, 6, 5, true).translate(0, 4.25, 0), p = tr.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.012 * p.getY(i) * p.getY(i));
    P.push(pintar(tr, 0x6a5a48, BRANCO));
    const tx = 0.012 * 8.5 * 8.5;
    for (let f = 0; f < 10; f++) {
      const L = rr(3.6, 4.6), g = new THREE.PlaneGeometry(1.5, L, 1, 4), q = g.attributes.position, uv = g.attributes.uv, d = rr(0.08, 0.13);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, SLOT.palma[0] + uv.getX(i) * 0.5, SLOT.palma[1] + uv.getY(i) * 0.5);
      for (let i = 0; i < q.count; i++) { const y = q.getY(i) + L / 2; q.setZ(i, -d * y * y + Math.abs(q.getX(i)) * 0.2); q.setY(i, y); }
      g.computeVertexNormals(); g.rotateX(f < 4 ? -0.9 : -0.25); g.rotateY(f / 10 * 6.283 + rr(-0.15, 0.15)); g.translate(tx, 8.5, 0);
      P.push(pintar(g, 0xd8e8c0));
    }
  } else if (tipo === 'cacto') {
    P.push(pintar(new THREE.CylinderGeometry(0.28, 0.32, 3.4, 8).translate(0, 1.7, 0), 0x4f7a3a, BRANCO));
    P.push(pintar(new THREE.CylinderGeometry(0.17, 0.17, 0.8, 6).rotateZ(Math.PI / 2).translate(0.55, 1.4, 0), 0x4a7336, BRANCO));
    P.push(pintar(new THREE.CylinderGeometry(0.16, 0.17, 1.2, 6).translate(0.9, 1.95, 0), 0x4a7336, BRANCO));
    P.push(pintar(new THREE.CylinderGeometry(0.15, 0.15, 0.6, 6).rotateZ(Math.PI / 2).translate(-0.45, 2.1, 0), 0x4a7336, BRANCO));
    P.push(pintar(new THREE.CylinderGeometry(0.14, 0.15, 0.9, 6).translate(-0.7, 2.5, 0), 0x4a7336, BRANCO));
  } else if (tipo === 'arbusto') {
    for (let k = 0; k < 5; k++) { const g = card(rr(1.3, 1.8), rr(1.1, 1.5), k % 2 ? SLOT.seco : SLOT.folha).rotateY(k * 0.63 + rr(0, 0.3)).rotateX(rr(-0.3, 0.3)).translate(rr(-0.3, 0.3), 0.6, rr(-0.3, 0.3)); P.push(pintar(normaisCopa(g, 0, 0.3, 0), 0xc8d4b0)); }
  } else { // pedra: icosaedro amassado
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + C.sn(v.x * 1.7 + 3, v.z * 1.7 + v.y) * 0.22); v.y *= 0.72; p.setXYZ(i, v.x, v.y + 0.35, v.z); }
    const ng = g.toNonIndexed(); ng.computeVertexNormals(); const q = ng.attributes.position, uv = new Float32Array(q.count * 2);
    for (let i = 0; i < q.count; i++) { uv[i * 2] = (q.getX(i) + q.getZ(i)) * 0.5; uv[i * 2 + 1] = q.getY(i) * 0.5; }
    ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return pintar(ng, 0xb8b2a6);
  }
  for (const g of P) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
  return mergeGeometries(P);
}
const tempo = { value: 0 };
const matVeg = new THREE.MeshStandardMaterial({ map: atlas(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
matVeg.onBeforeCompile = sh => {
  sh.uniforms.uTempo = tempo;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTempo;').replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    { vec3 ip = instanceMatrix[3].xyz; float sw = sin(uTempo * 1.6 + ip.x * 0.31 + ip.z * 0.27) * 0.05 * max(0.0, transformed.y - 0.8);
      transformed.x += sw; transformed.z += sw * 0.6; }
  #endif`);
};
matVeg.customProgramCacheKey = () => 'terreno_veg_v1';
const matPedra = new THREE.MeshStandardMaterial({ map: TX.rocha2, vertexColors: true, roughness: 0.95 });
const CAP = { arvore: 3500, pinheiro: 3500, cerrado: 2000, palmeira: 700, cacto: 600, arbusto: 3000, pedra: 1200 }, NPOOL = 5;
const ORIGEM = new THREE.Sphere(new THREE.Vector3(), 0.001);
const GEO = {}; for (const t of TIPOS) GEO[t] = geoVeg(t);
const POOLS = []; // [grupo][tipo] -> InstancedMesh (grupo 0 = perto; 1-4 = quadrantes em volta da câmera)
for (let p = 0; p < NPOOL; p++) {
  const linha = {};
  for (const t of TIPOS) {
    const im = new THREE.InstancedMesh(GEO[t], t === 'pedra' ? matPedra : matVeg, CAP[t]);
    im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.visible = false;
    im.boundingSphere = ORIGEM; // o leve.js ignora (centro na origem) e o corte de tela é feito aqui
    im.userData.semLonge = true; im.userData.meuLugar = true; im.userData.caixa = new THREE.Box3(); im.name = 'veg_' + t + '_' + p; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    grupo.add(im); linha[t] = im;
  }
  POOLS.push(linha);
}
let vegSujo = true;
function receberVeg(m) {
  const c = VEG.get(m.chave); if (!c || c.estado !== 1) return;
  let ymin = 1e9, ymax = -1e9;
  for (const t of TIPOS) { const a = m.v[t]; for (let k = 13; k < a.length; k += 16) { if (a[k] < ymin) ymin = a[k]; if (a[k] > ymax) ymax = a[k]; } }
  c.v = m.v; c.estado = 2; c.ymin = ymin < 1e9 ? ymin : 0; c.ymax = (ymax > -1e9 ? ymax : 0) + 18; vegSujo = true; ST.veg++;
}
const VS = RAIZ / (1 << (NIVEIS - 1)); // 212,5 m
const ultVeg = new THREE.Vector3(1e9, 0, 1e9), _v1 = new THREE.Vector3(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
function montarVeg(cam, vegR) {
  const cont = POOLS.map(() => Object.fromEntries(TIPOS.map(t => [t, 0])));
  for (const p of POOLS) for (const t of TIPOS) p[t].userData.caixa.makeEmpty();
  const lista = [];
  for (const c of VEG.values()) { if (c.estado !== 2) continue; const cx = -BORDA + (c.i + 0.5) * VS, cz = -BORDA + (c.j + 0.5) * VS, d = Math.hypot(cx - cam.x, cz - cam.z) - VS * 0.5; if (d < vegR) lista.push([d, c, cx, cz]); }
  lista.sort((a, b) => a[0] - b[0]);
  for (const [d, c, cx, cz] of lista) {
    const p = d < 120 ? 0 : 1 + ((Math.floor((Math.atan2(cz - cam.z, cx - cam.x) + Math.PI * 1.25) / (Math.PI / 2))) & 3);
    const f = d < 220 ? 1 : d < vegR * 0.6 ? 0.55 : 0.3;
    for (const t of TIPOS) {
      const a = c.v[t]; if (!a.length) continue;
      const im = POOLS[p][t], ff = (t === 'pedra' || t === 'palmeira' || t === 'cacto') ? Math.max(f, 0.6) : f;
      const n = Math.min(Math.ceil(a.length / 16 * ff), CAP[t] - cont[p][t]); if (n <= 0) continue;
      im.instanceMatrix.array.set(a.subarray(0, n * 16), cont[p][t] * 16); cont[p][t] += n;
      im.userData.caixa.expandByPoint(_v1.set(cx - VS * 0.6, c.ymin - 2, cz - VS * 0.6)).expandByPoint(_v1.set(cx + VS * 0.6, c.ymax, cz + VS * 0.6));
    }
  }
  for (let p = 0; p < NPOOL; p++) for (const t of TIPOS) {
    const im = POOLS[p][t], n = cont[p][t]; im.count = n;
    if (n) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true; }
  }
  ultVeg.copy(cam); vegSujo = false;
}

// ---------------------------------------------------------------- mar aberto (acompanha a câmera; não cobre a baía nem a cidade)
const aguaN = ASSETS.tex.agua_normal ? ASSETS.tex.agua_normal.clone() : null;
const PER = 40, MAR_R = 4000;
if (aguaN) { aguaN.wrapS = aguaN.wrapT = THREE.RepeatWrapping; aguaN.repeat.set(MAR_R * 2 / PER, MAR_R * 2 / PER); aguaN.needsUpdate = true; }
const matMar = new THREE.MeshStandardMaterial({ color: 0x0b3442, roughness: 0.08, metalness: 0.6, normalMap: aguaN, normalScale: new THREE.Vector2(0.5, 0.5) });
matMar.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOW;').replace('#include <project_vertex>', '#include <project_vertex>\nvOW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOW;').replace('void main() {', `void main() {
    if ((abs(vOW.x) < ${BORDA}.0 && abs(vOW.z) < ${BORDA}.0 && vOW.z < 1648.0) || (abs(vOW.x) < 2500.0 && vOW.z > 748.0 && vOW.z < 1648.0)) discard;`);
};
matMar.customProgramCacheKey = () => 'terreno_mar_v1';
const mar = new THREE.Mesh(new THREE.PlaneGeometry(MAR_R * 2, MAR_R * 2, 8, 8).rotateX(-Math.PI / 2), matMar);
mar.frustumCulled = false; mar.userData.semLonge = true; mar.name = 'marAberto'; mar.position.y = WATER_Y; grupo.add(mar);

// ---------------------------------------------------------------- "cortina" na borda da malha do world.js (tapa frestas entre as duas malhas)
{
  const pos = [], idx = [], Pb = 8.5, nSeg = Math.round(BORDA * 2 / Pb);
  for (const f of [t => [-BORDA + t, -BORDA], t => [-BORDA + t, BORDA], t => [-BORDA, -BORDA + t], t => [BORDA, -BORDA + t]]) {
    const b0 = pos.length / 3;
    for (let k = 0; k <= nSeg; k++) { const [x, z] = f(k * Pb), h = C.base0(x, z) - 0.05; pos.push(x, h, z, x, h - 30, z); }
    for (let k = 0; k < nSeg; k++) { const a = b0 + k * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x4f5536, roughness: 1, side: THREE.DoubleSide }));
  m.userData.semLonge = true; m.name = 'terrenoCortina'; grupo.add(m);
}

// ---------------------------------------------------------------- estradas de terra (fita por cima do relevo)
const matEstrada = new THREE.MeshStandardMaterial({ map: TX.estrada, color: 0xcbb89a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
const PEDACOS = []; // { x, z, r, X, Z, nome, mesh }
const altTot = (x, z) => (Math.abs(x) <= BORDA && Math.abs(z) <= BORDA ? terrainH(x, z) : C.altura(x, z));
function montarEstradas(est) {
  const add = (X, Z, nome) => {
    for (let a = 0; a < X.length - 1; a += 124) {
      const b = Math.min(X.length - 1, a + 125), x = X.slice(a, b + 1), z = Z.slice(a, b + 1);
      let cx = 0, cz = 0; for (let i = 0; i < x.length; i++) { cx += x[i]; cz += z[i]; } cx /= x.length; cz /= x.length;
      let r = 0; for (let i = 0; i < x.length; i++) r = Math.max(r, Math.hypot(x[i] - cx, z[i] - cz));
      PEDACOS.push({ x: cx, z: cz, r, X: x, Z: z, nome, mesh: null });
    }
  };
  // ligação com as ruas da cidade (dentro da malha do world.js a fita segue o relevo de lá)
  const reta = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4), X = [], Z = []; for (let i = 0; i <= n; i++) { X.push(x0 + (x1 - x0) * i / n); Z.push(z0 + (z1 - z0) * i / n); } return [X, Z]; };
  add(...reta(HALF + 12, -648, BORDA, -648), 'Rodovia do Leste'); add(...reta(-HALF - 12, -504, -BORDA, -504), 'Rodovia do Oeste');
  for (const e of est) add(Array.from(e.x), Array.from(e.z), e.nome);
}
function fazerPedaco(pd) {
  const n = pd.X.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = []; let s = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let tx = pd.X[b] - pd.X[a], tz = pd.Z[b] - pd.Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i) s += Math.hypot(pd.X[i] - pd.X[i - 1], pd.Z[i] - pd.Z[i - 1]);
    for (let sd = 0; sd < 2; sd++) {
      const k = sd ? -1 : 1, x = pd.X[i] - tz * LARG_ESTRADA * k, z = pd.Z[i] + tx * LARG_ESTRADA * k, o = (i * 2 + sd) * 3;
      pos[o] = x; pos[o + 1] = altTot(x, z) + 0.14; pos[o + 2] = z; uv[(i * 2 + sd) * 2] = sd; uv[(i * 2 + sd) * 2 + 1] = s / 9;
    }
    if (i < n - 1) { const v = i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const nr = g.attributes.normal; let baixo = 0; for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) baixo++;
  if (baixo > nr.count / 2) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); } // garante a face para cima
  const m = new THREE.Mesh(g, matEstrada); m.receiveShadow = true; m.userData.semLonge = true; m.name = 'estrada_terra'; m.matrixAutoUpdate = false;
  pd.mesh = m; grupo.add(m);
}

// ---------------------------------------------------------------- atualização (árvore de detalhe, pedidos, vegetação)
let tUpd = 0, tLimpa = 0, tReg = 0, tUlt = 0, regAnt = null, regDesde = 0, avisoT = -99;
function atualizar() {
  const cam = G.camera.position, { K, vegR, far } = cfg(), agora = performance.now();
  const visiveis = new Set(), pedidosNo = [];
  const pegar = (L, i, j) => { const k = chaveNo(L, i, j); let n = NOS.get(k); if (!n) { n = { L, i, j, k, estado: 0, mesh: null, usado: agora, hmax: 0 }; NOS.set(k, n); } return n; };
  const caixa = (L, i, j) => { const s = RAIZ / (1 << L), x0 = -BORDA + i * s, z0 = -BORDA + j * s; return Math.hypot(Math.max(x0 - cam.x, 0, cam.x - x0 - s), Math.max(z0 - cam.z, 0, cam.z - z0 - s)); };
  function coletar(L, i, j) {
    const n = pegar(L, i, j), s = RAIZ / (1 << L), dxz = caixa(L, i, j); if (dxz > far) return;
    const d = Math.hypot(dxz, Math.max(0, cam.y - (n.hmax || 0)));
    if (L < NIVEIS - 1 && d < s * K) {
      const f = [[2 * i, 2 * j], [2 * i + 1, 2 * j], [2 * i, 2 * j + 1], [2 * i + 1, 2 * j + 1]], kids = f.map(([a, b]) => pegar(L + 1, a, b));
      if (kids.every(k => k.estado === 2)) { for (const [a, b] of f) coletar(L + 1, a, b); return; }
      for (const k of kids) { k.usado = agora; if (k.estado === 0) pedidosNo.push([L + 1 + caixa(k.L, k.i, k.j) / 4000, k]); }
    }
    n.usado = agora;
    if (n.estado === 2) visiveis.add(n); else if (n.estado === 0) pedidosNo.push([L + d / 4000, n]);
  }
  const i0 = Math.floor((cam.x - far + BORDA) / RAIZ), i1 = Math.floor((cam.x + far + BORDA) / RAIZ), j0 = Math.floor((cam.z - far + BORDA) / RAIZ), j1 = Math.floor((cam.z + far + BORDA) / RAIZ);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (i || j) coletar(0, i, j); // bloco 0,0 = terreno do world.js
  for (const m of [...grpNos.children]) if (!visiveis.has(m.userData.no)) grpNos.remove(m);
  for (const n of visiveis) if (n.mesh.parent !== grpNos) grpNos.add(n.mesh);
  ST.nos = visiveis.size;
  pedidosNo.sort((a, b) => a[0] - b[0]);
  for (const [, n] of pedidosNo) { if (vooNo >= MAX_VOO) break; if (n.estado) continue; n.estado = 1; pedir({ tipo: 'no', L: n.L, i: n.i, j: n.j, chave: n.k }); }
  // vegetação
  if (vooVeg < 2 && estradasOk) {
    const ci0 = Math.floor((cam.x - vegR + BORDA) / VS), ci1 = Math.floor((cam.x + vegR + BORDA) / VS), cj0 = Math.floor((cam.z - vegR + BORDA) / VS), cj1 = Math.floor((cam.z + vegR + BORDA) / VS), cand = [];
    for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++) {
      if (i >= 0 && i <= 15 && j >= 0 && j <= 15) continue; // células dentro do terreno do world.js (ele tem a mata dele)
      const cx = -BORDA + (i + 0.5) * VS, cz = -BORDA + (j + 0.5) * VS, d = Math.hypot(cx - cam.x, cz - cam.z) - VS * 0.7; if (d > vegR) continue;
      const k = i + '_' + j; let c = VEG.get(k); if (!c) VEG.set(k, (c = { i, j, estado: 0 }));
      if (c.estado === 0) cand.push([d, c, k]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, c, k] of cand) { if (vooVeg >= 2) break; c.estado = 1; pedir({ tipo: 'veg', i: c.i, j: c.j, chave: k }); }
  }
  if (vegSujo || Math.hypot(cam.x - ultVeg.x, cam.z - ultVeg.z) > 25) montarVeg(cam, vegR);
  // estradas: monta 1 pedaço por vez quando chega perto; esconde as longe
  let feito = false;
  for (const pd of PEDACOS) {
    const d = Math.hypot(pd.x - cam.x, pd.z - cam.z) - pd.r;
    if (!pd.mesh && d < far * 0.9 && !feito) { fazerPedaco(pd); feito = true; }
    if (pd.mesh) pd.mesh.visible = d < far;
  }
  // mar: segue a câmera em passos de 40 m (a textura não "anda")
  mar.position.set(Math.round(cam.x / PER) * PER, WATER_Y, Math.round(cam.z / PER) * PER); mar.scale.setScalar(Math.max(0.6, Math.min(1, far / MAR_R)));
}
function limpar() {
  const agora = performance.now(), { vegR } = cfg(), cam = G.camera.position;
  for (const [k, n] of NOS) {
    if (agora - n.usado < 6000) continue;
    if (n.estado === 2 && !n.mesh.parent) { liberar(n); NOS.delete(k); } else if (n.estado === 0) NOS.delete(k);
  }
  for (const [k, c] of VEG) { const cx = -BORDA + (c.i + 0.5) * VS, cz = -BORDA + (c.j + 0.5) * VS; if (c.estado !== 1 && Math.hypot(cx - cam.x, cz - cam.z) > vegR * 1.5 + VS) { VEG.delete(k); vegSujo = true; } }
}
function regiao() {
  const p = G.player?.pos; if (!p || G.interior || (Math.abs(p.x) < BORDA + 150 && Math.abs(p.z) < BORDA + 150)) { regAnt = null; return; }
  const b = C.bioma(p.x, p.z), t = performance.now() / 1000;
  if (b.nome !== regAnt) { regAnt = b.nome; regDesde = t; return; }
  if (regDesde && t - regDesde > 2.5 && t - avisoT > 14) {
    regDesde = 0; avisoT = t;
    const IC = { lago: '🏞️', rio: '🏞️', mar: '🌊', neve: '🏔️', serra: '⛰️', deserto: '🏜️', cerrado: '🌾', mata: '🌲', litoral: '🏖️', campos: '🌄' };
    const km = (Math.hypot(p.x, p.z) / 1000).toFixed(1).replace('.', ',');
    G.announce?.(`${IC[b.id] || '🗺️'} ${b.nome.toUpperCase()}`, `${km} km da cidade • ${Math.round(b.h)} m de altitude`, '#9fe870');
  }
}
onFrame((dt, raw) => {
  if (!G.camera || !G.scene) return;
  const r = raw || dt; tempo.value += r;
  if (!worker) rodarLocal();
  if (G.interior) return;
  const t0 = performance.now();
  if ((tUpd -= r) <= 0) { tUpd = 0.15; atualizar(); }
  if ((tLimpa -= r) <= 0) { tLimpa = 2; limpar(); }
  if ((tReg -= r) <= 0) { tReg = 1; regiao(); }
  // corte de tela da vegetação (os grupos não usam o corte do three: o leve.js mexeria neles)
  _pm.multiplyMatrices(G.camera.projectionMatrix, G.camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
  for (const linha of POOLS) for (const t of TIPOS) { const im = linha[t], v = im.count > 0 && _fr.intersectsBox(im.userData.caixa); if (im.visible !== v) im.visible = v; }
  const ms = performance.now() - t0; tUlt = ms; if (ms > ST.msMax) ST.msMax = ms;
});

// ---------------------------------------------------------------- API
G.terreno = {
  seed, BORDA,
  // altura do chão fora da malha do world.js (o terrainH do world.js chama esta função lá fora)
  altura: (x, z) => (G.interior ? 0 : C.altura(x, z)),
  info: (x, z) => C.bioma(x, z),
  regiao: (x, z) => C.bioma(x, z).nome,
  estradas: () => (C.estradas || []).map(e => ({ nome: e.nome, km: +(e.x.length * 8 / 1000).toFixed(1), inicio: [Math.round(e.x[0]), Math.round(e.z[0])], fim: [Math.round(e.x[e.x.length - 1]), Math.round(e.z[e.z.length - 1])] })),
  pontosEstradas: () => C.estradas || [],
  // cor de um ponto (mapa grande/radar)
  corMapa(x, z) {
    const b = C.bioma(x, z), h = b.h, o = b.o;
    if (h < WATER_Y) return h < -12 ? '#0a3a52' : '#1d5f78';
    if (o.r > 0.4) return '#a08a64';
    if (o.n > 0.5) return '#e6e8ec';
    if ((o.mtn || 0) > 170 || h > 230) return '#7d776b';
    if (o.d > 0.5 || h < 3) return '#d8c48e';
    if (o.s > 0.5) return '#a6a35a';
    if (o.f > 0.5) return '#2f5a2a';
    return '#5f8e3c';
  },
  stats: () => ({ ...ST, emVoo, nosNaCena: grpNos.children.length, nosGuardados: [...NOS.values()].filter(n => n.mesh).length, vegCelulas: VEG.size, instancias: POOLS.flatMap(l => TIPOS.map(t => l[t].count)).reduce((a, b) => a + b, 0), estradas: PEDACOS.filter(p => p.mesh).length + '/' + PEDACOS.length, ultimoMs: +tUlt.toFixed(2), msMax: +ST.msMax.toFixed(1), cache: C.cache.size, worker: !!worker }),
};
// o worker só começa depois de tudo declarado (a resposta dele usa PEDACOS, NOS, VEG...)
try {
  worker = new Worker(new URL('./terreno-trabalho.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => responder(e.data);
  worker.onerror = e => { console.warn('[terreno] worker falhou, usando a linha principal', e.message); worker = null; emVoo = vooNo = vooVeg = 0; for (const n of NOS.values()) if (n.estado === 1) n.estado = 0; for (const c of VEG.values()) if (c.estado === 1) c.estado = 0; if (!estradasOk) iniciarLocal(); };
  worker.postMessage({ tipo: 'init', seed, HALF });
} catch (e) { worker = null; }
if (!worker) iniciarLocal();
console.log('[terreno] pronto em', Math.round(performance.now() - T0), 'ms, semente', seed, worker ? '(worker)' : '(sem worker)');
