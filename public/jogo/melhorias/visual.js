// =====================================================================================
// SUGESTÃO 7 — VISUAL CINEMATOGRÁFICO E FEEDBACK DE DANO
//
// Um passe extra de pós-processamento (entra depois do color grading que o jogo já tem):
//  • granulação de filme bem leve (tira o aspecto "plástico" do 3D);
//  • aberração cromática nas bordas — mais forte quando você leva dano ou uma explosão estoura;
//  • CLARÃO de explosão perto de você;
//  • POUCA VIDA (GTA/RDR): a cor some, as bordas pulsam em vermelho;
//  • borrão radial de velocidade dirigindo rápido (> 80 km/h);
//  • MORTE: câmera lenta e preto-e-branco por um instante antes da tela de "derrubado";
//  • Olho de Falcão (deadeye.js): sépia com vinheta escura.
// E na interface (HTML, por cima do jogo):
//  • INDICADOR DE DIREÇÃO DO DANO: um arco vermelho em volta da mira aponta de onde veio o
//    tiro/golpe (CS/GTA);
//  • respingos de sangue na tela quando o dano é alto (some sozinho; respeita "sangue").
//
// Desligar: G.settings.efeitosTela = false. Na qualidade "Baixa" (sem pós-processamento)
// fica só a parte em HTML (vinheta, arco e respingos).
// =====================================================================================
import { G, THREE } from '../engine.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Player } from '../player.js';
import { bus, onFrame, goreLevel, rnd } from './fx.js';

const CinemaShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.03 }, uChroma: { value: 0 }, uLow: { value: 0 }, uSepia: { value: 0 }, uFlash: { value: 0 }, uSpeed: { value: 0 }, uGray: { value: 0 }, uHurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uGrain, uChroma, uLow, uSepia, uFlash, uSpeed, uGray, uHurt; varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    vec2 d = vUv - 0.5; float r = length(d);
    vec3 c;
    if (uSpeed > 0.01) { // borrão radial (o centro fica nítido)
      c = vec3(0.0);
      for (int i = 0; i < 8; i++) c += texture2D(tDiffuse, 0.5 + d * (1.0 - float(i) * uSpeed * 0.006 * smoothstep(0.1, 0.6, r) * 2.0)).rgb;
      c /= 8.0;
    } else c = texture2D(tDiffuse, vUv).rgb;
    float ca = (0.0015 + uChroma * 0.012) * smoothstep(0.15, 0.75, r);
    c.r = mix(c.r, texture2D(tDiffuse, vUv + d * ca).r, 0.9);
    c.b = mix(c.b, texture2D(tDiffuse, vUv - d * ca).b, 0.9);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(l), clamp(uLow * 0.7 + uGray, 0.0, 1.0));                       // perde a cor
    c = mix(c, vec3(smoothstep(0.04, 0.85, l)), uGray * 0.55);                        // P&B contrastado
    c = mix(c, vec3(l * 1.08, l * 0.86, l * 0.6), uSepia * 0.85);                     // sépia
    float v = smoothstep(0.3, 0.85, r);
    float pulse = 0.75 + 0.25 * sin(uTime * 7.0);
    c = mix(c, vec3(0.42, 0.0, 0.0), clamp(v * (uLow * 0.6 * pulse + uHurt * 0.55), 0.0, 0.85)); // bordas vermelhas
    c *= 1.0 - v * (uSepia * 0.55 + uGray * 0.35);
    c += uFlash * vec3(1.0, 0.9, 0.75);
    c += (hash(vUv * vec2(1931.0, 1087.0) + fract(uTime * 13.0) * 97.0) - 0.5) * uGrain;
    gl_FragColor = vec4(c, 1.0);
  }`,
};
G._visualFx = true; // deadeye.js usa o passe em vez do filtro CSS

let pass = null, composer = null;
function ensurePass() {
  if (G.composer === composer) return;
  composer = G.composer; pass = null;
  if (!composer) return;
  pass = new ShaderPass(CinemaShader);
  const i = composer.passes.indexOf(G.grade);
  composer.insertPass(pass, i >= 0 ? i + 1 : Math.max(0, composer.passes.length - 1));
}

// ---------------------------------------------------------------- HTML: vinheta, arco de dano, sangue na tela
let vig, arcs = [], blood, bctx;
function ui() {
  if (vig) return;
  vig = document.createElement('div');
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:12;opacity:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(120,0,0,.75) 100%)';
  document.body.appendChild(vig);
  blood = document.createElement('canvas'); blood.width = 960; blood.height = 540;
  blood.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:13;opacity:0;transition:opacity 2.2s ease-out';
  document.body.appendChild(blood); bctx = blood.getContext('2d');
  for (let i = 0; i < 4; i++) {
    const a = document.createElement('div');
    a.style.cssText = 'position:fixed;left:50%;top:50%;width:230px;height:230px;margin:-115px 0 0 -115px;border-radius:50%;pointer-events:none;z-index:14;opacity:0;transition:opacity .9s ease-out;' +
      'background:conic-gradient(from -25deg,rgba(255,30,30,.9) 0deg,rgba(255,30,30,0) 50deg,transparent 50deg);-webkit-mask:radial-gradient(circle,transparent 98px,#000 100px,#000 112px,transparent 114px);mask:radial-gradient(circle,transparent 98px,#000 100px,#000 112px,transparent 114px)';
    document.body.appendChild(a); arcs.push(a);
  }
}
let arcI = 0;
function damageArc(src) {
  const P = G.player, sp = src?.pos || src?.inCar?.pos; if (!sp || !P) return;
  const ang = Math.atan2(sp.x - P.pos.x, sp.z - P.pos.z); // direção do atacante no mundo
  const camF = new THREE.Vector3(); G.camera.getWorldDirection(camF);
  const rel = ang - Math.atan2(camF.x, camF.z);           // relativo para onde a câmera olha
  const a = arcs[arcI++ % arcs.length];
  a.style.transition = 'none'; a.style.opacity = 1; a.style.transform = `rotate(${-rel}rad)`;
  clearTimeout(a._t); a._t = setTimeout(() => { a.style.transition = 'opacity 1.1s ease-out'; a.style.opacity = 0; }, 350);
}
function screenBlood(n) {
  if (goreLevel() < 2 || n < 12) return;
  const W = blood.width, H = blood.height;
  bctx.globalCompositeOperation = 'source-over';
  const spots = Math.min(5, 1 + Math.floor(n / 15));
  for (let s = 0; s < spots; s++) {
    // sempre perto das bordas, nunca no meio da mira
    const side = Math.floor(Math.random() * 4), cx = side === 0 ? rnd(0, W * 0.2) : side === 1 ? rnd(W * 0.8, W) : rnd(0, W), cy = side === 2 ? rnd(0, H * 0.22) : side === 3 ? rnd(H * 0.78, H) : rnd(0, H);
    const R = rnd(30, 70);
    bctx.fillStyle = `rgba(${90 + Math.random() * 40 | 0},0,0,${rnd(0.55, 0.8)})`;
    for (let i = 0; i < 9; i++) { bctx.beginPath(); bctx.arc(cx + rnd(-R, R), cy + rnd(-R, R) * 0.7, rnd(R * 0.2, R * 0.55), 0, 6.28); bctx.fill(); }
    for (let i = 0; i < 14; i++) { const a = rnd(0, 6.28), d = rnd(R, R * 2.4); bctx.beginPath(); bctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rnd(2, 6), 0, 6.28); bctx.fill(); }
    // escorrendo
    for (let i = 0; i < 3; i++) { const x = cx + rnd(-R * 0.6, R * 0.6); bctx.fillRect(x, cy, rnd(3, 6), rnd(20, 70)); }
  }
  blood.style.transition = 'none'; blood.style.opacity = 1;
  clearTimeout(blood._t); blood._t = setTimeout(() => { blood.style.transition = 'opacity 2.2s ease-out'; blood.style.opacity = 0; setTimeout(() => { if (blood.style.opacity === '0') bctx.clearRect(0, 0, W, H); }, 2300); }, 900);
}

// ---------------------------------------------------------------- ganchos
const S = { hurt: 0, chroma: 0, flash: 0, gray: 0, sepia: 0, deathSlow: 0 };
const _pd = Player.prototype.damage;
Player.prototype.damage = function (n, source) {
  const hp0 = this.hp, dead0 = this.dead;
  const r = _pd.call(this, n, source);
  const took = hp0 - this.hp;
  if (!dead0 && (took > 0 || this.dead) && G.settings?.efeitosTela !== false) {
    ui(); S.hurt = Math.min(1, S.hurt + 0.25 + n / 80); S.chroma = Math.min(1, S.chroma + n / 50);
    damageArc(source); screenBlood(n);
  }
  return r;
};
bus.on('blast', b => {
  const P = G.player; if (!P) return;
  const d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z);
  if (d < 30) { S.flash = Math.max(S.flash, 0.45 * (1 - d / 30)); S.chroma = Math.max(S.chroma, 1 - d / 30); }
});

let wasDead = false;
onFrame((dt, raw) => {
  ensurePass(); ui();
  const on = G.settings?.efeitosTela !== false, P = G.player;
  // morte: câmera lenta + P&B
  if (P?.dead && !wasDead && on) { S.deathSlow = 1.4; if ((G.slowmo || 1) === 1) G.slowmo = 0.3; }
  if (S.deathSlow > 0 && (S.deathSlow -= raw) <= 0 && G.slowmo === 0.3) G.slowmo = 1;
  wasDead = !!P?.dead;
  S.gray += ((P?.dead ? 1 : 0) - S.gray) * Math.min(1, raw * (P?.dead ? 2 : 4));
  S.sepia += ((G.deadEye?.active ? 1 : 0) - S.sepia) * Math.min(1, raw * 6);
  S.hurt = Math.max(0, S.hurt - raw * 1.6); S.chroma = Math.max(0, S.chroma - raw * 1.8); S.flash = Math.max(0, S.flash - raw * 2.5);
  const low = P && !P.dead ? Math.max(0, Math.min(1, (35 - P.hp) / 25)) : 0;
  const car = P?.inCar, speed = car && !car.heli ? Math.max(0, Math.min(1, (Math.abs(car.speed) - 22) / 22)) : car ? 0 : Math.max(0, Math.min(1, ((P?.spd3 || 0) - 20) / 28)); // a pé: mergulho e gancho também desfocam
  if (pass) {
    const u = pass.uniforms;
    u.uTime.value = performance.now() / 1000;
    u.uGrain.value = on ? 0.03 : 0; u.uChroma.value = on ? S.chroma : 0; u.uLow.value = on ? low : 0; u.uSepia.value = S.sepia;
    u.uFlash.value = on ? S.flash : 0; u.uSpeed.value = on ? speed : 0; u.uGray.value = on ? S.gray : 0; u.uHurt.value = on ? S.hurt : 0;
    pass.enabled = on && (S.chroma + low + S.sepia + S.flash + speed + S.gray + S.hurt) > 0.002; // [desempenho] sem efeito ativo, pula a passada inteira
    vig.style.opacity = 0;
  } else if (vig) { // sem pós-processamento (qualidade baixa): só a vinheta HTML
    vig.style.opacity = on ? Math.min(0.9, low * (0.75 + 0.25 * Math.sin(performance.now() / 140)) + S.hurt * 0.6) : 0;
  }
});

export const Visual = { CinemaShader };
