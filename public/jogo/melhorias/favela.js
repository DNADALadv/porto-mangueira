// Battle Boys — FAVELA DO MORRO e casas brasileiras (do projeto da Unity; Sketchfab CC BY 4.0 — créditos em assets/unity/LICENCAS.txt).
// A favela sobe o morro a OESTE da cidade (o terreno vai de 0 a ~45 m em 140 m); no pé do morro, fileiras de casas antigas.
// Desempenho: cada peça de cada modelo vira UM InstancedMesh com todas as casas daquele tipo (a favela inteira ≈ 30 desenhos).
import { G, THREE, ASSETS, loadGLTF, mergeGeometries } from '../engine.js';
import { terrainH, addCollider, HALF } from '../world.js';
import { onFrame } from './fx.js';

const MODELOS = {
  favela_br1:    { escala: 1, peso: 34 },
  favela_br2:    { escala: 1, peso: 30 },
  casa_comum:    { escala: 1, peso: 18 },
  casa_br:       { escala: 1, peso: 16 },
  slums:         { escala: 1.5, peso: 0 },  /* barracos soltos com chão vazio no meio: deixava buracos nas fileiras */
  colonial:      { escala: 1, peso: 0 },  // só no pé do morro
  casas_velhas1: { escala: 1, peso: 0 },
  casas_velhas2: { escala: 1, peso: 0 },
};
const pronto = {};
let rng = 1234567; const rnd = () => ((rng = (rng * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); // sempre a mesma favela (igual para todos no online)

// prepara um modelo: centraliza, apoia no chão, mede a planta; guarda cada malha com a matriz relativa
function preparar(nome) {
  const sc = ASSETS.gltf['fav_' + nome].scene, esc = MODELOS[nome].escala;
  sc.updateMatrixWorld(true);
  const box = new THREE.Box3(); sc.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(b.min.x)) box.union(b); } });
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).multiplyScalar(esc);
  const norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  // junta as partes do modelo por material (os modelos vêm picados em dezenas de peças: 250 desenhos → poucas dezenas)
  const grupos = new Map();
  sc.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!grupos.has(o.material)) grupos.set(o.material, []); grupos.get(o.material).push(g);
  });
  const pecas = [], I = new THREE.Matrix4();
  for (const [mat, geos] of grupos) { let geo = null; try { geo = geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch {} if (geo) pecas.push({ geo, mat, m: I }); }
  return { size, pecas };
}

// lugares: a favela é um BAIRRO, não casas jogadas — fileiras seguindo a curva do morro (de frente para a cidade),
// becos de concreto entre as fileiras, vielas/escadarias cortando o morro, uma rua principal de asfalto subindo
// e uma pracinha. No pé do morro, as casas antigas (com um vão para a rua passar).
const RUA = { z0: 161, z1: 169 }, PRACA = { x0: -HALF - 110, x1: -HALF - 86, z0: 170, z1: 196 };
const Z0 = 40, Z1 = 292, FRENTES = [30, 50, 70, 90, 110, 130, 150, 170].map(d => -HALF - d), FAIXA = 16, VIELA = 3.2;
const VIELAS = [84, 126, 214, 254]; // z das vielas que sobem o morro
function planejar(info) {
  const lugares = [], caixas = [];
  const bate = (x0, z0, x1, z1) => caixas.some(c => x0 < c.x1 && x1 > c.x0 && z0 < c.z1 && z1 > c.z0);
  const base = (x, z, w, d) => { let m = Infinity, M = -Infinity; for (const [dx, dz] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) { const h = terrainH(x + dx, z + dz); m = Math.min(m, h); M = Math.max(M, h); } return [m, M]; };
  const sorteio = Object.entries(MODELOS).filter(([n, M]) => M.peso > 0 && info[n]), total = sorteio.reduce((a, [, M]) => a + M.peso, 0);
  const escolher = () => { let r = rnd() * total; for (const [n, M] of sorteio) if ((r -= M.peso) <= 0) return n; return sorteio[0][0]; };
  // pé do morro: casas antigas viradas para a cidade, com o vão da rua principal
  for (const [n, z] of [['casas_velhas1', 70], ['casas_velhas2', 120], ['colonial', 185], ['casas_velhas1', 225], ['casas_velhas2', 271]]) {
    if (!info[n]) continue; const s = info[n].size, rot = Math.PI / 2, w = s.z, d = s.x;
    const x = -HALF - 22 - d / 2, [m] = base(x, z, d, w);
    lugares.push({ nome: n, x, z, y: m - 0.25, rot, w: d, d: w, h: s.y });
    caixas.push({ x0: x - d / 2 - 1, x1: x + d / 2 + 1, z0: z - w / 2 - 1, z1: z + w / 2 + 1 });
  }
  // fileiras: todas viradas para a cidade (+x), frentes alinhadas na beira do beco, casas coladas lado a lado
  FRENTES.forEach((fx, fila) => {
    let z = Z0 + rnd() * 3;
    while (z < Z1) {
      const viela = VIELAS.find(v => z < v + VIELA / 2 && z > v - 12);
      if (z > RUA.z0 - 12 && z < RUA.z1) { z = RUA.z1 + 1.5; continue; }
      const n = escolher(), sz = info[n].size, w = sz.x, d = Math.min(sz.z, FAIXA); // largura ao longo da fileira, fundo morro acima
      if (viela !== undefined && z + w > viela - VIELA / 2) { z = viela + VIELA / 2 + 0.3; continue; }
      if (z + w > RUA.z0 && z < RUA.z1) { z = RUA.z1 + 1.5; continue; }
      if (z + w > Z1) break;
      const cz = z + w / 2, cx = fx - sz.z / 2;
      const naPraca = cx + sz.z / 2 > PRACA.x0 && cx - sz.z / 2 < PRACA.x1 && z + w > PRACA.z0 && z < PRACA.z1;
      if (!naPraca && !bate(cx - sz.z / 2, z, cx + sz.z / 2, z + w)) {
        const [m, M] = base(cx, cz, sz.z, w);
        if (M - m < 11 && m > 0.6) lugares.push({ nome: n, x: cx, z: cz, y: (m + M) / 2 - 0.3, base: m, rot: Math.PI / 2, w: sz.z, d: w, h: sz.y }); /* meio da encosta + alicerce embaixo (antes afundava no morro) */
      }
      z += w + 0.25 + (rnd() < 0.15 ? 1.2 : 0); // às vezes um vãozinho entre casas
    }
  });
  return lugares;
}

// chão do bairro: rua de asfalto, becos e vielas de concreto e a praça, colados no terreno
function chao() {
  const geos = { asfalto: [], concreto: [] };
  const faixa = (tipo, x0, x1, z0, z1, passo = 2) => {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0]; /* (ordem invertida virava a face para baixo e sumia) */
    const nx = Math.max(1, Math.ceil(Math.abs(x1 - x0) / passo)), nz = Math.max(1, Math.ceil(Math.abs(z1 - z0) / passo));
    const g = new THREE.PlaneGeometry(1, 1, nx, nz); g.rotateX(-Math.PI / 2);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = x0 + (P.getX(i) + 0.5) * (x1 - x0), z = z0 + (P.getZ(i) + 0.5) * (z1 - z0); P.setXYZ(i, x, terrainH(x, z) + 0.14, z); }
    g.computeVertexNormals(); geos[tipo].push(g);
  };
  faixa('asfalto', -HALF - 8, -HALF - 178, RUA.z0, RUA.z1);
  for (const fx of FRENTES) faixa('concreto', fx, fx + 3.6, Z0 - 2, Z1);           // becos na frente de cada fileira
  for (const v of VIELAS) faixa('concreto', -HALF - 26, -HALF - 178, v - VIELA / 2, v + VIELA / 2, 1.5); // vielas morro acima
  faixa('concreto', PRACA.x0, PRACA.x1, PRACA.z0, PRACA.z1);
  const mats = { asfalto: new THREE.MeshStandardMaterial({ color: 0x56534f, roughness: 0.95 }), concreto: new THREE.MeshStandardMaterial({ color: 0x8d8780, roughness: 1 }) };
  const out = [];
  for (const [k, L] of Object.entries(geos)) { if (!L.length) continue; const m = new THREE.Mesh(mergeGeometries(L), mats[k]); m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.receiveShadow = true; out.push(m); }
  return out;
}

function montar() {
  const info = {}; for (const n of Object.keys(MODELOS)) if (pronto[n]) info[n] = preparar(n);
  const lugares = planejar(info), root = new THREE.Group(); root.name = 'favela';
  const _m = new THREE.Matrix4(), _p = new THREE.Matrix4();
  for (const [nome, I] of Object.entries(info)) {
    const meus = lugares.filter(l => l.nome === nome); if (!meus.length) continue;
    for (const pc of I.pecas) {
      const im = new THREE.InstancedMesh(pc.geo, pc.mat, meus.length);
      meus.forEach((l, i) => { _p.makeRotationY(l.rot).setPosition(l.x, l.y, l.z); im.setMatrixAt(i, _m.multiplyMatrices(_p, pc.m)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true;
      root.add(im);
    }
  }
  for (const l of lugares) addCollider({ x0: l.x - l.w / 2 * 0.9, z0: l.z - l.d / 2 * 0.9, x1: l.x + l.w / 2 * 0.9, z1: l.z + l.d / 2 * 0.9, h: l.y + l.h });
  for (const m of chao()) root.add(m);
  // alicerces/lajes de concreto embaixo das casas na encosta (nada fica flutuando)
  const alic = lugares.filter(l => l.base !== undefined && l.y - l.base > 0.3);
  if (alic.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x968b80, roughness: 1 }), alic.length), _s = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
    alic.forEach((l, i) => { const h = l.y - l.base + 0.8; im.setMatrixAt(i, _m.compose(_c.set(l.x, l.base - 0.8 + h / 2 + 0.02, l.z), _q, _s.set(l.w * 0.98, h, l.d * 0.98))); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; root.add(im);
  }

  // tira o mato e as árvores que ficaram dentro das casas, ruas e praça
  const cidade = new Set((G.world?.trees || []).flatMap(t => (t.ims || []).map(([im]) => im))), _v = new THREE.Vector3();
  const dentro = (x, z) => x < -HALF - 6 && x > -HALF - 180 && z > Z0 - 4 && z < Z1 + 2 && (lugares.some(l => Math.abs(x - l.x) < l.w / 2 + 1.5 && Math.abs(z - l.z) < l.d / 2 + 1.5) || (z > RUA.z0 - 1 && z < RUA.z1 + 1) || VIELAS.some(v => Math.abs(z - v) < VIELA) || FRENTES.some(f => x > f - 1 && x < f + 4.6) || (x > PRACA.x0 && x < PRACA.x1 && z > PRACA.z0 && z < PRACA.z1));
  for (const im of G.scene.children) {
    if (!im.isInstancedMesh || cidade.has(im) || im.count > 5000) continue;
    let mudou = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _m); _v.setFromMatrixPosition(_m); if (dentro(_v.x, _v.z)) { im.setMatrixAt(i, _m.makeScale(0, 0, 0)); mudou = true; } }
    if (mudou) im.instanceMatrix.needsUpdate = true;
  }
  G.scene.add(root); G.favela = root; G.favelaLugares = lugares; G.recoletarEstaticos?.(); G.recoletarLonge?.(); G.recoletarPropsSombra?.();
  console.log('[favela]', lugares.length, 'construções,', root.children.length, 'desenhos');
}

// carrega em segundo plano depois que o jogo começou (um modelo por vez)
const FILA = Object.keys(MODELOS).filter(n => n !== 'slums'); let tIni = 8, carregando = false, feito = false;
function proximo() {
  const n = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!n) return;
  pronto['_' + n] = true; carregando = true;
  loadGLTF('fav_' + n, '/jogo/assets/unity/favela/' + n + '.glb').then(g => { if (g) pronto[n] = true; carregando = false; setTimeout(proximo, 300); });
}
onFrame(dt => {
  if (!G.started || feito) return;
  if (!pronto._ini) { if ((tIni -= dt) > 0) return; pronto._ini = true; proximo(); return; }
  if (!carregando && FILA.every(n => pronto[n] || pronto['_' + n])) { feito = true; try { montar(); } catch (e) { console.warn('[favela]', e); } }
});
