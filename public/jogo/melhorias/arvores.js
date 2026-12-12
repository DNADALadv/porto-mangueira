// Battle Boys — PALMEIRAS E ÁRVORES REAIS do projeto da Unity (Sketchfab, CC BY 4.0 — créditos em assets/unity/LICENCAS.txt).
// As 884 árvores da cidade são feitas à mão e bem leves (256 triângulos). Os modelos reais têm 6-12 mil, então só as árvores
// PERTO da câmera viram o modelo real (detalhe por distância). Cada modelo é 1 "pool" instanciado com capacidade fixa:
// poucas chamadas de desenho no total. No baixo fica tudo como antes. Árvore derrubada (broken) é ignorada.
import { G, THREE, ASSETS, loadGLTF, mergeGeometries } from '../engine.js';
import { onFrame } from './fx.js';

const MODELOS = {
  palm4:       { altura: 10.5 },
  palm1:       { altura: 7.5 },
  arvore_copa: { altura: 11 },
  tree_street: { altura: 8 },
};
// tipo de árvore do jogo → modelos (sorteados por árvore, sempre o mesmo para a mesma árvore)
const TROCA = { palmeira: ['palm4', 'palm4', 'palm1'], grande: ['tree_street', 'tree_street', 'arvore_copa'], pequena: ['tree_street'] };
const ESCALA_TIPO = { palmeira: 1, grande: 1, pequena: 0.7 };
// [desempenho] Iris Xe: raio e quantidade menores no médio; sombra das árvores reais só no alto/ultra
const RAIO = { baixo: 0, medio: 60, alto: 140, ultra: 220 }, CAP = 60, CAP_Q = { medio: 30, alto: 40, ultra: 60 };
const pronto = {}, pools = {};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// junta as partes do modelo por material, centraliza, apoia no chão e mede a altura
function preparar(nome) {
  const sc = ASSETS.gltf['arv_' + nome].scene; sc.updateMatrixWorld(true);
  const box = new THREE.Box3(); sc.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(b.min.x)) box.union(b); } });
  const c = box.getCenter(new THREE.Vector3()), h = box.max.y - box.min.y, k = MODELOS[nome].altura / h;
  const norm = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const grupos = new Map();
  sc.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!grupos.has(o.material)) grupos.set(o.material, []); grupos.get(o.material).push(g);
  });
  const partes = [];
  for (const [mat, geos] of grupos) {
    let geo = null; try { geo = geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch {} if (!geo) continue;
    // folhas: recorte em vez de transparência (sem ordenar = mais leve e sem "buracos")
    if (mat.transparent || mat.alphaMap || (mat.map && /leaf|folha|cluster|palm|vine|branch/i.test(mat.name || ''))) { mat.transparent = false; mat.alphaTest = 0.45; mat.depthWrite = true; mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
    geo.computeBoundingSphere(); partes.push({ geo, mat });
  }
  return partes;
}

function criarPools() {
  for (const nome of Object.keys(MODELOS)) {
    if (!pronto[nome]) continue;
    const partes = preparar(nome), meshes = [];
    for (const p of partes) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, CAP); im.count = 0; im.castShadow = false; im.receiveShadow = true;
      im.frustumCulled = true; // [desempenho] a esfera é recalculada a cada vez que o pool é preenchido (atualizar)
      G.scene.add(im); meshes.push(im);
    }
    pools[nome] = { meshes, usados: [] };
  }
}

// cada árvore: qual modelo, escala e a matriz original (para devolver quando sair do raio)
function modeloDe(t) { const L = TROCA[t.kind]; if (!L) return null; const h = Math.abs(Math.floor(t.x * 13.1 + t.z * 7.7)) % L.length; return pronto[L[h]] ? L[h] : null; }
let tUpd = 0, reais = new Set(), qAnt = null;
function atualizar() {
  const W = G.world, cam = G.camera?.position; if (!W?.trees || !cam) return;
  const q = G.settings?.qualidade || 'medio', R = RAIO[q] ?? 60, cap = Math.min(CAP, CAP_Q[q] ?? 30), sombra = q === 'alto' || q === 'ultra';
  // quais árvores ficam reais agora (as mais perto, até a capacidade de cada modelo)
  const cand = [];
  if (R > 0) for (const t of W.trees) { if (t.broken || !t.ims?.length) continue; const d = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2; if (d < R * R) { const m = modeloDe(t); if (m) cand.push([d, t, m]); } }
  cand.sort((a, b) => a[0] - b[0]);
  const novos = new Set(), porModelo = {};
  for (const [, t, m] of cand) { porModelo[m] = porModelo[m] || []; if (porModelo[m].length < cap) { porModelo[m].push(t); novos.add(t); } }
  const sujos = new Set();
  // as que saíram do raio voltam a ser a árvore leve
  for (const t of reais) if (!novos.has(t) && !t.broken) for (const [im, i] of t.ims) { im.setMatrixAt(i, t._m0); sujos.add(im); }
  // as que entraram: guarda a matriz leve e "some" com ela
  for (const t of novos) if (!reais.has(t)) for (const [im, i] of t.ims) { if (!t._m0) { t._m0 = new THREE.Matrix4(); im.getMatrixAt(i, t._m0); } im.setMatrixAt(i, ZERO); sujos.add(im); }
  for (const im of sujos) im.instanceMatrix.needsUpdate = true;
  reais = novos;
  // enche os pools
  for (const [nome, P] of Object.entries(pools)) {
    const L = porModelo[nome] || [];
    for (const im of P.meshes) {
      for (let i = 0; i < L.length; i++) { const t = L[i]; _e.set(0, t.r || 0, 0); _q.setFromEuler(_e); _m.compose(_v.set(t.x, 0.15, t.z), _q, _s.setScalar((t.s || 1) * ESCALA_TIPO[t.kind])); im.setMatrixAt(i, _m); }
      im.count = L.length; im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere(); // [desempenho] recorte pela tela com a esfera das árvores atuais
      if (im.castShadow !== sombra) { im.castShadow = sombra; G.renderer && (G.renderer.shadowMap.needsUpdate = true); }
    }
  }
}

const FILA = Object.keys(MODELOS); let tIni = 10, carregando = false, prontoTudo = false;
function proximo() {
  if (G.leve) return; // [celular] árvores reais (~2,2 MB) não carregam no celular (as árvores simples continuam)
  const n = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!n) return;
  pronto['_' + n] = true; carregando = true;
  loadGLTF('arv_' + n, '/jogo/assets/unity/arvores/' + n + '.glb').then(g => { if (g) pronto[n] = true; carregando = false; setTimeout(proximo, 300); });
}
onFrame(dt => {
  if (!G.started) return;
  if (!pronto._ini) { if ((tIni -= dt) > 0) return; pronto._ini = true; proximo(); return; }
  if (!prontoTudo) { if (carregando || !FILA.every(n => pronto[n] || pronto['_' + n])) return; prontoTudo = true; try { criarPools(); } catch (e) { console.warn('[arvores]', e); } }
  const q = G.settings?.qualidade; if (q !== qAnt) { qAnt = q; tUpd = 0; }
  if ((tUpd -= dt) > 0) return; tUpd = 0.4;
  try { atualizar(); } catch (e) { console.warn('[arvores]', e); }
});
