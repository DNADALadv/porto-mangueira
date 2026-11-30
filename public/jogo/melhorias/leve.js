// Battle Boys — DESEMPENHO (medido): 1,5 milhão de triângulos por quadro vinham das ÁRVORES e PEDRAS das montanhas
// (desenhadas até 1,5 km, onde a névoa já esconde tudo) e da sombra delas. Aqui:
//  • árvores/pedras fora da cidade além da distância da qualidade não são desenhadas;
//  • no baixo/médio elas não projetam sombra (prédios, carros, pessoas e bichos continuam com sombra).
import { G } from '../engine.js';
import { HALF } from '../world.js';
import { onFrame } from './fx.js';

const LONGE = { baixo: 220, medio: 320, alto: 520, ultra: 900 };
let lista = null, t = 0, qAnt = null;
function coletar() {
  lista = [];
  G.scene.traverse(o => {
    if (!o.isInstancedMesh || o.count < 2) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (!o.boundingSphere) o.computeBoundingSphere?.();
    const s = o.boundingSphere || o.geometry.boundingSphere; if (!s) return;
    const c = s.center.clone().applyMatrix4(o.matrixWorld);
    const fora = Math.abs(c.x) > HALF + 20 || c.z < -HALF - 20 || c.z > HALF + 25; // mata, montanhas, praia: não mexe nos postes/props da cidade
    o.userData.sombraOrig ??= o.castShadow; // guarda a sombra original (para voltar no alto/ultra)
    if (fora) lista.push({ o, c, r: s.radius, sombra: o.userData.sombraOrig });
  });
}
onFrame(dt => {
  if (!G.world || !G.camera) return;
  if (!lista) { coletar(); if (!lista.length) { lista = null; return; } }
  if ((t -= dt) > 0) return; t = 0.4;
  const q = G.settings?.qualidade || 'medio', lim = LONGE[q] || 320, cam = G.camera.position;
  const sombraOk = q === 'alto' || q === 'ultra';
  for (const it of lista) {
    const d = Math.hypot(it.c.x - cam.x, it.c.z - cam.z) - it.r;
    const v = d < lim; if (it.o.visible !== v) it.o.visible = v;
    const s = it.sombra && sombraOk; if (it.o.castShadow !== s) { it.o.castShadow = s; G.renderer && (G.renderer.shadowMap.needsUpdate = true); }
  }
  if (q !== qAnt) { qAnt = q; lista = null; } // trocou a qualidade: recoleta (alguns módulos recriam malhas)
});

// ---------------------------------------------------------------- PRÉDIOS E DETALHES LONGE
// medido: ~690 objetos dentro da visão = ~1.600 desenhos por quadro com a sombra. O que está além da distância da qualidade
// sai da câmera pela "camada" (layers) — não mexe no .visible que outros módulos usam (vidro quebrado, interiores etc.)
const LONGE_PREDIOS = { baixo: 260, medio: 400, alto: 700, ultra: 1e9 };
let estaticos = null, t2 = 0, tColeta = 6;
function coletarEstaticos() {
  const pular = new Set([...(G.cars || []).map(c => c.model), ...(G.actors || []).map(a => a.model?.root), G.player?.model?.root].filter(Boolean));
  estaticos = [];
  for (const top of G.scene.children) {
    if (pular.has(top) || top.isCamera || top.isLight || top.name === 'aquecimento') continue;
    top.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isSprite || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.updateWorldMatrix(true, false);
      const sc = o.getWorldScale(o.userData._sc ||= new o.position.constructor()), r = o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z);
      if (r > 160) return; // terreno, ruas, mar, céu: grandes demais para sumir
      const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
      estaticos.push({ o, c, r, fora: false });
    });
  }
}
onFrame(dt => {
  if (!G.world || !G.camera || !G.started) return;
  if (!estaticos) { if ((tColeta -= dt) > 0) return; coletarEstaticos(); } // espera a vila e os modelos novos montarem
  if ((t2 -= dt) > 0) return; t2 = 0.3;
  const q = G.settings?.qualidade || 'medio', lim = LONGE_PREDIOS[q] ?? 400, cam = G.camera.position;
  for (const it of estaticos) {
    const fora = Math.hypot(it.c.x - cam.x, it.c.z - cam.z) - it.r > lim;
    if (fora !== it.fora) { it.fora = fora; if (fora) it.o.layers.disable(0); else it.o.layers.enable(0); }
  }
});
G.recoletarEstaticos = () => { if (estaticos) for (const it of estaticos) it.o.layers.enable(0); estaticos = null; tColeta = 0.5; };

// ---------------------------------------------------------------- SOMBRA DOS OBJETOS PEQUENOS DA CIDADE
// bancos, lixeiras, hidrantes, arbustos: ~145 desenhos a mais na passada da sombra (o pico a cada 3 quadros).
// No baixo/médio só o poste projeta sombra; vidro e lâmpada do poste nunca (não fazem sombra de verdade).
let propsSombra = null, qSombra = null;
onFrame(() => {
  if (!G.world || !G.started) return;
  const q = G.settings?.qualidade || 'medio';
  if (q !== qSombra) propsSombra = null; // trocou a qualidade: o mundo pode ter recriado os objetos
  if (!propsSombra) { propsSombra = []; G.scene.traverse(o => { if (o.isInstancedMesh && o.count < 200 && (o.userData.sombraOrig ?? o.castShadow)) { o.userData.sombraOrig ??= o.castShadow; propsSombra.push(o); } }); qSombra = null; }
  if (q === qSombra) return; qSombra = q;
  const leve = q === 'baixo' || q === 'medio';
  for (const o of propsSombra) {
    const nm = (o.name || o.material?.name || '');
    const vidro = /glass|bulb|vidro/i.test(nm), poste = /street_lamp_01$/i.test(nm);
    o.castShadow = !vidro && (!leve || (poste && q === 'medio'));
  }
  G.renderer && (G.renderer.shadowMap.needsUpdate = true);
});
G.recoletarPropsSombra = () => { propsSombra = null; };

// ---------------------------------------------------------------- VIDRO "TRANSMISSION" → VIDRO TRANSPARENTE
// medido: alguns modelos baixados (carros/barcos) vêm com vidro de transmissão. Basta UM desses na tela para o three.js
// desenhar a cidade inteira DUAS vezes por quadro (passada extra de refração). Troca por vidro transparente comum: mesma cara, metade do custo.
const vidroVisto = new WeakSet(); let tVidro = 0;
function trocarVidro(m) {
  if (vidroVisto.has(m)) return; vidroVisto.add(m);
  if (!(m.transmission > 0)) return;
  const tr = m.transmission; m.transmission = 0;
  m.transparent = true; m.opacity = Math.min(m.opacity ?? 1, 0.25 + (1 - tr) * 0.6); m.depthWrite = false;
  if (m.roughness !== undefined) m.roughness = Math.min(m.roughness, 0.15);
  m.needsUpdate = true;
}
onFrame(dt => {
  if (!G.scene || (tVidro -= dt) > 0) return; tVidro = 2;
  G.scene.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) trocarVidro(m); });
});

// ---------------------------------------------------------------- MEMÓRIA DE VÍDEO + PREPARO DE SHADER
// medido (Intel Iris, médio): com as texturas da cidade toda carregadas (~1,4 GB, quase tudo 1024x1024) a placa compartilhada
// estoura a memória e o jogo cai para 3 FPS — e isso acontece aos poucos jogando (por isso "trava cada vez mais").
// Aqui toda textura grande é reduzida ANTES de ir para a placa, conforme a qualidade (fora da linha principal: createImageBitmap).
// 512 no baixo/médio = 4x menos memória (a nitidez do pós-processamento compensa); 1024 no alto; 2048 no ultra.
const LIMITE_TEX = { baixo: 512, medio: 512, alto: 1024, ultra: 2048 };
const TEX = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'specularMap', 'clearcoatNormalMap', 'sheenColorMap', 'transmissionMap'];
const TEX_K = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
const reduzidas = new WeakMap(), emCurso = new WeakSet(), texAtual = new WeakSet(), matsVistos = new WeakSet(), chaves = new Set(), filaObj = [], naFilaObj = new WeakSet();
let tScan = 0, emAndamento = 0;
// tipo de shader (não cada material): só prepara quando aparece um tipo que ainda não existia, e só aquele objeto
const chave = (m, o) => [m.type, ...TEX_K.map(k => m[k] ? 1 : 0), m.vertexColors ? 1 : 0, m.transparent ? 1 : 0, m.alphaTest > 0 ? 1 : 0, m.side, m.flatShading ? 1 : 0, o.isSkinnedMesh ? 1 : 0, o.isInstancedMesh ? 1 : 0, o.morphTargetInfluences ? 1 : 0, m.defines ? JSON.stringify(m.defines) : ''].join('');
function reduzir(t, lim) {
  const src = t.source, img = src?.data; if (!img || t.isRenderTargetTexture || t.isCanvasTexture || t.isVideoTexture || t.isDataTexture || t.isCompressedTexture) return;
  const w = img.width || 0, h = img.height || 0;
  if (reduzidas.has(src) && !texAtual.has(t) && !emCurso.has(src)) { texAtual.add(t); if (reduzidas.get(src) === lim) { t.needsUpdate = true; return; } } // outra textura com a mesma imagem
  if (Math.max(w, h) <= lim) return;
  if (reduzidas.get(src) === lim || emCurso.has(src)) return; reduzidas.set(src, lim); emCurso.add(src);
  if (typeof createImageBitmap !== 'function' || !(img instanceof ImageBitmap || img instanceof HTMLImageElement || img instanceof HTMLCanvasElement)) return;
  const k = lim / Math.max(w, h), nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
  emAndamento++;
  // ImageBitmap ignora o flipY do WebGL: imagem comum (flipY=true) já sai virada no bitmap
  const virar = t.flipY && !(img instanceof ImageBitmap);
  createImageBitmap(img, { resizeWidth: nw, resizeHeight: nh, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: virar ? 'flipY' : 'from-image' })
    .then(bmp => { if (src.data !== img) { bmp.close?.(); return; } if (virar) t.flipY = false; src.data = bmp; t.needsUpdate = true; texAtual.add(t); if (img instanceof ImageBitmap) img.close?.(); })
    .catch(() => {}).finally(() => { emAndamento--; emCurso.delete(src); });
}
onFrame(dt => {
  const R = G.renderer; if (!R || !G.scene) return;
  if ((tScan -= dt) > 0 || emAndamento > 8) return;
  tScan = 1.5; const lim = LIMITE_TEX[G.settings?.qualidade] || 512;
  G.scene.traverse(o => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!matsVistos.has(m)) { matsVistos.add(m); const k = chave(m, o); if (!chaves.has(k)) { chaves.add(k); if (G.started && !naFilaObj.has(o)) { naFilaObj.add(o); filaObj.push(o); } } }
      for (const k in m) { if (k[0] === '_' || !/map$/i.test(k)) continue; const t = m[k]; if (t?.isTexture) reduzir(t, lim); } // todos os mapas (inclusive especular/verniz dos carros)
    }
  });
});
onFrame(() => { // shader de um tipo novo: prepara só aquele objeto (não a cena inteira), 1 por quadro
  if (!filaObj.length || !G.camera || !G.renderer) return;
  const o = filaObj.shift(); naFilaObj.delete(o); if (!o.parent) return;
  try { G.renderer.compile(o, G.camera, G.scene); } catch {}
});
