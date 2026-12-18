// =====================================================================================
// SUGESTÃO 8 — FLUIDEZ (menos engasgos, controle mais preciso, online sem tranco)
//
// Este módulo + os patches patches/08-fluidez-*.patch:
//  • MEDIDOR (tecla F9): gráfico do tempo de cada quadro, FPS médio, "1% pior", engasgos
//    (quadros > 50 ms), escala da resolução automática, draw calls e partículas. Meça antes e
//    depois de mexer em qualquer coisa — engasgo (pico) incomoda mais que FPS baixo constante;
//  • PARTÍCULAS ANTIGAS NO POOL: o spawnParticle() do engine.js criava material + malha novos
//    a cada faísca/cápsula/clarão; agora vai tudo para o pool do fx.js (patch engine);
//  • RASTROS DE BALA reaproveitados (antes: geometria nova + setTimeout por tiro);
//  • MOUSE CRU: trava o ponteiro sem a aceleração do Windows ("unadjustedMovement"), como em
//    jogos de tiro competitivos. Configuração G.settings.mouseCru (padrão: ligado);
//  • AQUECIMENTO: compila os shaders logo que o jogo começa (e quando a qualidade muda), para
//    a 1ª explosão / 1º tiro não travarem a tela.
// Os patches cuidam do resto: passo fixo de simulação, criação gradual de pessoas/carros,
// câmera e giro com suavização independente do FPS, pulo com "coyote time" e buffer,
// interpolação adaptativa do online, cache de rótulos e diagnóstico de som desligado.
// =====================================================================================
import { G, THREE } from '../engine.js';
import { FX, onFrame } from './fx.js';

// ---------------------------------------------------------------- 1. spawnParticle → pool
// os efeitos antigos usavam esferas/cubos com material próprio; aqui viram partículas do fx.js
G.fxParticle = o => {
  if (!FX.ready()) return false;
  const life = o.life ?? 0.6, size = o.size ?? 0.4, grow = o.grow || 0;
  const base = { pos: o.pos, vel: o.vel, color: o.color, life, gravity: o.gravity || 0, drag: o.drag || 0, keep: true };
  if (o.emissive !== false) FX.glow({ ...base, size: size * 2.4, endSize: size * 2.4 * (1 + grow), alpha: 1 });            // clarão, faísca, fogo
  else if (o.gravity && !grow) FX.drop({ ...base, size: size * 2, alpha: 1 });                                                   // cápsula, caco, destroço, água
  else FX.smoke({ ...base, size: size * 2.2, endSize: size * 2.2 * (1 + grow), alpha: 0.75 });                              // fumaça, poeira
  return true;
};

// ---------------------------------------------------------------- 2. rastros de bala reaproveitados
const TR = 48;
let trLines = null, trPos, trExp = new Float64Array(TR), trI = 0;
function trInit() {
  if (trLines || !G.scene) return !!trLines;
  trPos = new Float32Array(TR * 6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(trPos, 3).setUsage(THREE.DynamicDrawUsage));
  trLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.9 }));
  trLines.frustumCulled = false; G.scene.add(trLines);
  return true;
}
G.fxTracer = (a, b) => {
  if (!trInit()) return false;
  const i = trI++ % TR, k = i * 6;
  trPos[k] = a.x; trPos[k + 1] = a.y; trPos[k + 2] = a.z; trPos[k + 3] = b.x; trPos[k + 4] = b.y; trPos[k + 5] = b.z;
  trExp[i] = performance.now() + 60; trLines.geometry.attributes.position.needsUpdate = true;
  return true;
};
function trUpdate() {
  if (!trLines) return;
  const now = performance.now(); let dirty = false;
  for (let i = 0; i < TR; i++) if (trExp[i] && now > trExp[i]) { trExp[i] = 0; const k = i * 6; trPos[k + 3] = trPos[k]; trPos[k + 4] = trPos[k + 1]; trPos[k + 5] = trPos[k + 2]; dirty = true; }
  if (dirty) trLines.geometry.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- 3. mouse cru (sem aceleração do sistema)
const _lock = Element.prototype.requestPointerLock;
Element.prototype.requestPointerLock = function (opts) {
  // [battle] falha do travamento (aba sem foco, "pointer lock pending", WrongDocumentError) não vira erro solto no console
  const calar = p => (p && typeof p.catch === 'function' ? p.catch(() => {}) : p);
  if (G.settings?.mouseCru === false) return calar(_lock.call(this, opts));
  let r;
  try { r = _lock.call(this, { ...(opts || {}), unadjustedMovement: true }); } catch { try { return calar(_lock.call(this, opts)); } catch { return undefined; } }
  // navegador sem suporte: tenta de novo do jeito normal
  if (r && typeof r.catch === 'function') return r.catch(err => (err?.name === 'NotSupportedError' ? calar(_lock.call(this, opts)) : undefined));
  return r;
};

// ---------------------------------------------------------------- 4. aquecimento dos shaders
let warmedFor; // undefined: aquece já no primeiro quadro, mesmo sem pós-processamento
function warmUp() {
  const r = G.renderer; if (!r || !G.scene || !G.camera) return;
  FX.ready(); trInit();
  try { (r.compileAsync ? r.compileAsync(G.scene, G.camera) : Promise.resolve(r.compile(G.scene, G.camera))).catch(() => {}); } catch {}
}

// ---------------------------------------------------------------- 5. medidor de desempenho (F9)
const M = { on: false, times: new Float32Array(240), i: 0, last: performance.now(), hitches: [] };
let box, cv, ctx, txt;
function meterUi() {
  if (box) return;
  box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:30;background:rgba(0,0,0,.72);border-radius:8px;padding:6px 8px;font:11px/1.35 Consolas,monospace;color:#e8e8e8;pointer-events:none;display:none';
  cv = document.createElement('canvas'); cv.width = 240; cv.height = 60; cv.style.cssText = 'display:block;width:240px;height:60px';
  txt = document.createElement('div');
  box.append(cv, txt); document.body.appendChild(box); ctx = cv.getContext('2d');
}
function meterFrame(now) {
  const ms = now - M.last; M.last = now;
  M.times[M.i++ % M.times.length] = ms;
  if (ms > 50) M.hitches.push(now);
  while (M.hitches.length && now - M.hitches[0] > 10000) M.hitches.shift();
  if (M.on && (M.i % 6 === 0)) drawMeter();
  requestAnimationFrame(meterFrame);
}
requestAnimationFrame(meterFrame);
function drawMeter() {
  meterUi(); box.style.display = '';
  const n = Math.min(M.i, M.times.length), arr = [];
  ctx.clearRect(0, 0, 240, 60);
  // linhas de referência: 16,7 ms (60 FPS) e 33 ms (30 FPS)
  ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(0, 60 - 16.7, 240, 1); ctx.fillRect(0, 60 - 33.3, 240, 1);
  for (let k = 0; k < n; k++) {
    const ms = M.times[(M.i - n + k + M.times.length * 2) % M.times.length]; arr.push(ms);
    ctx.fillStyle = ms < 18 ? '#30d158' : ms < 34 ? '#ffd60a' : '#ff453a';
    ctx.fillRect(k, 60 - Math.min(60, ms), 1, Math.min(60, ms));
  }
  const avg = arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
  const worst = arr.slice().sort((a, b) => b - a)[Math.floor(arr.length * 0.01)] || 0;
  const info = G.renderer?.info?.render || {}, fx = FX.stats();
  txt.innerHTML = `<b>${Math.round(1000 / avg)} FPS</b> • média ${avg.toFixed(1)} ms • 1% pior <b style="color:${worst > 50 ? '#ff453a' : worst > 33 ? '#ffd60a' : '#30d158'}">${worst.toFixed(0)} ms</b><br>`
    + `engasgos (&gt;50 ms) nos últimos 10 s: <b>${M.hitches.length}</b> • resolução ${Math.round((G.dynScale || 1) * 100)}%<br>`
    + `draw calls ${info.calls ?? '-'} • triângulos ${info.triangles ? Math.round(info.triangles / 1000) + ' mil' : '-'} • partículas ${(fx.fumaca || 0) + (fx.brilho || 0) + (fx.gotas || 0)}`
    + (performance.memory ? ` • memória ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : '')
    + ` • F9 fecha`;
}
addEventListener('keydown', e => {
  if (e.code !== 'F9') return;
  e.preventDefault(); M.on = !M.on; meterUi(); box.style.display = M.on ? '' : 'none'; if (M.on) drawMeter();
});

// ---------------------------------------------------------------- por quadro
onFrame(() => {
  trUpdate();
  if (warmedFor !== G.composer) { warmedFor = G.composer; warmUp(); } // início e cada troca de qualidade
});
window.__fluidez = M;
