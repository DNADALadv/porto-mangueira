// DESEMPENHO: carros e pessoas longe da câmera (já escondidos pela névoa) deixam de ser desenhados.
// Medido no Intel Iris: ~900 objetos a mais de 120 m custavam ~6 ms por quadro.
// Eles continuam existindo (andam, dirigem, batem); só não vão para a placa de vídeo.
import { G } from '../engine.js';
import { preset } from '../settings.js';
import { THREE } from '../engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// [desempenho] qualidade baixa/média: material "premium" (verniz/clearcoat) dos carros vira o padrão (quase igual, bem mais leve)
const conv = new WeakMap(); // [battle] não segura os materiais dos carros que já sumiram
function leve(m) {
  if (!m?.isMeshPhysicalMaterial) return m;
  let n = conv.get(m);
  if (!n) {
    n = new THREE.MeshStandardMaterial();
    for (const k of ['color', 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissive', 'emissiveMap', 'aoMap', 'alphaMap']) if (m[k] != null) n[k] = m[k]?.clone && k.endsWith('olor') || k === 'emissive' ? m[k].clone() : m[k];
    Object.assign(n, { roughness: m.roughness, metalness: m.metalness, emissiveIntensity: m.emissiveIntensity, transparent: m.transparent, opacity: m.opacity, side: m.side, envMapIntensity: m.envMapIntensity ?? 1, vertexColors: m.vertexColors, name: m.name });
    if (m.normalScale) n.normalScale.copy(m.normalScale);
    conv.set(m, n);
  }
  return n;
}
// [desempenho] junta as peças de cada carro que usam o mesmo material (o fastback tinha 81 peças = 81 desenhos por carro).
// As partes que se mexem sozinhas (cada roda, piloto da moto, torre do tanque, versões perto/longe) são juntadas à parte.
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4(), cacheJunto = new Map();
function juntar(c) {
  const u = c.model.userData;
  const cont = new Set([u.body || c.model, ...(u.wheels || []), u.lod?.hi, u.lod?.lo, u.rider, u.turret].filter(n => n?.isObject3D)); // lod falso (só setter) não é nó
  c.model.updateMatrixWorld(true);
  for (const N of cont) {
    _inv.copy(N.matrixWorld).invert();
    const grupos = new Map();
    N.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o === N || Array.isArray(o.material) || !o.visible || o.userData.dmgDecal || o.userData.naoJuntar) return;
      let p = o.parent, vis = true; while (p && !cont.has(p)) { if (!p.visible) vis = false; p = p.parent; }
      if (p !== N || !vis || Object.keys(o.geometry.morphAttributes || {}).length) return;
      if (/Glass_(Driver|Passa?e?nger|Rear|back)|Windshield|Rear_windows?|Glass_Body|Body_?glass|Headlights?_Glass|Taillights?_Glass|Bumper_(front|rear)(?!_inner)/i.test(o.name)) return; // [battle] vidros e para-choques ficam soltos (quebram e caem um por um)
      const k = o.material.uuid + '|' + o.castShadow + '|' + o.receiveShadow;
      if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(o);
    });
    let gi = 0;
    for (const lista of grupos.values()) {
      if (lista.length < 2) continue;
      // [battle] cache por modelo: o 2º carro do mesmo tipo só copia a malha já juntada (antes: 20-50 ms por carro que surgia = engasgo dirigindo)
      const ck = c.type + '|' + (gi++) + '|' + lista.length + '|' + lista.map(o => o.name + o.geometry.attributes.position.count).join(',');
      const pronto = cacheJunto.get(ck);
      if (pronto) {
        const m = new THREE.Mesh(pronto, lista[0].material); m.userData.shared = true; /* [battle] a mesma malha para todos os carros iguais (o dano copia antes de amassar) */ m.castShadow = lista[0].castShadow; m.receiveShadow = lista[0].receiveShadow; m.name = 'junto';
        N.add(m); for (const o of lista) o.parent.remove(o); continue;
      }
      const geos = lista.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(_mm.multiplyMatrices(_inv, o.matrixWorld)); return g; });
      const comuns = ['position', 'normal', 'uv', 'color'].filter(a => geos.every(g => g.attributes[a]));
      for (const g of geos) for (const a of Object.keys(g.attributes)) if (!comuns.includes(a)) g.deleteAttribute(a);
      let geo = null; try { geo = mergeGeometries(geos); } catch {}
      if (!geo) continue;
      if (cacheJunto.size < 400) cacheJunto.set(ck, geo.clone());
      const m = new THREE.Mesh(geo, lista[0].material); m.castShadow = lista[0].castShadow; m.receiveShadow = lista[0].receiveShadow; m.name = 'junto';
      N.add(m); for (const o of lista) o.parent.remove(o);
    }
  }
  u.juntoV = (u.juntoV || 0) + 1; // [battle] avisa o dano.js que as peças mudaram
}
// [desempenho] pré-compila os materiais em segundo plano: sem isso, a 1ª vez que um material aparece na tela
// (virar a câmera, carro novo surgindo) a placa de vídeo parava ~200-400 ms para preparar o shader (o "engasgo")
let precisaCompilar = true, compilando = false;
G.recompilar = () => { precisaCompilar = true; }; // [battle] modelos que carregam depois (vila, bichos, dragões) também são pré-aquecidos
async function compilarTudo() {
  if (compilando || !G.renderer || !G.scene || !G.camera) return;
  compilando = true; precisaCompilar = false; const _t0 = performance.now(); // [battle] medição
  // [desempenho] com compilação em paralelo disponível (leve.js): prepara a cena inteira SEM desenhar (não congela a tela).
  // Antes: desenhar tudo de uma vez travava o jogo de 1 a 25 s no início e a cada modelo novo carregado
  // [desempenho] com a compilação em paralelo do leve.js (cada tipo novo é preparado sozinho, sem congelar) isto não é mais
  // necessário — e preparar a cena inteira de uma vez custava até 1 s de tela parada
  if (G.shaderAssincrono) { compilando = false; return; }
  // o Chrome no Windows (ANGLE) só termina de preparar o shader quando DESENHA com ele: então desenha a cena inteira
  // uma vez numa imagem invisível de 64x64, com tudo à mostra (inclusive o que está longe ou escondido) e com sombra
  const r = G.renderer, mudou = [];
  G.scene.traverse(o => {
    if (!o.visible && !o.isLight && !o.userData.nuncaMostrar) { o.visible = true; mudou.push([o, 'visible', false]); } // luzes ficam como estão (o shader depende de quantas há)
    if ((o.isMesh || o.isPoints || o.isSprite) && o.frustumCulled) { o.frustumCulled = false; mudou.push([o, 'frustumCulled', true]); }
  });
  const alvo = new THREE.WebGLRenderTarget(64, 64), antes = r.getRenderTarget();
  try {
    r.setRenderTarget(alvo); r.shadowMap.needsUpdate = true; r.render(G.scene, G.camera);
    // variante da noite: postes acesos (o shader muda com a quantidade de luzes; sem isso engasgava ao anoitecer)
    // (de 1 até o máximo de postes acesos que a qualidade permite, porque cada quantidade é um shader diferente)
    const postes = [], max = 0; // [desempenho] o nº de luzes dos postes agora é fixo (world.js): não há variantes para preparar
    for (let k = 1; k <= max; k++) { postes.forEach((l, i) => (l.visible = i < k)); r.render(G.scene, G.camera); }
    postes.forEach(l => (l.visible = false));
  }
  catch (e) { console.warn('aquecer', e); }
  finally { r.setRenderTarget(antes); for (const [o, k, v] of mudou) o[k] = v; alvo.dispose(); r.shadowMap.needsUpdate = true; }
  compilando = false; (G._compLog ||= []).push(Math.round(performance.now() - _t0));
}
setInterval(() => { if (G.started && precisaCompilar) compilarTudo(); }, 1000);
const vistos = new Set();
function materiaisNovos(c) { let novo = false; c.model.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const k = m.type + '|' + (m.map ? 1 : 0) + (m.normalMap ? 1 : 0) + (m.vertexColors ? 1 : 0) + (m.transparent ? 1 : 0); if (!vistos.has(k)) { vistos.add(k); novo = true; } } }); if (novo) precisaCompilar = true; }
function aliviar(c) {
  c._leve = true;
  // só carros e motos comuns: helicóptero (pás do rotor), barco e tanque têm peças que o jogo mexe uma a uma
  if (c.T && !c.heli && !c.boat && !c.T.tank) try { juntar(c); } catch (e) { console.warn('juntar peças', c.type, e); }
  if (!['baixo', 'medio'].includes(G.settings?.qualidade)) return materiaisNovos(c);
  c.model.traverse(o => { if (o.isMesh) { if (Array.isArray(o.material)) o.material = o.material.map(leve); else o.material = leve(o.material); } });
  materiaisNovos(c); const u = c.model.userData; if (u.paint) u.paint = leve(u.paint); if (u.paintLo) u.paintLo = leve(u.paintLo); // carcaça queimada continua escurecendo a pintura certa
}
setInterval(() => {
  if (!G.started || !G.camera) return;
  const D = preset()?.distLonge || 1e9, cp = G.camera.position, D2 = D * D, A2 = (D * 0.75) ** 2;
  for (const c of G.cars) {
    const m = c.model; if (!m) continue;
    if (!c._leve) aliviar(c);
    const mine = c === G.player?.inCar || c.falling;
    const v = mine || (c.pos.x - cp.x) ** 2 + (c.pos.z - cp.z) ** 2 < D2;
    if (m.visible !== v) m.visible = v;
  }
  for (const a of G.actors) {
    const r = a.model?.root; if (!r) continue;
    const v = (a.pos.x - cp.x) ** 2 + (a.pos.z - cp.z) ** 2 < (a.K?.boss || a.K?.scale > 1.2 ? D2 : A2);
    if (r.visible !== v) r.visible = v;
  }
}, 250);
