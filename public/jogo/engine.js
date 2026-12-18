// Motor do jogo: render 3D, câmera, controles, sons sintetizados, partículas e utilidades.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { N8AOPass } from './lib/N8AO.js'; // oclusão de ambiente rápida (github.com/N8python/n8ao, CC0)
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
// "color grading" de cinema: sombras frias, luzes quentes, curva S de contraste, cor mais viva e vinheta
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, warm: { value: 1 }, vig: { value: 0.32 }, night: { value: 0 }, lift: { value: 0 }, contraste: { value: 1 }, saturacao: { value: 1 }, nitidez: { value: 0.3 }, texel: { value: new THREE.Vector2(1 / 1280, 1 / 720) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float warm, vig, night, lift, contraste, saturacao, nitidez; uniform vec2 texel; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    // [grafico] nitidez (unsharp mask leve): devolve detalhe às texturas, mais forte quando a resolução cai
    vec3 viz = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
    c = max(c + (c - viz * 0.25) * nitidez, 0.0);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // sombras puxando para azul, luzes para dourado (split toning)
    vec3 shadowTint = mix(vec3(0.93, 0.98, 1.07), vec3(0.9, 0.95, 1.12), night);
    vec3 hiTint = mix(vec3(1.06, 1.01, 0.92), vec3(1.0), night);
    c *= mix(shadowTint, hiTint * warm + (1.0 - warm), smoothstep(0.15, 0.75, l));
    // curva S suave
    // [noite] à noite a curva S quase some (ela esmagava os tons escuros) e as sombras sobem um pouco, puxando para azul-luar
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.35 * (1.0 - 0.85 * lift));
    c += vec3(0.010, 0.014, 0.026) * lift * (1.0 - smoothstep(0.0, 0.35, l));
    // vibrance: realça cores pouco saturadas
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = mx - mn;
    c = mix(vec3(l), c, 1.0 + 0.28 * (1.0 - sat));
    // [grafico] contraste e saturação das configurações (antes era um filtro CSS no canvas: uma passada extra na placa de vídeo)
    c = (c - 0.5) * contraste + 0.5; c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, saturacao);
    // vinheta
    vec2 d = vUv - 0.5; c *= 1.0 - vig * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`,
};
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { preset, chaveSettings } from './settings.js';

// ---------- [celular] detecção do aparelho e compatibilidade (Safari/iOS antigo, Android) ----------
// ?celular=1 força o modo celular (teste no PC) • ?celular=0 desliga • ?leve=1 só pula o conteúdo opcional pesado
const _qs = new URLSearchParams(location.search), _ua = navigator.userAgent || '';
const _mm = q => { try { return matchMedia(q).matches; } catch { return false; } };
const IOS = /iPhone|iPad|iPod/i.test(_ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const CELULAR = _qs.get('celular') === '1' || (_qs.get('celular') !== '0' && (IOS || /Android|Mobile|Silk|Kindle/i.test(_ua) || (_mm('(pointer: coarse)') && !_mm('(any-pointer: fine)'))));
// polyfills baratos (só entram se faltar): iOS 14/15 e Android antigos
{
  const def = (o, k, v) => { if (o && !o[k]) try { Object.defineProperty(o, k, { value: v, writable: true, configurable: true }); } catch {} };
  const at = function (i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i]; };
  def(Array.prototype, 'at', at); def(String.prototype, 'at', at);
  def(Array.prototype, 'findLast', function (f, t) { for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; });
  def(Array.prototype, 'findLastIndex', function (f, t) { for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1; });
  def(String.prototype, 'replaceAll', function (a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(typeof b === 'function' ? b(a) : b); });
  def(Object, 'hasOwn', (o, k) => Object.prototype.hasOwnProperty.call(o, k));
  def(window, 'structuredClone', v => (v === undefined ? v : JSON.parse(JSON.stringify(v))));
  def(window, 'requestIdleCallback', cb => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 8 }), 1));
  def(window, 'cancelIdleCallback', id => clearTimeout(id));
  if (window.AbortSignal) def(AbortSignal, 'timeout', ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; });
  // ctx.roundRect (Safari < 16): o rótulo com nome (makeLabel) quebrava sem ele
  if (window.CanvasRenderingContext2D) def(CanvasRenderingContext2D.prototype, 'roundRect', function (x, y, w, h, r = 0) {
    r = Math.min(Array.isArray(r) ? r[0] || 0 : r, w / 2, h / 2);
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  });
  // iPhone não tem trava do mouse: sem isto o fluidez.js embrulhava "undefined" e o botão JOGAR dava erro
  if (window.Element) def(Element.prototype, 'requestPointerLock', function () {});
  if (!window.AudioContext && window.webkitAudioContext) window.AudioContext = window.webkitAudioContext;
  // [celular] UM só contexto de áudio para o jogo todo (antes ~15 módulos criavam o seu): no iOS cada um precisava ser
  // destravado num toque e cada um gasta memória/bateria. Todos continuam funcionando igual (mesmo destino de som).
  if (CELULAR && window.AudioContext) {
    const AC0 = window.AudioContext; let unico = null;
    const AudioContextUnico = function () { if (!unico || unico.state === 'closed') unico = new AC0(); return unico; };
    AudioContextUnico.prototype = AC0.prototype;
    window.AudioContext = window.webkitAudioContext = AudioContextUnico;
  }
}

export const G = {
  scene: null, camera: null, renderer: null,
  keys: {}, mouse: { dx: 0, dy: 0, down: false, right: false, wheel: 0 },
  locked: false, t: 0, dt: 0,
  player: null, actors: [], cars: [], pickups: [], projectiles: [], effects: [],
  world: null, wanted: 0, wantedTimer: 0, money: 0, paused: true,
  shake: 0, dayTime: 0.35, raining: false,
  stats: { kills: 0, deaths: 0, carsFallen: 0 },
};
// [celular] G.celular: aparelho de toque (qualidade/memória de celular) • G.leve: módulos opcionais pesados (mansões, favela,
// barcos, árvores reais, carros especiais, pedestres MakeHuman) não carregam • G.memoriaCritica: o aparelho já perdeu o
// contexto gráfico nesta sessão (ou tem ≤ 2 GB): resolução ainda menor
G.celular = CELULAR; G.ios = IOS; G.leve = CELULAR || _qs.get('leve') === '1';
G.memoriaCritica = CELULAR && ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (() => { try { return +sessionStorage.getItem('bb_perdas') > 0; } catch { return false; } })());

// ---------- utilidades ----------
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function angleDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const short = (s, n = 14) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// ---------- qualidade gráfica ----------
// baixo: sem pós-processamento • medio: bloom + anti-serrilhado • ultra: + oclusão de ambiente, sombras 4K
export const QUALITY = ['baixo', 'medio', 'alto', 'ultra'];

// ---------- inicialização ----------
export function initEngine(container) {
  // [celular] o three.js atual só funciona com WebGL 2: sem ele, explica em português em vez de tela preta
  const semGL = 'Seu aparelho ou navegador não tem <b>WebGL 2</b>, que o Battle Boys precisa para rodar.<br><br>Atualize o navegador (Chrome, ou Safari do iOS 15 ou mais novo) e tente de novo.<br>No PC: ative a <i>aceleração de hardware</i> nas configurações do navegador.';
  try { const t = document.createElement('canvas').getContext('webgl2'); if (!t) throw 0; t.getExtension('WEBGL_lose_context')?.loseContext(); } // (libera o contexto de teste: o iOS tem limite de contextos)
  catch {
    // [estabilidade] logo depois de uma perda de contexto (placa de vídeo ocupada / abas demais) o navegador às vezes recusa
    // o WebGL por alguns segundos: antes aparecia "seu aparelho não tem WebGL 2" para sempre. Agora tenta de novo até 3x.
    let tent = 0; try { tent = +sessionStorage.getItem('bb_tentGL') || 0; } catch {}
    if (tent < 3 && (+sessionStorage.getItem('bb_perdas') || 0) > 0) { try { sessionStorage.setItem('bb_tentGL', String(tent + 1)); } catch {} avisoTela('Recarregando gráficos…', true); setTimeout(() => location.reload(), 4000); throw new Error('WebGL 2 ocupado; tentando de novo'); }
    avisoTela(semGL); throw new Error('WebGL 2 indisponível');
  }
  try { sessionStorage.removeItem('bb_tentGL'); } catch {}
  let renderer;
  // [celular] antisserrilhado do próprio aparelho (MSAA): nas placas de celular (Mali/Adreno/Apple) ele é quase de graça,
  // e no celular o pós-processamento (FXAA) fica desligado
  try { renderer = new THREE.WebGLRenderer({ antialias: CELULAR, powerPreference: 'high-performance', stencil: false }); }
  catch (e) { avisoTela(semGL); throw e; }
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = CELULAR ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; // [celular] sombra sem o filtro suave (mais leve)
  // [celular] contexto gráfico perdido (o iOS/Android tira a placa de vídeo de abas que gastam memória demais, ou ao voltar
  // de outro app): antes a tela congelava preta. Agora avisa e recarrega; na volta a qualidade/resolução já vem menor.
  let tRecarga = 0;
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault(); G.contextoPerdido = true;
    try { sessionStorage.setItem('bb_perdas', String((+sessionStorage.getItem('bb_perdas') || 0) + 1)); } catch {}
    avisoTela('Recarregando gráficos…', true);
    clearTimeout(tRecarga); tRecarga = setTimeout(() => location.reload(), 4000); // se o navegador não devolver o contexto
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => { clearTimeout(tRecarga); setTimeout(() => location.reload(), 300); }, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.62;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbfd4e6, 0.0026);
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.15, 3000);

  // céu físico (espalhamento da luz) com nuvens
  const sky = new Sky(); sky.scale.setScalar(4000);
  const su = sky.material.uniforms;
  su.turbidity.value = 1.6; su.rayleigh.value = 1.9; su.mieCoefficient.value = 0.0008; su.mieDirectionalG.value = 0.72; // menos clarão branco olhando para o sol
  if (su.cloudCoverage) { su.cloudCoverage.value = 0.52; su.cloudDensity.value = 0.7; su.cloudScale.value = 0.00022; su.cloudElevation.value = 0.55; } // [battle] mais nuvens e mais cheias
  sky.renderOrder = 1e6; // [desempenho] céu desenhado por último: as nuvens só são calculadas onde não há prédio na frente
  scene.add(sky);
  // [noite] céu noturno azul-marinho (mais claro no horizonte, pelo brilho da cidade) com estrelas, em vez de preto total
  sky.material.uniforms.nightSky = { value: new THREE.Color(0, 0, 0) }; sky.material.uniforms.stars = { value: 0 };
  sky.material.fragmentShader = sky.material.fragmentShader.replace('varying vec3 vWorldPosition;', 'varying vec3 vWorldPosition; uniform vec3 nightSky; uniform float stars;')
    .replace('vec3 sundiscColor = ( 760.0 * sundisc ) * min( vSunE * Fex, 80.0 );', 'vec3 sundiscColor = min( ( 760.0 * sundisc ) * min( vSunE * Fex, 80.0 ), vec3( 24.0 ) );') // [sol] disco do sol: antes até ~60.000x o branco (o brilho estourava a tela inteira)
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `vec3 nd = normalize(vWorldPosition - cameraPosition);
      float hz = clamp(nd.y, 0.0, 1.0);
      vec3 nsk = nightSky * mix(2.2, 0.55, sqrt(hz));
      vec3 cell = floor(nd * 360.0);
      float st = step(0.9982, fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453)) * smoothstep(0.08, 0.35, nd.y) * stars;
      gl_FragColor = vec4( texColor + nsk + vec3(st * 0.9), 1.0 );`);

  const hemi = new THREE.HemisphereLight(0xb8d8ff, 0x4a3d2c, 0.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 3.2);
  sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 460;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  const moon = new THREE.DirectionalLight(0x8fa8ff, 0); scene.add(moon); scene.add(moon.target);
  if (CELULAR) moon.visible = false; // [celular] 1 luz a menos em todo pixel (à noite o próprio sol já vira o luar, ver updateSky)

  // ambiente para reflexos (gerado a partir do céu e atualizado quando o sol anda)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);

  G.fxLights = (CELULAR ? [0] : [0, 1, 2]).map(() => { const l = new THREE.PointLight(0xff8a30, 0, 40, 1.5); scene.add(l); return l; }); G.fxLightI = 0; // [celular] 1 luz de clarão (cada luz pesa em todo pixel)
  Object.assign(G, { renderer, scene, camera, hemi, sun, moon, sky, pmrem, envScene, envSky });
  G._instalarShaderAsync?.(); // [desempenho] leve.js: shaders compilam em paralelo, sem congelar
  applyQuality();
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); G.composer?.setSize(innerWidth, innerHeight); ajustarNitidez(); });
  initInput(renderer.domElement);
}

// monta (ou remonta) o pós-processamento conforme a qualidade
export function applyQuality() {
  const r = G.renderer, P = preset(), S = G.settings;
  G.basePixel = Math.min(devicePixelRatio, P.pixel); G.dynScale = G.dynScale || 1;
  if (G.memoriaCritica) G.basePixel = Math.min(G.basePixel, 0.8); // [celular] já perdeu a placa de vídeo uma vez: desenha menos pixels
  if (Number(S.fpsMax) > 0) instalarLimiteFps();
  r.setPixelRatio(G.basePixel * (S.resolucaoAuto !== false ? G.dynScale : 1));
  const sombraAntes = r.shadowMap.enabled; r.shadowMap.enabled = !!S.sombras; G.sun.castShadow = !!S.sombras;
  r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
  // [desempenho] médio: mapa de sombra 1536 (Iris Xe: 2048 com PCF suave pesava; 1536 cobre os 124 m com ~8 cm por ponto)
  const tamSombra = (S.qualidade || 'medio') === 'medio' ? Math.min(1536, P.shadowSize) : P.shadowSize;
  G.sun.shadow.mapSize.set(tamSombra, tamSombra); G.sun.shadow.map?.dispose(); G.sun.shadow.map = null;
  G.composer?.dispose?.(); G.composer = null;
  G.bloom = null; G.grade = null;
  if (P.post) {
    const w = innerWidth, h = innerHeight;
    const comp = new EffectComposer(r);
    // N8AO: desenha a cena e já aplica a sombra de contato em meia resolução (bem mais leve que o GTAO)
    if (P.n8ao) {
      const n8 = new N8AOPass(G.scene, G.camera, w, h);
      Object.assign(n8.configuration, { aoRadius: 3, distanceFalloff: 0.7, intensity: 3.4, halfRes: P.n8ao !== 'full', color: new THREE.Color(0x0b0d12), screenSpaceRadius: false, gammaCorrection: false });
      n8.setQualityMode(P.n8ao === 'full' ? 'Medium' : 'Performance');
      comp.addPass(n8); G.aoPass = n8;
    } else comp.addPass(new RenderPass(G.scene, G.camera));
    if (P.ao && !P.n8ao) { // oclusão de ambiente de verdade (cantos, vãos, embaixo de carros e marquises)
      const ao = new GTAOPass(G.scene, G.camera, w, h);
      ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.6, thickness: 1.5, scale: 1.25, samples: P.aoSamples || 12, distanceFallOff: 1 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 10 });
      ao.blendIntensity = 1; comp.addPass(ao); G.aoPass = ao;
    } else if (!P.n8ao) G.aoPass = null;
    if (!P.semBloom) { G.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.4, 0.97); comp.addPass(G.bloom); }
    if (P.bloomMeio && G.bloom) { const ss = G.bloom.setSize.bind(G.bloom); G.bloom.setSize = (a, b) => ss(Math.max(1, a >> 1), Math.max(1, b >> 1)); } // [desempenho] brilho em meia resolução (fica igual: ele já é borrado)
    comp.addPass(new OutputPass());
    G.grade = new ShaderPass(GradeShader); comp.addPass(G.grade);
    comp.addPass(P.fxaa ? new FXAAPass() : new SMAAPass()); // [desempenho] FXAA = 1 passada; SMAA = 3
    G.composer = comp;
  }
  // os materiais precisam recompilar quando as sombras ligam/desligam
  if (sombraAntes !== !!S.sombras) G.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); }); // [battle] antes recompilava tudo a cada troca
  // [qualidade] filtro anisotrópico: 16x no ultra (chão e paredes nítidos mesmo vistos de lado), 8x nos outros
  const aniso = P.anisoMax ? r.capabilities.getMaxAnisotropy() : (P.aniso || 8); // [celular] 1-4x (cada amostra a mais gasta banda de memória)
  G.scene.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = m[k]; if (t?.isTexture && t.anisotropy !== aniso && !t.isCanvasTexture) { t.anisotropy = aniso; t.needsUpdate = true; } } });
  applyLook();
  G.world?.onQuality?.(P);
}
// chamada todo quadro: mede o tempo médio e ajusta a resolução (entre 55% e 100%)
let dynAvg = 16, dynT = 0, dynEspera = 6, dynFalhou = 9, dynFalhouAte = 0;
export function dynamicResolution(rawDt) {
  if (G.settings?.resolucaoAuto === false || !G.renderer) return;
  // [desempenho] cada troca de resolução recria a tela e os buffers do pós-processamento (~250 ms de tela parada, medido).
  // Antes trocava a cada 1,5 s (subia e descia sem parar = engasgo constante). Agora: média de 4 s, passos maiores e
  // pelo menos 10 s entre uma troca e outra; para subir precisa estar folgado de verdade.
  dynAvg += (rawDt * 1000 - dynAvg) * 0.03; dynT += rawDt; dynEspera -= rawDt;
  if (dynT < 4 || dynEspera > 0) return; dynT = 0;
  let s = G.dynScale || 1;
  const q = G.settings?.qualidade, min = preset().dynMin ?? (q === 'baixo' || q === 'medio' ? 0.7 : 0.8);
  // [celular] com limite de FPS o intervalo nunca fica abaixo do alvo (33 ms a 30 FPS): mede contra o alvo, não contra 13/24 ms.
  // Para subir de novo precisa estar batendo o alvo; e não volta a uma resolução que já falhou antes de 60 s (sem vai-e-vem)
  const lim = Number(G.settings?.fpsMax) || 0, alvo = lim > 0 ? 1000 / lim : 0;
  const lento = alvo ? dynAvg > alvo * 1.25 : dynAvg > 24, folga = alvo ? dynAvg < alvo * 1.06 && !(s + 0.1 >= dynFalhou - 0.001 && performance.now() < dynFalhouAte) : dynAvg < 13;
  if (lento && s > min) { if (alvo) { dynFalhou = s; dynFalhouAte = performance.now() + 60000; } s = Math.max(min, +(s - 0.1).toFixed(2)); }
  else if (folga && s < 1) s = Math.min(1, +(s + 0.1).toFixed(2));
  if (s !== G.dynScale) {
    G.dynScale = s; dynEspera = 10; const pr = (G.basePixel || 1) * s;
    G.renderer.setPixelRatio(pr); G.composer?.setPixelRatio?.(pr); G.composer?.setSize?.(innerWidth, innerHeight); ajustarNitidez();
  }
}
// [grafico] nitidez acompanha a resolução real do desenho
export function ajustarNitidez() {
  if (!G.grade || !G.renderer) return; const pr = G.renderer.getPixelRatio();
  G.grade.uniforms.texel.value.set(1 / (innerWidth * pr), 1 / (innerHeight * pr));
  G.grade.uniforms.nitidez.value = (G.settings?.nitidez ?? 0.3) + (preset().nitidezExtra || 0) + (1 - (G.dynScale || 1)) * 1.2;
}
// contraste e cores pelo próprio navegador (leve e vale também para a captura da live)
export function applyLook() {
  const S = G.settings; if (!G.renderer) return;
  // [grafico] com pós-processamento, contraste/saturação vão no shader de cor (de graça); sem ele, filtro CSS
  if (G.grade) { G.renderer.domElement.style.filter = ''; G.grade.uniforms.contraste.value = S.contraste ?? 1; G.grade.uniforms.saturacao.value = S.saturacao ?? 1; ajustarNitidez(); }
  // [celular] filtro CSS no canvas = mais uma passada de composição a cada quadro: só se o valor estiver bem fora do normal
  else if (CELULAR && Math.abs((S.contraste ?? 1) - 1) < 0.06 && Math.abs((S.saturacao ?? 1) - 1) < 0.06) G.renderer.domElement.style.filter = '';
  else G.renderer.domElement.style.filter = `contrast(${S.contraste}) saturate(${S.saturacao})`;
  // a neblina esconde o que está longe; o que passar disso nem é desenhado
  if (G.camera) { G.camera.far = Math.min(3600, (preset().far || 2400) * (G.settings?.distancia || 1)); G.camera.updateProjectionMatrix(); } // [celular] preset().far: menos cenário longe
  if (Number(S.fpsMax) > 0) instalarLimiteFps();
  applyVolumes();
}
export function render() {
  if (G.composer) G.composer.render(); else G.renderer.render(G.scene, G.camera);
}

// ---------- dia e noite ----------
const sunDir = new THREE.Vector3(), _camDir = new THREE.Vector3();
const dusk0 = h => clamp(1 - Math.abs(h) * 4, 0, 1);
let envT = 0, lastEnvSun = -9;
const FOG_DAY = new THREE.Color(0x9db8d8), FOG_RAIN = new THREE.Color(0x8a949e), FOG_DUSK = new THREE.Color(0xe0a27a), FOG_NIGHT = new THREE.Color(0x0a0f1c);
const FOG_CITY = new THREE.Color(0x222c44), _moonSky = new THREE.Color(0.5, 0.62, 1.0), _cityGlow = new THREE.Color(0.42, 0.3, 0.2); // [noite] névoa com brilho da cidade
export function updateSky(dt) {
  const S = G.settings || {};
  const FIXED = { manha: 0.07, meiodia: 0.25, tarde: 0.46, noite: 0.75 };
  if (FIXED[S.hora] !== undefined) G.dayTime = FIXED[S.hora];
  else G.dayTime = (G.dayTime + dt / 600 * (S.velocidadeDia || 1)) % 1; // um dia completo a cada 10 minutos
  if (S.clima === 'sol') G.raining = false; else if (S.clima === 'chuva') G.raining = true;
  const a = G.dayTime * Math.PI * 2;
  const h = Math.sin(a);
  sunDir.set(Math.cos(a) * 0.8, h, 0.45).normalize();
  const day = clamp(h * 3 + 0.15, 0, 1);
  G.night = 1 - day; G.sunDir = sunDir;
  const su = G.sky.material.uniforms;
  su.sunPosition.value.copy(sunDir).multiplyScalar(450000);
  su.rayleigh.value = G.raining ? 3.5 : 1.9 + dusk0(h) * 0.8; su.turbidity.value = G.raining ? 14 : 1.6 + dusk0(h) * 2.4; // [battle] céu azul profundo de dia, pôr do sol mais quente
  if (su.cloudCoverage) su.cloudCoverage.value = G.raining ? 0.92 : 0.52;
  if (su.time) su.time.value = G.t;
  const rain = G.raining ? 0.35 : 1;
  G.sun.intensity = day * 4.6 * rain; G.sun.color.setHSL(0.09, 0.7, 0.5 + 0.45 * clamp(h * 2, 0, 1));
  // [noite] claridade da noite: clara (padrão), média ou escura (original)
  const NK = { clara: 1, media: 0.55, original: 0 }[S.noite || 'clara'] ?? 1, nk = G.night * NK;
  G.nightLift = nk;
  // de noite o sol vira LUA: luz azulada que projeta sombras (não custa nada a mais, a sombra já existia)
  if (nk > 0 && G.sun.intensity < nk * 0.75 * rain) { G.sun.intensity = nk * 0.75 * rain; G.sun.color.setRGB(0.62, 0.72, 1.0); }
  G.hemi.intensity = G.interior ? 0.06 : 0.1 + day * 0.5 + nk * 0.3; // [battle] noite com contraste (luar fraco, postes fazem as poças de luz) // dentro de casa a luz do céu quase não entra
  // céu azul de dia, laranja no fim da tarde; o chão rebate luz quente
  G.hemi.color.setRGB(0.62 + dusk0(h) * 0.35, 0.76 + dusk0(h) * 0.05, 1.0 - dusk0(h) * 0.35); G.hemi.groundColor.setRGB(0.36, 0.3, 0.22);
  if (nk > 0) { G.hemi.color.lerp(_moonSky, nk); G.hemi.groundColor.lerp(_cityGlow, nk); } // céu de luar e chão com reflexo laranja da iluminação pública
  G.moon.intensity = G.night * (0.2 + 0.22 * NK);
  G.sky.material.uniforms.nightSky?.value.setRGB(0.012, 0.022, 0.06).multiplyScalar(nk);
  if (G.sky.material.uniforms.stars) G.sky.material.uniforms.stars.value = nk * (G.raining ? 0.1 : 1);
  G.renderer.toneMappingExposure = (0.34 + G.night * (0.12 + 0.14 * NK)) * (S.brilho || 1); // [battle] noite escura de verdade (antes 2,4x o dia = tudo lavado), quem clareia é o luar e os postes
  const dusk = clamp(1 - Math.abs(h) * 5, 0, 1);
  G.scene.fog.color.copy(FOG_NIGHT).lerp(FOG_CITY, NK).lerp(G.raining ? FOG_RAIN : FOG_DAY, day).lerp(FOG_DUSK, dusk * 0.5 * rain);
  G.scene.fog.density = (G.raining ? 0.0032 : G.interior ? 0 : 0.00085 + (G.camera ? Math.min(0.0006, Math.max(0, 40 - G.camera.position.y) * 0.000015) : 0)) / (S.distancia || 1) * (preset().neblina || { baixo: 1.9, medio: 1.45 }[S.qualidade] || 1); // [celular] preset().neblina: névoa casada com a distância de desenho menor // névoa mais leve: as montanhas aparecem • [battle] baixo/médio: um pouco mais densa (esconde onde o cenário longe deixa de ser desenhado)
  // [sol] adaptação do olho: olhando para o sol, a exposição e o brilho (bloom) diminuem um pouco
  let deFrente = 0;
  if (G.camera && day > 0 && !G.interior) { G.camera.getWorldDirection(_camDir); deFrente = Math.pow(Math.max(0, _camDir.dot(sunDir)), 6) * day * (G.raining ? 0.3 : 1); }
  G.solDeFrente = (G.solDeFrente || 0) + (deFrente - (G.solDeFrente || 0)) * Math.min(1, dt * 2.5);
  G.renderer.toneMappingExposure *= 1 - 0.28 * G.solDeFrente;
  if (G.bloom) { G.bloom._base ??= G.bloom.strength; G.bloom.strength = G.bloom._base * (1 - 0.55 * G.solDeFrente) * (0.2 + 0.8 * G.night); } // [battle] de dia o bloom só deixava tudo lavado; à noite faz os faróis/postes/neon brilharem
  if (G.bloom) G.bloom.threshold = G.interior ? 1.5 : 3.2 - 2.3 * G.night;
  if (G.bloom) G.bloom.enabled = !!G.interior || G.night > 0.1; // [desempenho] de dia o brilho era invisível e custava ~0,5 ms // de dia só o que for MUITO forte brilha (senão o céu perto do sol estoura a tela)
  if (G.grade) { G.grade.uniforms.night.value = G.night; if (G.grade.uniforms.lift) G.grade.uniforms.lift.value = nk; G.grade.uniforms.warm.value = G.interior ? 0.4 : 1; }
  // a sombra acompanha o jogador
  const p = G.player?.inCar ? G.player.inCar.pos : G.player?.pos || { x: 0, z: 0 };
  const sy = Math.max(0.25, Math.abs(sunDir.y));
  G.sun.position.set(p.x + sunDir.x * 200, sy * 200, p.z + sunDir.z * 200); G.sun.target.position.set(p.x, 0, p.z);
  G.moon.position.set(p.x - sunDir.x * 200, 150, p.z - sunDir.z * 200); G.moon.target.position.set(p.x, 0, p.z);
  G.sky.position.set(p.x, 0, p.z);
  // reflexos: refaz o mapa de ambiente quando o sol mexe bastante
  envT -= dt;
  // [desempenho] refazer o reflexo do céu custa um "mini quadro" inteiro (6 fotos do céu + borrão): antes a cada ~6 s = engasgo periódico.
  // Agora só quando o céu muda de verdade (fim de tarde, noite): o reflexo continua acompanhando, só que sem travar
  const leveQ = S.qualidade === 'baixo' || S.qualidade === 'medio';
  if (envT <= 0 && Math.abs(G.dayTime - lastEnvSun) > (CELULAR ? 0.04 : leveQ ? 0.02 : 0.008)) {
    envT = CELULAR ? 30 : leveQ ? 12 : 4; lastEnvSun = G.dayTime; // [celular] reflexo do céu refeito bem menos vezes
    const eu = G.envSky.material.uniforms;
    for (const k of Object.keys(su)) { if (!eu[k]) continue; if (su[k].value?.copy) eu[k].value.copy(su[k].value); else eu[k].value = su[k].value; }
    const rt = G.pmrem.fromScene(G.envScene, 0, 0.1, 2000);
    G.envRT?.dispose(); G.envRT = rt; G.scene.environment = rt.texture;
  }
  G.scene.environmentIntensity = G.interior ? 0.015 : 0.06 + day * 0.2 + nk * 0.25; // o céu físico é muito forte; pouca luz de ambiente já dá reflexo real
  G.ceuHook?.(dt, day, h); // [céu] melhorias/ceu.js: céu HDRI de dia, reflexo do HDRI e clarão dos relâmpagos (roda depois de tudo acima)
  G.world?.setNight?.(G.night, sunDir);
}

// ---------- carregamento de modelos e texturas ----------
const gltfLoader = new GLTFLoader(), texLoader = new THREE.TextureLoader();
// o modelo do carro vem compactado (Draco)
const draco = new DRACOLoader(); draco.setDecoderPath('/vendor/three-addons/libs/draco/gltf/'); gltfLoader.setDRACOLoader(draco);
if (CELULAR) draco.setWorkerLimit(2); // [celular] cada "trabalhador" do Draco carrega o decodificador inteiro na memória (padrão: 4)
gltfLoader.setMeshoptDecoder(MeshoptDecoder); // [battle] modelos novos vêm comprimidos com meshopt (bem menores)
export const ASSETS = { tex: {}, gltf: {} };

// ---------- [celular] memória de vídeo: só a cor (map) e o brilho próprio (faróis, letreiros) das texturas dos modelos ----------
// Relevo (normal), rugosidade/metal e oclusão são pulados ANTES de baixar/decodificar: nos .gltf com imagens separadas
// (herói, objetos da rua) nem são baixados; nos .glb nem viram imagem. O que sobra é reduzido para no máximo 512 px.
// (no PC nada muda)
const MAPAS_CEL = new Set(['map', 'emissiveMap', 'alphaMap', 'lightMap']), TEX_MAX_CEL = 512;
gltfLoader.register(parser => {
  if (CELULAR) {
    const orig = parser.assignTexture.bind(parser);
    parser.assignTexture = (params, nome, def, cs) => {
      if (MAPAS_CEL.has(nome)) return orig(params, nome, def, cs);
      // sem o mapa de metal/rugosidade o valor fixo do material vale para a peça toda: evita "cromado escuro" e plástico espelhado
      if (nome === 'metalnessMap') params.metalness = Math.min(params.metalness ?? 1, 0.3);
      if (nome === 'roughnessMap') params.roughness = Math.max(params.roughness ?? 1, 0.55);
      return Promise.resolve(null);
    };
  }
  return { name: 'battle_celular' };
});
const reduzidasCel = new WeakSet();
function reduzirTextura(t, max = TEX_MAX_CEL) {
  if (!t?.isTexture || reduzidasCel.has(t) || t.isCanvasTexture || t.isDataTexture || t.isCompressedTexture || t.isRenderTargetTexture) return;
  reduzidasCel.add(t);
  const img = t.image, w = img?.naturalWidth || img?.width || 0, h = img?.naturalHeight || img?.height || 0;
  if (!w || !h || Math.max(w, h) <= max) return;
  const k = max / Math.max(w, h), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  try { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); } catch { return; }
  try { img.close?.(); } catch {} // ImageBitmap grande: solta já (não espera o coletor de lixo)
  t.image = c; t.needsUpdate = true;
}
function aliviarGLTF(g) {
  g.scene?.traverse(o => { const ms = o.material; if (ms) for (const m of Array.isArray(ms) ? ms : [ms]) for (const k of MAPAS_CEL) reduzirTextura(m[k]); });
  // o "parser" guarda o arquivo .glb inteiro (e cada pedaço dele) na memória para sempre; ninguém no jogo usa depois de pronto
  try { g.parser?.cache?.removeAll?.(); } catch {} g.parser = null;
}
// [celular] modelo opcional pesado que tem substituto feito em código (o T-rex vira o dinossauro antigo)
const PULAR_CEL = /(^|\/)novos\/trex\.glb$/i;

// ---------- [celular] barra de carregamento (fina, embaixo, com % e MB baixados) ----------
const CARGA = { total: 0, feitos: 0, bytes: 0, porUrl: new Map(), el: null, t: 0 };
function cargaMostrar() {
  if (!CELULAR) return;
  if (G.started || CARGA.feitos >= CARGA.total) {
    clearTimeout(CARGA.t); CARGA.t = setTimeout(() => { if ((G.started || CARGA.feitos >= CARGA.total) && CARGA.el) { CARGA.el.remove(); CARGA.el = null; } }, G.started ? 0 : 1500);
    if (G.started) return;
  }
  if (!CARGA.el) {
    const el = CARGA.el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:min(88vw,440px);height:24px;border-radius:12px;background:rgba(0,0,0,.65);overflow:hidden;z-index:9999;pointer-events:none;font:700 13px/24px system-ui,Arial,sans-serif;color:#fff;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.5)';
    el.innerHTML = '<div style="position:absolute;left:0;top:0;bottom:0;width:0;background:linear-gradient(90deg,#fe2c55,#25f4ee);opacity:.8;transition:width .3s"></div><span style="position:relative"></span>';
    document.body.appendChild(el);
  }
  const p = CARGA.total ? CARGA.feitos / CARGA.total : 0;
  CARGA.el.firstChild.style.width = (p * 100).toFixed(1) + '%';
  CARGA.el.lastChild.textContent = `Carregando ${Math.round(p * 100)}% • ${(CARGA.bytes / 1048576).toFixed(1)} MB`;
}
const cargaInicio = () => { CARGA.total++; cargaMostrar(); };
const cargaFim = () => { CARGA.feitos++; cargaMostrar(); };
function cargaBytes(url, e) { if (!CELULAR || !e?.loaded) return; CARGA.bytes += e.loaded - (CARGA.porUrl.get(url) || 0); CARGA.porUrl.set(url, e.loaded); cargaMostrar(); }

export function loadTexture(name, url, { repeat = 1, srgb = false } = {}) {
  // [celular] o chão/paredes ficam só com a cor: relevo e rugosidade (18 imagens de 1024 px) não são baixados (o pbr() do world.js já aceita faltar)
  if (CELULAR && /_(normal|rug)$/.test(name) && name !== 'agua_normal') return Promise.resolve(null);
  cargaInicio();
  return new Promise(res => texLoader.load(url, t => {
    if (CELULAR) reduzirTextura(t);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = CELULAR ? 2 : 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    ASSETS.tex[name] = t; cargaFim(); res(t);
  }, undefined, () => { cargaFim(); res(null); }));
}
// [desempenho] baixo/médio/alto: versão do modelo com texturas de 512 px (assets/leve/...). Medido no Iris Xe: as texturas de 1024
// somavam ~1,4 GB e estouravam a memória de vídeo; reduzir durante o jogo travava (~2 s). Assim o arquivo já vem pronto e menor.
const LEVE = new Set(['modelos/Soldier', 'monstros/alien', 'monstros/esqueleto', 'monstros/fantasma', 'monstros/garota', 'monstros/machado', 'monstros/mortovivo', 'monstros/robo', 'monstros/zumbi',
  'novos/alce', 'novos/burro', 'novos/cavalo', 'novos/corca', 'novos/dragao_mont', 'novos/ec135', 'novos/jetski', 'novos/lancha', 'novos/lmg', 'novos/m14', 'novos/mp5', 'novos/nemesis', 'novos/onibus', 'novos/oscar',
  'novos/revolver', 'novos/trex', 'novos/ump45', 'novos/urso', 'predios-sf/brownstone', 'predios-sf/downtown', 'predios-sf/industrial', 'predios-sf/midcity']);
function qualidadeAtual() { if (G.settings?.qualidade) return G.settings.qualidade; try { return JSON.parse(localStorage.getItem(chaveSettings()) || '{}').qualidade || 'medio'; } catch { return 'medio'; } }
function urlLeve(url) {
  const q = qualidadeAtual(); if (q === 'ultra' && !CELULAR) return url; // [desempenho] texturas de 1024 só no ultra (placa forte); alto já estourava a memória do Iris Xe • [celular] sempre a versão leve
  const m = /^(.*?assets\/)(.+)\.glb$/i.exec(url); if (!m || !LEVE.has(m[2])) return url;
  return m[1] + 'leve/' + m[2] + '.glb';
}
export function loadGLTF(name, url) {
  url = urlLeve(url);
  if (CELULAR && PULAR_CEL.test(url)) return Promise.resolve(null);
  cargaInicio();
  return new Promise(res => gltfLoader.load(url, g => {
    if (CELULAR) try { aliviarGLTF(g); } catch (e) { console.warn('[celular] aliviar', url, e); }
    ASSETS.gltf[name] = g; cargaFim(); res(g);
  }, e => cargaBytes(url, e), e => { console.warn('falhou', url, e); cargaFim(); res(null); }));
}
export { SkeletonUtils, mergeGeometries, Water };

// ---------- controles ----------
function initInput(canvas) {
  addEventListener('keydown', e => { if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) { G.keys[e.code] = true; return; } G.keys[e.code] = true; G.onKey?.(e.code); });
  addEventListener('keyup', e => { G.keys[e.code] = false; G.onKeyUp?.(e.code); });
  canvas.addEventListener('click', () => { if (!G.locked && !G.paused) canvas.requestPointerLock?.(); });
  // o gatilho nunca pode ficar "preso": solta tudo quando o mouse destrava, a janela perde o foco ou a aba some
  const release = () => { G.mouse.down = false; G.mouse.right = false; for (const k in G.keys) G.keys[k] = false; };
  document.addEventListener('pointerlockchange', () => { G.locked = document.pointerLockElement === canvas; if (!G.locked) release(); });
  addEventListener('blur', release); document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  addEventListener('mousemove', e => { if (G.locked) { G.mouse.dx += e.movementX; G.mouse.dy += e.movementY; G.mouse.swayX = (G.mouse.swayX || 0) + e.movementX; G.mouse.swayY = (G.mouse.swayY || 0) + e.movementY; } });
  // só conta clique dentro do jogo com o mouse travado (clique em menu, painel ou para travar o mouse não atira)
  addEventListener('mousedown', e => { if (!G.locked || e.target !== canvas) return; if (e.button === 0) G.mouse.down = true; if (e.button === 2) G.mouse.right = true; });
  addEventListener('mouseup', e => { if (e.button === 0) G.mouse.down = false; if (e.button === 2) G.mouse.right = false; });
  addEventListener('wheel', e => { G.mouse.wheel += Math.sign(e.deltaY); });
  addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- sons (gerados na hora, sem arquivos) ----------
let actx, master, fxBus, ambBus, engBus;
function ac() {
  if (!actx) {
    actx = new AudioContext(); master = actx.createGain(); master.gain.value = 0.5; master.connect(actx.destination);
    fxBus = actx.createGain(); ambBus = actx.createGain(); engBus = actx.createGain();
    fxBus.connect(master); ambBus.connect(master); engBus.connect(master); applyVolumes();
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
// aba escondida ou minimizada: o som para (evita barulho de tiro/explosão de uma aba esquecida)
document.addEventListener('visibilitychange', () => { if (!actx) return; if (document.hidden) actx.suspend(); else actx.resume(); });
// [celular] destrava o som no primeiro toque: o iOS só deixa o áudio tocar se resume() for chamado DENTRO de um toque/clique.
// Fica escutando (é barato): depois de uma ligação ou de voltar de outro app o iOS deixa o contexto "interrupted" de novo.
let somDestravado = false;
function destravarSom() {
  if (document.hidden) return;
  let c; try { c = ac(); } catch { return; }
  if (c.state !== 'running') c.resume?.().catch?.(() => {});
  if (!somDestravado) { somDestravado = true; try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch {} } // som vazio: iOS antigo só libera tocando algo
}
for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(ev, destravarSom, { capture: true, passive: true });
export function setVolume(v) { ac(); G.muted = v === 0; applyVolumes(); }
export function applyVolumes() {
  if (!actx) return; const S = G.settings || {};
  master.gain.value = G.muted ? 0 : (S.volumeGeral ?? 0.8) * 0.65;
  fxBus.gain.value = S.volumeEfeitos ?? 1; ambBus.gain.value = S.volumeAmbiente ?? 0.7; engBus.gain.value = S.volumeMotor ?? 0.8;
}
function noiseBuffer(sec) {
  const c = ac(), b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
// ---------- gravador de sons (diagnóstico): anota cada som e quem chamou, e manda ao servidor ----------
const SLOG = [];
function slog(kind, name, vol, pos) {
  if (!G.debugSom) return; // [melhorias] diagnóstico de som desligado (mandava dados ao servidor a cada 2 s); G.debugSom = true para ligar
  if (vol !== undefined && vol < 0.01) return;
  const st = (new Error().stack || '').split('\n').slice(3, 7).map(l => l.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\/jogo\//, '').replace(/\?.*?:/, ':')).filter(l => !/slog|noise \(|tone \(|playSample \(/.test(l)).slice(0, 3).join(' < ');
  const d = pos && G.camera ? Math.round(Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z)) : null;
  SLOG.push({ t: +(G.t || 0).toFixed(1), kind, name, vol: vol === undefined ? null : +vol.toFixed(2), dist: d, de: st, pausado: !!G.paused, iniciado: !!G.started, aba: document.hidden ? 'escondida' : 'visivel' });
}
setInterval(() => { if (!SLOG.length) return; const b = SLOG.splice(0, SLOG.length); fetch('/api/somlog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {}); }, 2000);
let NOISE;
function noise(dur, freq, q, vol, type = 'lowpass') {
  slog('ruido', `${type} ${freq}Hz ${dur}s`, vol);
  const c = ac(); NOISE ||= noiseBuffer(2);
  const s = c.createBufferSource(); s.buffer = NOISE;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  s.connect(f); f.connect(g); g.connect(fxBus); s.start(); s.stop(c.currentTime + dur);
}
function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0) {
  slog('tom', `${type} ${freq}Hz ${dur}s`, vol);
  const c = ac(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g); g.connect(fxBus); o.start(); o.stop(c.currentTime + dur);
}

// ---------- sons gravados (tiros reais, explosões, motor, passos, ambiente) ----------
const BUF = {};
export const SOUND_LIST = ['pistola', 'pistola_longe', 'escopeta', 'escopeta_longe', 'fuzil', 'fuzil_longe', 'smg', 'rifle', 'explosao', 'explosao2', 'explosao_longe', 'trafego', 'passaros', 'chuva', 'motor', 'partida', 'passo1', 'passo2', 'passo3', 'passo4', 'recarga_pistola', 'recarga_escopeta', 'recarga_fuzil', 'machado_golpe', 'machado_acerto', 'machado_carne'];
export async function loadSounds(progress) {
  let done = 0;
  await Promise.all(SOUND_LIST.map(async n => {
    cargaInicio();
    try { const r = await fetch(`/jogo/assets/sons/${n}.mp3`), ab = await r.arrayBuffer(); if (CELULAR) CARGA.bytes += ab.byteLength; BUF[n] = await ac().decodeAudioData(ab); } catch (e) { console.warn('som', n, e); }
    cargaFim(); progress?.(++done / SOUND_LIST.length);
  }));
}
// [sons] sons extras carregados depois (melhorias/sons.js): nome no BUF = "pasta/arquivo" (ex.: 'unity/pistola_a')
export async function loadSoundFiles(names, dir) {
  await Promise.all(names.map(async n => {
    const k = dir + '/' + n; if (BUF[k]) return;
    try { const r = await fetch(`/jogo/assets/sons/${dir}/${n}.mp3`); if (r.ok) BUF[k] = await ac().decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('som', k, e); }
  }));
}
export const hasSound = n => !!BUF[n];
// eco de cidade (reverberação) para tiros e explosões soarem como numa rua cheia de prédios
let reverb;
function getReverb() {
  if (reverb) return reverb;
  const c = ac(); reverb = c.createConvolver();
  const len = Math.floor(c.sampleRate * 1.8), ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.4) * (i % 2200 < 40 && t < 0.3 ? 2.5 : 1); } }
  reverb.buffer = ir; const g = c.createGain(); g.gain.value = 0.4; reverb.connect(g); g.connect(fxBus);
  return reverb;
}
const _dir = new THREE.Vector3();
// toca um som; com "pos" ele fica mais baixo de longe e vem do lado certo (esquerda/direita)
export function playSample(name, { pos, vol = 1, rate = 1, wet = 0.25, maxD = 200 } = {}) {
  const b = BUF[name]; if (!b) return false;
  slog('arquivo', name, vol, pos);
  const c = ac(); let g = vol, pan = 0;
  if (pos && G.camera) {
    const cam = G.camera.position, dx = pos.x - cam.x, dz = pos.z - cam.z, d = Math.hypot(dx, dz);
    g *= Math.pow(clamp(1 - d / maxD, 0, 1), 1.6); if (g < 0.008) return true;
    G.camera.getWorldDirection(_dir); pan = clamp((dx * -_dir.z + dz * _dir.x) / (d + 2), -1, 1) * 0.85;
  }
  const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
  const gain = c.createGain(); gain.gain.value = g; const p = c.createStereoPanner(); p.pan.value = pan;
  src.connect(gain); gain.connect(p); p.connect(fxBus);
  if (wet > 0) { const s = c.createGain(); s.gain.value = wet; gain.connect(s); s.connect(getReverb()); }
  src.start(); return true;
}
// sons contínuos (trânsito, pássaros, chuva, motor)
const loops = {};
export function setLoop(name, vol, rate = 1, bus) {
  const b = BUF[name]; if (!b || !actx) return;
  const c = actx; let L = loops[name];
  if (!L) {
    if (vol <= 0.001) return;
    const src = c.createBufferSource(); src.buffer = b; src.loop = true;
    const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(bus === 'fx' ? fxBus : name === 'motor' ? engBus : ambBus); src.start(0, Math.random() * b.duration); /* [sons] bus 'fx' = efeitos (minigun) */
    L = loops[name] = { src, g };
  }
  L.g.gain.setTargetAtTime(vol, c.currentTime, 0.4); L.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.08);
}
// ambiente da cidade conforme hora e clima
export function updateAmbience() {
  if (!actx) return;
  const on = G.paused ? 0 : 1, day = 1 - (G.night || 0);
  setLoop('trafego', on * (0.18 + 0.14 * day));
  setLoop('passaros', on * day * (G.raining ? 0 : 0.16));
  setLoop('chuva', on * (G.raining ? 0.45 : 0));
}
// [céu] trovão sintetizado (sem arquivo): estalo seco quando o raio cai perto + ronco grave que rola e some.
// perto: 0 (longe, só ronco) a 1 (raio em cima). Chamado pelo melhorias/ceu.js com o atraso do som (distância / 343 m/s).
export function trovaoSom(perto = 0.5) {
  if (!actx || G.muted || G.paused) return;
  const c = ac(), t0 = c.currentTime; NOISE ||= noiseBuffer(2);
  const dur = 2.5 + (1 - perto) * 3 + Math.random() * 1.5, vol = 0.35 + 0.65 * perto;
  if (perto > 0.55) { // estalo
    const s = c.createBufferSource(); s.buffer = NOISE; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900;
    const g = c.createGain(); g.gain.setValueAtTime(0.9 * vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
    s.connect(f); f.connect(g); g.connect(fxBus); s.start(t0, Math.random()); s.stop(t0 + 0.4);
  }
  // ronco: ruído grave com "rolagens" (o volume sobe e desce algumas vezes)
  const s = c.createBufferSource(); s.buffer = NOISE; s.loop = true; s.playbackRate.value = 0.5;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260 + perto * 500, t0); f.frequency.exponentialRampToValueAtTime(70, t0 + dur); f.Q.value = 0.7;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.08 + (1 - perto) * 0.5);
  let t = t0 + 0.4; while (t < t0 + dur - 0.6) { const k = 0.35 + Math.random() * 0.65; g.gain.linearRampToValueAtTime(vol * k, t); t += 0.25 + Math.random() * 0.6; }
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(fxBus); g.connect(getReverb()); s.start(t0, Math.random()); s.stop(t0 + dur + 0.1);
}

function distGain(pos, maxD) {
  if (!pos || !G.camera) return 1;
  const d = Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z);
  return Math.pow(clamp(1 - d / maxD, 0, 1), 1.6);
}
export const sfx = {
  shot(kind, pos) {
    if (G.somExtra?.shot?.(kind, pos)) return; // [sons] gravações reais do jogo da Unity (melhorias/sons.js)
    if (kind === 'machado') { playSample('machado_golpe', { pos, vol: 0.8, rate: rand(0.92, 1.08), wet: 0 }); return; }
    const map = { pistola: 'pistola', escopeta: 'escopeta', metralhadora: 'fuzil', minigun: 'smg', smg: 'smg', sniper: 'rifle' };
    const n = map[kind];
    if (n) {
      const far = pos && G.camera && Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z) > 45 && BUF[n + '_longe'];
      if (playSample(far ? n + '_longe' : n, { pos, vol: (kind === 'minigun' ? 0.6 : 1) * (far ? 0.55 : 1), rate: (kind === 'minigun' ? 1.12 : 1) * rand(0.95, 1.05), wet: kind === 'minigun' ? 0.12 : 0.3 })) return;
    }
    try {
      if (kind === 'escopeta') { noise(0.35, 1400, 0.8, 0.9); tone(90, 0.2, 'square', 0.25, 0.4); }
      else if (kind === 'minigun' || kind === 'metralhadora') noise(0.09, 2600, 1, 0.45);
      else if (kind === 'lanca') { noise(0.6, 600, 0.6, 0.5); tone(220, 0.5, 'sawtooth', 0.1, 0.3); }
      else if (kind === 'soco') noise(0.08, 500, 1, 0.4);
      else { noise(0.16, 2000, 0.9, 0.6); tone(160, 0.08, 'square', 0.15, 0.5); }
    } catch {}
  },
  boom(vol = 1, pos) { const far = pos && G.camera && Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z) > 110; if (playSample(far ? 'explosao_longe' : pick(['explosao', 'explosao2']), { pos, vol: far ? 0.8 : 1.3, wet: 0.4, maxD: 250, rate: rand(0.9, 1.05) })) return; const g = distGain(pos, 250); if (g < 0.03) return; try { noise(1.4, 380, 0.5, 1.2 * vol * g); tone(60, 1, 'sine', 0.6 * vol * g, 0.4); } catch {} },
  hit() { try { tone(520, 0.06, 'square', 0.08, 0.6); } catch {} },
  hurt() { try { tone(200, 0.18, 'sawtooth', 0.15, 0.6); } catch {} },
  pickup() { if (G.somExtra?.pickup?.()) return; try { tone(880, 0.08, 'triangle', 0.15); setTimeout(() => tone(1320, 0.14, 'triangle', 0.15), 70); } catch {} },
  whoosh() { try { noise(0.9, 900, 0.4, 0.5, 'bandpass'); } catch {} },
  skid() { try { noise(0.3, 2400, 6, 0.12, 'bandpass'); tone(rand(900, 1100), 0.25, 'sawtooth', 0.025, 0.2); } catch {} },
  cash() { if (G.somExtra?.cash?.()) return; try { tone(1320, 0.07, 'square', 0.06); setTimeout(() => tone(1760, 0.12, 'square', 0.06), 70); } catch {} },
  crash(pos) { const g = distGain(pos, 90); if (g < 0.03) return; try { noise(0.5, 900, 0.6, 0.8 * g); tone(110, 0.3, 'square', 0.2 * g, 0.5); } catch {} },
  roar(pos) { const g = distGain(pos, 80); if (g < 0.03) return; try { tone(110, 0.9, 'sawtooth', 0.3 * g, 0.55); noise(0.8, 300, 0.5, 0.4 * g); } catch {} },
  siren(pos) { if (G.somExtra?.siren?.(pos)) return; const g = distGain(pos, 120); if (g < 0.03) return; try { tone(700, 0.35, 'square', 0.06 * g, 1.4); setTimeout(() => tone(980, 0.35, 'square', 0.06 * g, 0.7), 350); } catch {} },
  alarm() { try { [0, 200, 400].forEach(d => setTimeout(() => tone(1000, 0.15, 'square', 0.1), d)); } catch {} },
  reload(id) {
    if (G.somExtra?.reload?.(id)) return;
    const n = id === 'escopeta' ? 'recarga_escopeta' : (id === 'pistola' || id === 'smg') ? 'recarga_pistola' : 'recarga_fuzil';
    if (playSample(n, { vol: 0.8, wet: 0 })) return;
    try { tone(900, 0.05, 'square', 0.05); setTimeout(() => { noise(0.08, 2500, 1, 0.25); tone(500, 0.06, 'square', 0.06); }, 380); } catch {}
  },
  axeHit(flesh, pos) { playSample(flesh ? 'machado_carne' : 'machado_acerto', { pos, vol: flesh ? 1 : 0.8, rate: rand(0.92, 1.08), wet: 0.1 }); },
  step() { if (G.somExtra?.step?.()) return; playSample(pick(['passo1', 'passo2', 'passo3', 'passo4']), { vol: 0.28, rate: rand(0.9, 1.1), wet: 0 }); },
  start() { playSample('partida', { vol: 0.6, wet: 0.05 }); },
  click() { try { tone(1200, 0.03, 'square', 0.05); } catch {} },
};

// motor do carro: um oscilador contínuo que muda de tom com a velocidade
let eng;
export function engineSound(on, speed = 0) {
  if (BUF.motor) { const ic = G.player?.inCar, rate = ic?._rpm != null ? 0.55 + ic._rpm * 0.85 + (ic._marchaN || 1) * 0.04 : 0.55 + Math.abs(speed) / 38; setLoop('motor', on ? 0.22 + Math.min(0.25, Math.abs(speed) / 160) : 0, rate); return; }
  try {
    const c = ac();
    if (!eng) {
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(engBus); o.start(); eng = { o, g };
    }
    eng.g.gain.setTargetAtTime(on ? 0.05 : 0, c.currentTime, 0.1);
    eng.o.frequency.setTargetAtTime(45 + Math.abs(speed) * 4.2, c.currentTime, 0.08);
  } catch {}
}

// ---------- rótulo com texto (nome de quem mandou presente) ----------
const LABELS = new Map(); // [melhorias] mesmo texto = mesma textura (antes cada balão de fala criava uma nova)
export function makeLabel(text, color = '#ffffff', bg = 'rgba(0,0,0,.6)', scale = 1) {
  const key = text + '|' + color + '|' + bg, hit = LABELS.get(key);
  if (hit) { const s = new THREE.Sprite(hit.mat); s.scale.set(hit.w / 72 * 0.9 * scale, 0.9 * scale, 1); s.renderOrder = 10; return s; }
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  ctx.font = 'bold 44px Segoe UI, Arial'; const w = Math.ceil(ctx.measureText(text).width) + 40;
  c.width = w; c.height = 72;
  ctx.font = 'bold 44px Segoe UI, Arial'; ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(0, 0, w, 72, 30); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  if (LABELS.size > 400) { for (const v of LABELS.values()) { v.mat.map?.dispose(); v.mat.dispose(); } LABELS.clear(); } // [battle] antes só esquecia (vazava 1 textura por mensagem do chat)
  LABELS.set(key, { mat, w });
  const s = new THREE.Sprite(mat);
  s.scale.set(w / 72 * 0.9 * scale, 0.9 * scale, 1); s.renderOrder = 10;
  return s;
}

// ---------- partículas e efeitos ----------
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
export function spawnParticle({ pos, vel = new THREE.Vector3(), color = 0xffaa00, size = 0.4, life = 0.6, grow = 0, gravity = 0, fade = true, emissive = true, geo = 'sphere', drag = 0 }) {
  if (G.fxParticle?.({ pos, vel, color, size, life, grow, gravity, fade, emissive, geo, drag })) return; // [melhorias] pool sem criar material novo (fim dos engasgos)
  if (G.effects.length > 450) return;
  const mat = emissive ? new THREE.MeshBasicMaterial({ color, transparent: true }) : new THREE.MeshLambertMaterial({ color, transparent: true });
  const m = new THREE.Mesh(geo === 'box' ? boxGeo : sphereGeo, mat);
  m.position.copy(pos); m.scale.setScalar(size);
  G.scene.add(m);
  G.effects.push({ m, vel, life, max: life, grow, gravity, fade, size, drag });
}
export function updateEffects(dt) {
  for (let i = G.effects.length - 1; i >= 0; i--) {
    const e = G.effects[i]; e.life -= dt;
    if (e.life <= 0) { G.scene.remove(e.m); e.m.material.dispose(); G.effects.splice(i, 1); continue; }
    e.vel.y -= e.gravity * dt; if (e.drag) e.vel.multiplyScalar(1 - e.drag * dt);
    e.m.position.addScaledVector(e.vel, dt);
    if (e.m.position.y < 0.05 && e.gravity) { e.m.position.y = 0.05; e.vel.y *= -0.3; e.vel.x *= 0.7; e.vel.z *= 0.7; }
    const k = e.life / e.max;
    if (e.grow) e.m.scale.setScalar(e.size * (1 + (1 - k) * e.grow));
    if (e.fade) e.m.material.opacity = k;
  }
}
export function explosionFx(pos, big = 1) {
  if (!G.fxExplosion?.(pos, big)) { // [melhorias] melhorias/fx.js desenha a explosão nova
    for (let i = 0; i < 18 * big; i++) spawnParticle({ pos: pos.clone().add(new THREE.Vector3(rand(-1, 1), rand(0, 1.5), rand(-1, 1))), vel: new THREE.Vector3(rand(-8, 8), rand(3, 14), rand(-8, 8)).multiplyScalar(big), color: pick([0xffd24a, 0xff7a1a, 0xff3b1a]), size: rand(0.6, 1.4) * big, life: rand(0.4, 0.9), grow: 2, drag: 2 });
    for (let i = 0; i < 10 * big; i++) spawnParticle({ pos: pos.clone().add(new THREE.Vector3(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5))), vel: new THREE.Vector3(rand(-2, 2), rand(2, 6), rand(-2, 2)), color: pick([0x333333, 0x555555, 0x222222]), size: rand(1, 2) * big, life: rand(1.5, 2.6), grow: 2.5, emissive: false, drag: 1 });
    for (let i = 0; i < 10 * big; i++) spawnParticle({ pos: pos.clone(), vel: new THREE.Vector3(rand(-14, 14), rand(6, 18), rand(-14, 14)), color: 0x2a2a2a, size: rand(0.15, 0.35), life: rand(1, 2), gravity: 30, emissive: false, geo: 'box', fade: false });
  }
  // luzes fixas reaproveitadas (criar luz nova a cada explosão faz o jogo engasgar)
  const light = G.fxLights[G.fxLightI++ % G.fxLights.length];
  light.position.copy(pos).y += 2; light.intensity = 80 * big; light.distance = 45 * big;
  clearTimeout(light._t); light._t = setTimeout(() => light.intensity = 0, 240);
}
// clarão na boca do cano (luz rápida + brilho)
export function muzzleFlashFx(pos, kind) {
  const light = G.fxLights[G.fxLightI++ % G.fxLights.length];
  light.position.copy(pos); light.intensity = kind === 'escopeta' ? 30 : 14; light.distance = 12; light.color.setHex(0xffc060);
  clearTimeout(light._t); light._t = setTimeout(() => { light.intensity = 0; light.color.setHex(0xff8a30); }, 45);
  spawnParticle({ pos: pos.clone(), color: 0xfff0b0, size: kind === 'escopeta' ? 0.22 : 0.13, life: 0.05 });
  spawnParticle({ pos: pos.clone(), color: 0xff9a30, size: kind === 'escopeta' ? 0.32 : 0.2, life: 0.04 });
}
G.muzzleFlash = muzzleFlashFx;
G.spawnSpark = p => spawnParticle({ pos: p, vel: new THREE.Vector3(rand(-4, 4), rand(1, 5), rand(-4, 4)), color: 0xffd080, size: 0.05, life: 0.4, gravity: 18 });
G.spawnWater = (x, z) => spawnParticle({ pos: new THREE.Vector3(x + rand(-0.1, 0.1), 0.5, z + rand(-0.1, 0.1)), vel: new THREE.Vector3(rand(-1.2, 1.2), rand(9, 13), rand(-1.2, 1.2)), color: 0xcfe8ff, size: rand(0.08, 0.16), life: 1.6, gravity: 9.8, emissive: false });
// objetos de rua quebrando/caindo: o som depende da distância (antes tocava no máximo de qualquer lugar do mapa)
G.sfxCrash = (type, pos) => { const g = distGain(pos, 80); if (g < 0.03) return; try { noise(0.4, type === 'tree' ? 500 : 1600, 0.7, 0.6 * g); tone(type === 'tree' ? 90 : 320, 0.35, 'square', 0.12 * g, 0.4); } catch {} };
G.sfxThud = pos => { const g = distGain(pos, 80); if (g < 0.03) return 0; try { noise(0.5, 250, 0.6, 0.6 * g); tone(60, 0.4, 'sine', 0.3 * g, 0.5); } catch {} return g; };
// vitrine estilhaçando
G.shatter = (p, dir) => {
  try { noise(0.6, 5200, 0.5, 0.5, 'highpass'); setTimeout(() => noise(0.4, 3000, 0.8, 0.25, 'bandpass'), 90); } catch {}
  for (let i = 0; i < 26; i++) spawnParticle({ pos: p.clone().add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6))), vel: dir.clone().multiplyScalar(-rand(1, 4)).add(new THREE.Vector3(rand(-2, 2), rand(0, 3), rand(-2, 2))), color: 0xc8e6ff, size: rand(0.04, 0.1), life: 1.4, gravity: 16, emissive: false, geo: 'box', fade: false });
};
export function sparks(pos, color = 0xffdd66, n = 6) {
  for (let i = 0; i < n; i++) spawnParticle({ pos: pos.clone(), vel: new THREE.Vector3(rand(-5, 5), rand(1, 6), rand(-5, 5)), color, size: 0.08, life: 0.3, gravity: 20 });
}
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.9 });
export function tracer(a, b) {
  if (G.fxTracer?.(a, b)) return; // [melhorias] rastros reaproveitados
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, tracerMat); G.scene.add(l);
  setTimeout(() => { G.scene.remove(l); g.dispose(); }, 60);
}

// ---------- [celular] limite de FPS (30/60) e pausa com a aba escondida ----------
// Todos os laços do jogo (main.js, fx.js, dano.js, rádio...) usam requestAnimationFrame: aqui eles passam a rodar juntos,
// no máximo fpsMax vezes por segundo (configuração "Limite de FPS"; 30 no celular = metade do calor e da bateria).
// Com a aba escondida nada roda (o navegador já pausa; aqui também não roda se a aba voltar a ficar escondida no meio).
// No PC só é instalado se o jogador escolher um limite.
let limiteInstalado = false;
function instalarLimiteFps() {
  if (limiteInstalado || /[?&]teste=raf/.test(location.search)) return; // (?teste=raf: o index.html controla os quadros na mão)
  limiteInstalado = true;
  const raf0 = window.requestAnimationFrame.bind(window);
  let fila = new Map(), prox = 1, pedido = 0, ultimo = 0;
  function rodar(agora) {
    pedido = 0;
    const lim = Number(G.settings?.fpsMax) || 0;
    if (document.hidden || (lim > 0 && agora - ultimo < 1000 / lim - 3)) { pedido = raf0(rodar); return; } // (3 ms de folga para o tremor do vsync)
    ultimo = agora; const cbs = fila; fila = new Map();
    for (const cb of cbs.values()) { try { cb(agora); } catch (e) { console.error(e); } }
  }
  window.requestAnimationFrame = cb => { const id = prox++; fila.set(id, cb); if (!pedido) pedido = raf0(rodar); return id; };
  window.cancelAnimationFrame = id => { fila.delete(id); };
}
if (CELULAR) instalarLimiteFps();

// ---------- [celular] aviso em tela cheia (sem WebGL 2, contexto gráfico perdido) ----------
function avisoTela(html, girando = false) {
  let el = document.getElementById('bbAviso');
  if (!el) {
    el = document.createElement('div'); el.id = 'bbAviso';
    el.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:28px;background:rgba(0,0,0,.88);color:#fff;font:600 18px/1.45 system-ui,Arial,sans-serif;text-align:center';
    (document.body || document.documentElement).appendChild(el);
  }
  el.innerHTML = `<div style="max-width:520px">${girando ? '<div style="font-size:34px;margin-bottom:10px">⏳</div>' : '<div style="font-size:34px;margin-bottom:10px">⚠️</div>'}${html}</div>`;
}
export { THREE };
