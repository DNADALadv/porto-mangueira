// =====================================================================================
// EFEITOS EFFEKSEER (explosões, fogo, faíscas, magias) — github.com/effekseer/EffekseerForWebGL (MIT)
//
// • Roda no MESMO contexto WebGL do three.js. Com pós-processamento, entra como um passe do
//   EffectComposer logo antes do ajuste de cor (G.grade): as cores ficam certas (já em sRGB),
//   ganham antisserrilhado e respeitam a profundidade da cena (somem atrás de prédios) — a
//   profundidade é copiada do alvo onde a cena foi desenhada (RenderPass ou N8AO).
//   Sem pós-processamento, desenha direto na tela depois do renderer.render(cena, câmera).
// • Tudo é PREGUIÇOSO: o runtime (195 KB + wasm 1,2 MB) só baixa no 1º efeito ou com o jogo
//   ocioso; cada efeito (.efkefc, 5-60 KB + texturas) só baixa na 1ª vez que é tocado.
// • Modo leve (celular): desligado por padrão (localStorage pm_efk = '1' liga); limites menores.
// • Efeitos: amostras oficiais do Effekseer (CC-0) — Pierre, NextSoft, AndrewFM, tktk, MAGICALxSPIRAL.
//
// API:  G.efk.tocar(nome, pos, escala = 1, { seguir, rotY, cor, velocidade }) → handle | null
//       G.efk.parar(handle) • G.efk.pararTudo() • G.efk.lista() • G.efk.ligado (true/false)
//       G.efk.auto = false desliga os ganchos automáticos (explosão/impacto/clarão do tiro)
// =====================================================================================
import { G, THREE } from '../engine.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { bus, onFrame } from './fx.js';

const BASE = '/jogo/lib/effekseer/';
const EFK = '/jogo/assets/efk/';
// nome → arquivo, escala base (as amostras foram feitas em outra escala), altura extra e tempo máx. (s)
export const CATALOGO = {
  // escalas medidas no jogo (as amostras vêm em escalas bem diferentes entre si); 1 = tamanho "normal" no mundo
  explosao:       { arq: 'Tktk02/Tktk02_Fire5.efkefc',             esc: 1.6,  y: 0.3, max: 4 },   // bola de fogo laranja
  explosaoGrande: { arq: 'Tktk02/Tktk02_Fire5.efkefc',             esc: 2.8,  y: 0.5, max: 4 },
  destrocos:      { arq: 'Tktk01/Tktk01_Soil1.efkefc',             esc: 0.35, y: 0,   max: 3 },   // pedras/terra voando
  estouro:        { arq: 'MAGICALxSPIRAL/MxS_Breakdown.efkefc',    esc: 0.3,  y: 0.5, max: 3 },   // estouro amarelo
  onda:           { arq: 'MAGICALxSPIRAL/MxS_Impact.efkefc',       esc: 0.3,  y: 0.5, max: 2 },   // anel de choque
  faisca:         { arq: 'AndrewFM01/AndrewFM01_hit_eff.efkefc',   esc: 0.45, y: 0,   max: 1.2 }, // faísca de bala no metal
  impacto:        { arq: 'Tktk03/Tktk03_ToonHit.efkefc',           esc: 0.6,  y: 0,   max: 1.2 }, // golpe/bala em parede
  clarao:         { arq: 'Tktk02/Tktk02_Gun1.efkefc',              esc: 0.3,  y: 0,   max: 0.6 }, // clarão do cano (armas pesadas)
  fogo:           { arq: 'Pierre01/Pierre01_Flame.efkefc',         esc: 0.6,  y: 0,   max: 6 },
  fogoAzul:       { arq: 'AndrewFM01/AndrewFM01_fire.efkefc',      esc: 0.5,  y: 0,   max: 6 },
  sombra:         { arq: 'Tktk02/Tktk02_Dark1.efkefc',             esc: 0.5,  y: 0.5, max: 4 },   // magia escura (roxa)
  magia:          { arq: 'NextSoft01/NextSoft01_MagicFire1.efkefc', esc: 0.4, y: 0,   max: 4 },
  poder:          { arq: 'NextSoft01/NextSoft01_PowerUp.efkefc',   esc: 1.5,  y: 0,   max: 4 },   // aura de herói
  cura:           { arq: 'NextSoft01/NextSoft01_MagicHeal1.efkefc', esc: 0.4, y: 0,   max: 4 },
  escudo:         { arq: 'NextSoft01/NextSoft01_MagicShield.efkefc', esc: 0.4, y: 0,  max: 4 },
  gelo:           { arq: 'NextSoft01/NextSoft01_MagicCold.efkefc', esc: 0.4,  y: 0,   max: 4 },
  trovao:         { arq: 'NextSoft01/NextSoft01_MagicThunder.efkefc', esc: 0.4, y: 0, max: 4 },
  tornado:        { arq: 'NextSoft01/NextSoft01_MagicTornade.efkefc', esc: 0.4, y: 0, max: 5 },
  meteoro:        { arq: 'NextSoft01/NextSoft01_MagicMeteo.efkefc', esc: 0.4, y: 0,   max: 5 },
  raioCeu:        { arq: 'Pierre01/Pierre01_LightningStrike.efkefc', esc: 0.05, y: 0, max: 3 },  // coluna de luz do céu (enorme)
  sopro:          { arq: 'Tktk02/Tktk02_Fire2.efkefc',             esc: 0.4,  y: 0,   max: 4 },   // sopro do dragão
  rugido:         { arq: 'Pierre01/Pierre01_MonsterRoar.efkefc',   esc: 0.4,  y: 0,   max: 4 },
  aura:           { arq: 'Tktk01/Tktk01_hozyo1.efkefc',            esc: 0.4,  y: 0,   max: 4 },
  sangue:         { arq: 'Pierre02/Pierre02_LossOfBlood.efkefc',   esc: 0.25, y: 0.9, max: 2.5 },
  golpe:          { arq: 'Tktk01/Tktk01_Blow1.efkefc',             esc: 0.25, y: 1,   max: 1.5 },
  corte:          { arq: 'Tktk01/Tktk01_Sword1.efkefc',            esc: 0.25, y: 1,   max: 1.5 },
};

const LEVE = !!G.leve;
const LIM = LEVE ? { inst: 1200, quad: 2400, vivos: 12 } : { inst: 6000, quad: 12000, vivos: 48 };
let ctx = null, carregando = null, falhou = false, gl = null;
const efeitos = {};                 // nome → { fx, pronto, fila: [] }
const vivos = [];                   // { h, fim, seguir, ofs }
let ligado = !LEVE || localStorage.getItem('pm_efk') === '1';
try { if (localStorage.getItem('pm_efk') === '0') ligado = false; } catch {}

// ---------------------------------------------------------------- runtime
function carregarScript(src) {
  return new Promise((ok, erro) => {
    if (window.effekseer) return ok();
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => ok(); s.onerror = () => erro(new Error('falhou ' + src));
    document.head.appendChild(s);
  });
}
function iniciar() {
  if (carregando) return carregando;
  carregando = (async () => {
    if (!G.renderer) throw new Error('renderer ainda não existe');
    await carregarScript(BASE + 'effekseer.min.js');
    await new Promise((ok, erro) => window.effekseer.initRuntime(BASE + 'effekseer.wasm', ok, () => erro(new Error('wasm do Effekseer não carregou'))));
    gl = G.renderer.getContext();
    ctx = window.effekseer.createContext();
    ctx.init(gl, { instanceMaxCount: LIM.inst, squareMaxCount: LIM.quad, enableExtensionsByDefault: true, enablePremultipliedAlpha: false });
    ctx.setRestorationOfStatesFlag(false); // o three.js reseta o estado depois (renderer.resetState)
    G.renderer.resetState();
    instalarDesenho();
    return ctx;
  })().catch(e => { falhou = true; console.warn('[efeitos] Effekseer indisponível, usando os efeitos antigos:', e.message || e); return null; });
  return carregando;
}

function pegarEfeito(nome) {
  const c = CATALOGO[nome]; if (!c || !ctx) return null;
  let e = efeitos[nome]; if (e) return e;
  e = efeitos[nome] = { pronto: false, erro: false, fila: [] };
  e.fx = ctx.loadEffect(EFK + c.arq, 1, () => { e.pronto = true; const f = e.fila; e.fila = []; for (const a of f) if (performance.now() - a.t < 700) tocarAgora(nome, a.pos, a.escala, a.op); },
    (m, url) => { e.erro = true; console.warn('[efeitos] falhou', nome, m, url); });
  return e;
}

// ---------------------------------------------------------------- tocar
const _v = new THREE.Vector3();
function tocarAgora(nome, pos, escala, op) {
  const c = CATALOGO[nome], e = efeitos[nome];
  if (vivos.length >= LIM.vivos) { const v = vivos.shift(); try { v.h.stop(); } catch {} }
  const h = ctx.play(e.fx, pos.x, pos.y + (c.y || 0), pos.z); if (!h) return null;
  const s = c.esc * (escala ?? 1); h.setScale(s, s, s);
  if (op?.rotY) h.setRotation(0, op.rotY, 0);
  if (op?.rot) h.setRotation(op.rot.x || 0, op.rot.y || 0, op.rot.z || 0);
  if (op?.cor) h.setAllColor(op.cor[0], op.cor[1], op.cor[2], op.cor[3] ?? 255);
  if (op?.velocidade) h.setSpeed(op.velocidade);
  vivos.push({ h, fim: performance.now() + (op?.duracao ?? c.max) * 1000, seguir: op?.seguir || null, ofs: op?.seguir ? new THREE.Vector3(0, c.y || 0, 0) : null });
  return h;
}
function tocar(nome, pos, escala = 1, op = {}) {
  if (typeof nome === 'string' && nome.endsWith('.efkefc') && !CATALOGO[nome]) CATALOGO[nome] = { arq: nome, esc: 1, y: 0, max: 5 }; // arquivo direto (testes)
  if (!ligado || falhou || !pos || !CATALOGO[nome]) return null;
  if (G.camera && !op.semDistancia) { const d = G.camera.position.distanceTo(_v.set(pos.x, pos.y, pos.z)); if (d > (LEVE ? 120 : 260)) return null; }
  if (!ctx) { iniciar().then(c => { if (c) { const e = pegarEfeito(nome); e?.fila.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, escala, op, t: performance.now() }); } }); return null; }
  const e = pegarEfeito(nome); if (!e || e.erro) return null;
  if (!e.pronto) { e.fila.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, escala, op, t: performance.now() }); return null; }
  return tocarAgora(nome, pos, escala, op);
}

// ---------------------------------------------------------------- atualização (respeita pausa e câmera lenta)
onFrame(dt => {
  if (!ctx) return;
  const agora = performance.now();
  for (let i = vivos.length - 1; i >= 0; i--) {
    const v = vivos[i];
    if (!v.h.exists || agora > v.fim) { if (v.h.exists) try { v.h.stop(); } catch {} vivos.splice(i, 1); continue; }
    if (v.seguir) { v.seguir.getWorldPosition(_v); v.h.setLocation(_v.x + v.ofs.x, _v.y + v.ofs.y, _v.z + v.ofs.z); }
  }
  ctx.update(Math.min(6, dt * 60));
});

// ---------------------------------------------------------------- desenho
let quadProf = null, cenaRT = null, compInstalado = null;
function copiarProfundidade(renderer, tex) {
  if (!quadProf) quadProf = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tProf: { value: null } }, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, colorWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D tProf; varying vec2 vUv; void main(){ gl_FragDepth = texture2D(tProf, vUv).x; }',
  }));
  quadProf.material.uniforms.tProf.value = tex;
  quadProf.render(renderer);
}
function limparGL() {
  if (gl.bindVertexArray) gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.useProgram(null);
}
function desenharEfeitos(renderer, alvo) {
  if (!ctx || !vivos.length || !G.camera) return;
  const autoClear = renderer.autoClear; renderer.autoClear = false;
  renderer.setRenderTarget(alvo);
  if (alvo) { // dentro do composer: garante a profundidade da cena no alvo atual
    const n8 = G.composer?.passes[0] === G.aoPass ? G.aoPass?.beautyRenderTarget?.depthTexture : null;
    const tex = n8 || (cenaRT && cenaRT !== alvo ? cenaRT.depthTexture : null);
    if (API.semProfundidade) renderer.clearDepth();
    else if (tex) { renderer.clearDepth(); copiarProfundidade(renderer, tex); }
    else if (cenaRT !== alvo) renderer.clearDepth();
  }
  G.camera.updateMatrixWorld();
  ctx.setProjectionMatrix(G.camera.projectionMatrix.elements);
  ctx.setCameraMatrix(G.camera.matrixWorldInverse.elements);
  // o Effekseer liga os próprios buffers: solta o VAO/buffers do three antes (senão ele estraga o VAO do último objeto desenhado)
  limparGL();
  try { ctx.draw(); } finally { limparGL(); renderer.resetState(); renderer.autoClear = autoClear; }
}
class MarcaCena extends Pass { constructor() { super(); this.needsSwap = false; } render(r, w, read) { cenaRT = read; } }
class PasseEfeitos extends Pass { constructor() { super(); this.needsSwap = false; } render(r, w, read) { desenharEfeitos(r, this.renderToScreen ? null : read); } }
function comDepthTexture(rt) {
  if (!rt || rt.depthTexture) return;
  rt.dispose(); rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height); rt.depthTexture.format = THREE.DepthFormat; rt.depthTexture.type = THREE.UnsignedIntType;
}
function instalarNoComposer() {
  const c = G.composer; if (c === compInstalado) return; compInstalado = c; cenaRT = null;
  if (!c) return;
  if (c.passes.some(p => p instanceof PasseEfeitos)) return;
  comDepthTexture(c.renderTarget1); comDepthTexture(c.renderTarget2);
  c.insertPass(new MarcaCena(), 1);
  let i = G.grade ? c.passes.indexOf(G.grade) : -1;
  if (i < 0) { i = c.passes.findIndex(p => p.isOutputPass); i = i < 0 ? c.passes.length - 1 : i + 1; }
  c.insertPass(new PasseEfeitos(), i);
}
let desenhouSemComposer = 0;
function instalarDesenho() {
  const r = G.renderer; if (r._efkPatch) return; r._efkPatch = true;
  const orig = r.render;
  r.render = function (cena, cam) {
    orig.apply(this, arguments);
    if (!G.composer && cena === G.scene && cam === G.camera && this.getRenderTarget() === null && desenhouSemComposer !== r.info.render.frame) { desenhouSemComposer = r.info.render.frame; desenharEfeitos(this, null); }
  };
  instalarNoComposer();
  onFrame(instalarNoComposer); // o composer é recriado quando muda a qualidade
  setInterval(instalarNoComposer, 500); // também com o jogo pausado
}

// ---------------------------------------------------------------- ganchos automáticos (sem editar outros arquivos)
const API = {
  get ligado() { return ligado; },
  set ligado(v) { ligado = !!v; try { localStorage.setItem('pm_efk', v ? '1' : '0'); } catch {} if (!v) API.pararTudo(); },
  auto: true,
  tocar, iniciar,
  parar(h) { try { h?.stop(); } catch {} },
  pararTudo() { ctx?.stopAll(); vivos.length = 0; },
  lista: () => Object.keys(CATALOGO),
  get vivos() { return vivos.length; },
  get pronto() { return !!ctx; },
  get _ctx() { return ctx; }, _vivos: vivos, _efeitos: efeitos,
  CATALOGO,
  // pré-carrega para o 1º uso não atrasar (chamado sozinho com o jogo ocioso)
  async preCarregar(nomes = ['explosao', 'destrocos', 'faisca', 'impacto', 'clarao']) { if (!ligado) return; await iniciar(); if (ctx) nomes.forEach(pegarEfeito); },
};
G.efk = API;
let ultExp = 0, ultFaisca = 0, ultClarao = 0;
bus.on('explosion', ({ pos, big }) => {
  if (!API.auto || !pos || performance.now() - ultExp < 60) return; ultExp = performance.now();
  tocar(big > 1.2 ? 'explosaoGrande' : 'explosao', pos, Math.min(1.6, Math.max(0.8, big || 1)));
  if (!LEVE && (pos.y ?? 0) < 4) tocar('destrocos', pos, big > 1.2 ? 1.5 : 1); // pedaços de chão (a fumaça continua com o fx.js)
});
bus.on('surfaceHit', ({ kind, pos }) => {
  if (!API.auto || !pos || performance.now() - ultFaisca < (LEVE ? 120 : 35)) return; ultFaisca = performance.now();
  tocar(kind === 'metal' ? 'faisca' : 'impacto', pos, kind === 'metal' ? 1 : 0.7);
});
// clarão do cano: encadeia com quem já definiu G.muzzleFlash
function ligarClarao() {
  if (G._efkClarao) return; const antigo = G.muzzleFlash; G._efkClarao = true;
  G.muzzleFlash = function (o, arma) {
    const r = antigo?.apply(this, arguments);
    if (API.auto && o && /escopeta|cal50|sniper|magnum|minigun/.test(arma || '') && performance.now() - ultClarao > 90) { ultClarao = performance.now(); tocar('clarao', o, arma === 'cal50' || arma === 'sniper' ? 1.4 : 1); }
    return r;
  };
}
setTimeout(ligarClarao, 3000); // depois dos outros módulos definirem o deles
// baixa o runtime quando o jogo estiver rodando e ocioso (não pesa no carregamento)
const ocioso = window.requestIdleCallback || (f => setTimeout(f, 1500));
const esperar = setInterval(() => { if (G.started && G.renderer && ligado) { clearInterval(esperar); ocioso(() => API.preCarregar(), { timeout: 8000 }); } }, 2000);
