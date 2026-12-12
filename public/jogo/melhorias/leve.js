// Battle Boys — DESEMPENHO (medido): 1,5 milhão de triângulos por quadro vinham das ÁRVORES e PEDRAS das montanhas
// (desenhadas até 1,5 km, onde a névoa já esconde tudo) e da sombra delas. Aqui:
//  • árvores/pedras fora da cidade além da distância da qualidade não são desenhadas;
//  • no baixo/médio elas não projetam sombra (prédios, carros, pessoas e bichos continuam com sombra).
import { G, THREE } from '../engine.js';
import { HALF } from '../world.js';
import { onFrame } from './fx.js';

const LONGE = { baixo: 220, medio: 320, alto: 520, ultra: 900 };
let lista = null, t = 0, qAnt = null;
function coletar() {
  lista = [];
  G.scene.traverse(o => {
    if (!o.isInstancedMesh || o.count < 2 || (G.mansoes && o.parent === G.mansoes)) return; // (mansões têm o próprio detalhe por distância)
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
  if (!lista) { if ((t -= dt) > 0) return; coletar(); if (!lista.length) { lista = null; t = 3; return; } } // [battle] antes varria a cena inteira todo quadro quando não achava nada
  if ((t -= dt) > 0) return; t = 0.4;
  const q = G.settings?.qualidade || 'medio', lim = (LONGE[q] || 320) * (G.celular ? 0.6 : 1), cam = G.camera.position; // [celular] mata/pedras somem mais perto
  const sombraOk = (q === 'alto' || q === 'ultra') && !G.celular;
  for (const it of lista) {
    const d = Math.hypot(it.c.x - cam.x, it.c.z - cam.z) - it.r;
    const v = d < lim; if (it.o.visible !== v) it.o.visible = v;
    const s = it.sombra && sombraOk; if (it.o.castShadow !== s) { it.o.castShadow = s; G.renderer && (G.renderer.shadowMap.needsUpdate = true); }
  }
  if (q !== qAnt) { qAnt = q; lista = null; } // trocou a qualidade: recoleta (alguns módulos recriam malhas)
});
// [desempenho] módulos que montam malhas instanciadas depois (favela, mansões...) chamam isto para entrarem no corte por distância
G.recoletarLonge = () => { lista = null; t = 0.5; };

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
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isSprite || !o.geometry || o.frustumCulled === false || o.userData.semLonge) return; // [céu] domo/raio seguem a câmera: nunca somem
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
  const q = G.settings?.qualidade || 'medio', lim = Math.min(LONGE_PREDIOS[q] ?? 400, G.celular ? 200 + 120 * ['baixo', 'medio', 'alto', 'ultra'].indexOf(q) : 1e9), cam = G.camera.position; // [celular] 200/320/440/560 m
  if ((G._limpaEst = (G._limpaEst || 0) + 1) % 60 === 0) estaticos = estaticos.filter(it => it.o.parent); // [battle] solta o que já saiu da cena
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
const vidroVisto = new WeakSet(); let tVidro = 0, nVidro = 0;
// [desempenho] varrer a cena inteira a cada 2-3 s custava um pico: agora só os objetos novos (filhos diretos da cena que ainda
// não foram vistos) a cada passada, e a cena inteira só a cada ~12-15 s (pega peças penduradas depois em grupos antigos)
function percorrer(vistos, tudo, fn) {
  if (tudo) { G.scene.traverse(fn); for (const top of G.scene.children) vistos.add(top); return; }
  for (const top of G.scene.children) if (!vistos.has(top)) { vistos.add(top); top.traverse(fn); }
}
const topVidro = new WeakSet(), topTex = new WeakSet();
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
  percorrer(topVidro, nVidro++ % 6 === 0, o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) trocarVidro(m); });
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
// (o redutor durante o jogo foi trocado por arquivos já reduzidos em assets/leve — engine.js/loadGLTF: reduzir aqui travava ~2 s)

// ---------------------------------------------------------------- SHADER SEM CONGELAR (compilação em paralelo)
// medido (Iris Xe, D3D11): cada shader novo trava a tela ~250 ms, e ao apertar JOGAR eram centenas de uma vez (6 a 15 s parado).
// Todo carro/pessoa/bicho/efeito/prédio de um tipo novo congelava a tela na 1ª vez que aparecia.
// Agora, na hora de desenhar cada objeto: se o shader dele ainda não está pronto, a placa compila EM PARALELO
// (KHR_parallel_shader_compile) e o objeto só aparece quando fica pronto — alguns quadros depois, sem travar nada.
let paralelo = null;
function instalar() {
  const R = G.renderer; if (!R || !G.scene) return false;
  if (R._battleAsync) return true;
  R._battleAsync = true;
  paralelo = !!R.getContext().getExtension('KHR_parallel_shader_compile') && typeof R.compile === 'function';
  if (!paralelo) return true;
  G.shaderAssincrono = true;
  const props = R.properties, fila = [], pedidos = new WeakSet(), desde = new WeakMap();
  const desenhar = R.renderBufferDirect;
  let naCenaPrincipal = false, pulados = 0;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (naCenaPrincipal && material) {
      const prog = props.get(material).currentProgram;
      if (!prog || !prog.isReady()) {
        const t0 = desde.get(material), agora = performance.now();
        if (t0 === undefined) desde.set(material, agora);
        if (t0 === undefined || agora - t0 < 3000) { // segurança: depois de 3 s desenha de qualquer jeito
          if (!prog && !pedidos.has(material)) { pedidos.add(material); fila.push([object, camera]); }
          pulados++; return;
        }
      } else if (desde.has(material)) desde.delete(material);
    }
    try { return desenhar.call(this, camera, scene, geometry, material, object, group); }
    catch (e) { if (e === ESPERA) { pulados++; return; } throw e; }
  };
  // variação nova de um shader criada na hora do desenho (luzes, sombra, ambiente...): o three.js ia esperar a compilação
  // ali mesmo (era isso que congelava). Aqui o desenho daquele objeto é pulado até a placa terminar em paralelo.
  const ESPERA = {}, progs = R.info.programs, empurrar = progs.push;
  progs.push = function (...ps) {
    for (const p of ps) {
      const gu = p.getUniforms, t0 = performance.now();
      p.getUniforms = function () {
        if (naCenaPrincipal && !p.isReady() && performance.now() - t0 < 3000) throw ESPERA;
        p.getUniforms = gu; return gu.call(this);
      };
    }
    return empurrar.apply(this, ps);
  };
  const render = R.render;
  R.render = function (scene, camera) {
    const antes = naCenaPrincipal; naCenaPrincipal = scene === G.scene; // (a água/espelho desenham a cena DENTRO do desenho principal)
    try { return render.call(this, scene, camera); }
    finally {
      naCenaPrincipal = antes;
      // depois do quadro: pede a compilação (em paralelo) do que ficou esperando — até 8 por quadro
      if (scene === G.scene && !antes && fila.length && R.getRenderTarget() !== undefined) {
        const alvo = R.getRenderTarget();
        try { R.setRenderTarget(G.composer?.renderTarget1 || null); for (let n = 0; n < 8 && fila.length; n++) { const [o, c] = fila.shift(); try { R.compile(o, c, G.scene); } catch {} } }
        finally { R.setRenderTarget(alvo); }
      }
    }
  };
  G._shaderInfo = () => ({ fila: fila.length, pulados });
  return true;
}
G._instalarShaderAsync = instalar;
// [desempenho] prepara (em paralelo) os shaders de um grupo grande ANTES dele aparecer: mansões, braços da 1ª pessoa,
// 1º pedestre de cada tipo. Usa o mesmo alvo de desenho do jogo (senão o three.js prepara uma variante que nunca é usada).
G.precompilar = obj => {
  const R = G.renderer; if (!obj || !R || !G.scene || !G.camera || !paralelo || typeof R.compileAsync !== 'function') return;
  const alvo = R.getRenderTarget();
  try { R.setRenderTarget(G.composer?.renderTarget1 || null); R.compileAsync(obj, G.camera, G.scene).catch(() => {}); }
  catch {} finally { R.setRenderTarget(alvo); }
};
const _inst = setInterval(() => { if (instalar()) clearInterval(_inst); }, 20);

// ---------------------------------------------------------------- TEXTURAS ENVIADAS AOS POUCOS (baixo/médio)
// medido: ao chegar num lugar novo (praia, vila) ~60 texturas subiam de uma vez = engasgo de ~130 ms. Com as texturas de 512 px
// (assets/leve) tudo cabe na memória da placa, então elas são enviadas antes, 1 por quadro, em segundo plano.
const TEXS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'specularIntensityMap', 'specularColorMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'lightMap'];
const filaTex = [], naFilaTex = new WeakSet(); let tTex = 3, nTex = 0;
onFrame(dt => {
  const R = G.renderer, q = G.settings?.qualidade; if (!R || !G.scene || q === 'ultra' || G.memoriaCritica) return; // [celular] memória no limite: textura só sobe quando aparece de verdade
  if ((tTex -= dt) <= 0) {
    tTex = 3;
    percorrer(topTex, nTex++ % 5 === 0, o => {
      const ms = o.material; if (!ms) return;
      for (const m of Array.isArray(ms) ? ms : [ms]) for (const k of TEXS) {
        const t = m[k]; if (!t || !t.isTexture || naFilaTex.has(t) || t.isRenderTargetTexture || !t.image) continue;
        naFilaTex.add(t); if (R.properties.get(t).__version !== t.version) filaTex.push(t);
      }
    });
  }
  const t = filaTex.shift();
  if (t) try { if (R.properties.get(t).__version !== t.version && t.image) R.initTexture(t); } catch {}
});
