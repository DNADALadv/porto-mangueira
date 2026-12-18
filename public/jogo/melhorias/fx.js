// =====================================================================================
// BASE DE EFEITOS (usada por ragdoll.js, sangue.js, carros.js, armas.js, som.js, visual.js)
//
// - Partículas MACIAS: fumaça, poeira, névoa de sangue, fogo e faíscas. Tudo em 2 "draw calls"
//   (uma camada normal e uma aditiva), com pool fixo: não cria material novo por partícula
//   como o spawnParticle() antigo (que gera um material por bolinha e pesa muito).
// - DECALQUES: manchas de sangue, poças, furos de bala e marcas de explosão no chão e nas paredes.
// - BARRAMENTO de eventos entre os módulos: 'blast', 'ragImpact', 'bulletImpact', 'carImpact'...
// - LOOP próprio (requestAnimationFrame) que respeita pausa, mapa aberto e câmera lenta.
// =====================================================================================
import { G, THREE } from '../engine.js';
import { sfx } from '../engine.js';
import { groundAt, isRoad, HALF } from '../world.js';

// ---------------------------------------------------------------- barramento de eventos
const listeners = {};
export const bus = {
  on(ev, fn) { (listeners[ev] ||= []).push(fn); },
  emit(ev, data) { for (const fn of listeners[ev] || []) { try { fn(data); } catch (e) { console.error('[melhorias]', ev, e); } } },
};

// ---------------------------------------------------------------- loop por quadro
const frameHooks = [];
export function onFrame(fn) { frameHooks.push(fn); } G._hooks = frameHooks; /* testes de desempenho */
let last = performance.now();
function tick(now) {
  const raw = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.scene && G.started && !G.paused && !G.mapOpen) {
    const dt = raw * (G.slowmo || 1);
    for (const fn of frameHooks) { if (fn._off) continue; try { fn(dt, raw); fn._err = 0; } catch (e) { if ((fn._err = (fn._err || 0) + 1) <= 3) console.error('[melhorias]', e); if (fn._err > 300) fn._off = true; } }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------------------------------------------------------------- utilidades
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp01 = v => Math.max(0, Math.min(1, v));
export function camDist(p) { const c = G.camera.position; return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z); }
// normal da face de um prédio (caixa x0..x1, 0..h, z0..z1) no ponto onde a bala bateu
export function boxNormal(b, p) {
  const c = [[Math.abs(p.x - b.x0), -1, 0, 0], [Math.abs(p.x - b.x1), 1, 0, 0], [Math.abs(p.z - b.z0), 0, 0, -1], [Math.abs(p.z - b.z1), 0, 0, 1], [Math.abs(p.y - b.h), 0, 1, 0]];
  c.sort((a, d) => a[0] - d[0]);
  return new THREE.Vector3(c[0][1], c[0][2], c[0][3]);
}
// altura do PISO visível: o groundAt() do jogo não conta a calçada (os quarteirões ficam 22 cm
// acima da rua), então manchas e corpos sumiam dentro dela
const WALK = 0.22;
export function floorFast(x, z) { return !G.interior && Math.abs(x) <= HALF && Math.abs(z) <= HALF && !isRoad(x, z) ? WALK : 0; }
// medição exata sem raio: na 1ª consulta, lê as caixas de piso do próprio mundo (calçadas,
// meio-fio, gramados — InstancedMesh de caixas baixas) e monta uma grade; depois é só olhar a célula
const CELL = 24; let floorGrid = null;
function buildFloorGrid() {
  floorGrid = new Map();
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const o of G.scene.children) {
    const pr = o.isInstancedMesh && o.geometry?.type === 'BoxGeometry' && o.geometry.parameters;
    if (!pr || pr.height > 0.25 || pr.height < 0.05 || Math.max(pr.width, pr.depth) > 60) continue;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); m.decompose(p, q, s);
      const hw = pr.width * s.x / 2, hd = pr.depth * s.z / 2, b = { x0: p.x - hw, x1: p.x + hw, z0: p.z - hd, z1: p.z + hd, top: p.y + pr.height * s.y / 2 };
      for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) {
        const k = cx + ',' + cz; let L = floorGrid.get(k); if (!L) floorGrid.set(k, (L = [])); L.push(b);
      }
    }
  }
}
function floorRay(x, z) {
  if (G.interior) return 0;
  if (!floorGrid) buildFloorGrid();
  let top = 0; const L = floorGrid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
  if (L) for (const b of L) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.top > top) top = b.top;
  return top;
}
export function floorAt(x, z, y = 9999) { return Math.max(groundAt(x, z, y), floorRay(x, z)); }
// [chao] altura real do piso (calçada 22 cm, grama 28 cm) para jogador, pessoas e veículos não afundarem
G.alturaChao = floorAt; G.pisoTopo = (x, z) => floorRay(x, z);
// quantidade de partículas conforme a qualidade gráfica (PC fraco não engasga)
const DENS = { baixo: 0.4, medio: 0.7, alto: 1, ultra: 1 };
export function density() { return DENS[G.settings?.qualidade] ?? 0.7; }
// nível de sangue escolhido nas configurações: 'realista' (padrão) | 'leve' | 'desligado'
export function goreLevel() { const s = G.settings?.sangue; return s === 'desligado' ? 0 : s === 'leve' ? 1 : 2; }

// as explosões do jogo sempre chamam sfx.boom(vol, pos) logo antes de aplicar o dano:
// aproveitamos para avisar os outros módulos (o ragdoll usa para jogar as pessoas para longe)
const _boom = sfx.boom;
sfx.boom = function (vol, pos) {
  if (pos) { G._blast = { pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), t: G.t, direto: !!G._explosaoDireta }; bus.emit('blast', G._blast); }
  return _boom.apply(this, arguments);
};
// gancho chamado pelo engine.js (patch opcional): troca a bola de fogo de esferas pela explosão nova
G.fxExplosion = (pos, big) => { G._fxExpT = G.t; FX.explosion(pos, big); return true; };
// sem o patch, toda explosão (sfx.boom) também ganha o efeito novo — por cima das esferas antigas
bus.on('blast', b => { if (G._fxExpT !== G.t) { G._fxExpT = G.t; FX.explosion(b.pos, 1); } });
// gancho chamado pelo weapons.js (ver patches/weapons.patch) a cada bala disparada
G.onBulletImpact = info => bus.emit('bulletImpact', info);

// ---------------------------------------------------------------- texturas geradas na hora
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// fumaça: vários "rolos" sobrepostos dão um contorno irregular, não uma bola perfeita
const smokeTex = () => canvasTex(128, (x, s) => {
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * 6.28, r = Math.random() * s * 0.22, cx = s / 2 + Math.cos(a) * r, cy = s / 2 + Math.sin(a) * r, R = s * rnd(0.14, 0.3);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, 'rgba(255,255,255,0.32)'); g.addColorStop(0.6, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
  }
});
const glowTex = () => canvasTex(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
// gota: círculo com borda dura (sangue, detritos)
const dropTex = () => canvasTex(32, (x, s) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(s / 2, s / 2, s * 0.42, 0, 6.28); x.fill(); });

// decalques (branco; a cor vem de cada instância)
function splatTex(kind) {
  return canvasTex(256, (x, s) => {
    const c = s / 2;
    if (kind === 'pool') { // poça: forma orgânica, mais escura no meio
      for (let i = 0; i < 14; i++) { const a = rnd(0, 6.28), r = rnd(0, s * 0.18); x.globalAlpha = 0.9; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, rnd(30, 60), rnd(24, 50), rnd(0, 3), 0, 6.28); x.fill(); }
      return;
    }
    if (kind === 'splat') { // respingo: miolo + gotas espalhadas + "rabos" na direção do impacto
      x.fillStyle = '#fff';
      for (let i = 0; i < 7; i++) { x.beginPath(); x.arc(c + rnd(-22, 22), c + rnd(-22, 22), rnd(14, 34), 0, 6.28); x.fill(); }
      for (let i = 0; i < 40; i++) { const a = rnd(0, 6.28), r = rnd(30, 120), rr = rnd(2, 9) * (1 - r / 140); x.beginPath(); x.arc(c + Math.cos(a) * r, c + Math.sin(a) * r * 0.75, Math.max(1.5, rr), 0, 6.28); x.fill(); }
      for (let i = 0; i < 8; i++) { const a = rnd(-0.5, 0.5), L = rnd(50, 115); x.lineWidth = rnd(3, 8); x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a) * L, c + Math.sin(a) * L * 0.6); x.stroke(); }
      return;
    }
    if (kind === 'hole') { // furo de bala: miolo preto + rachadura + lascado claro (a cor clara vem do alpha)
      const g = x.createRadialGradient(c, c, 0, c, c, s * 0.42);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 3;
      for (let i = 0; i < 6; i++) { const a = rnd(0, 6.28); x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a) * rnd(40, 90), c + Math.sin(a) * rnd(40, 90)); x.stroke(); }
      return;
    }
    if (kind === 'scorch') { // marca de explosão
      const g = x.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.55, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      for (let i = 0; i < 18; i++) { const a = rnd(0, 6.28); x.strokeStyle = 'rgba(255,255,255,0.5)'; x.lineWidth = rnd(4, 12); x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a) * rnd(70, 125), c + Math.sin(a) * rnd(70, 125)); x.stroke(); }
    }
  });
}

// ---------------------------------------------------------------- sistema de partículas
const VERT = `
attribute float aSize; attribute float aRot; attribute vec4 aColor;
uniform float uScale; varying vec4 vColor; varying float vRot; varying float vFog;
void main(){
  vColor = aColor; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vFog = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map; uniform vec3 fogColor; uniform float fogDensity; uniform float uLight; uniform float uAdd;
varying vec4 vColor; varying float vRot; varying float vFog;
void main(){
  vec2 uv = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv + 0.5;
  vec4 t = texture2D(map, uv);
  vec3 col = vColor.rgb * t.rgb * mix(uLight, 1.0, uAdd);
  float a = vColor.a * t.a;
  if (a < 0.003) discard;
  float f = 1.0 - exp(-fogDensity * fogDensity * vFog * vFog);
  col = mix(col, fogColor * (1.0 - uAdd), f); a *= mix(1.0, 1.0 - f, uAdd);
  gl_FragColor = vec4(col, a);
}`;

const _c0 = new THREE.Color(), _c1 = new THREE.Color(); // cores reaproveitadas (sem lixo por partícula)
class Layer {
  constructor(max, map, additive) {
    this.max = max; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: map }, uScale: { value: 400 }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, uLight: { value: 1 }, uAdd: { value: additive ? 1 : 0 } },
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 5;
    this.geo = g;
    // dados de simulação (estrutura de arrays: rápido e sem lixo para o coletor)
    const F = Float32Array;
    Object.assign(this, { vx: new F(max), vy: new F(max), vz: new F(max), life: new F(max), maxLife: new F(max), s0: new F(max), s1: new F(max), a0: new F(max), grav: new F(max), drag: new F(max), rotV: new F(max), lift: new F(max), r: new F(max), gC: new F(max), b: new F(max), r1: new F(max), g1: new F(max), b1: new F(max), fadeIn: new F(max) });
    this.cb = new Array(max).fill(null); // "caiu no chão" de cada partícula
  }
  add(o) {
    if (!o.keep && Math.random() > density()) return -1; // menos partículas em qualidade baixa/média
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max); else this.n++; // pool cheio: substitui uma qualquer
    const p = o.pos;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    const v = o.vel || { x: 0, y: 0, z: 0 };
    this.vx[i] = v.x; this.vy[i] = v.y; this.vz[i] = v.z;
    this.life[i] = this.maxLife[i] = o.life ?? 1;
    this.s0[i] = o.size ?? 0.5; this.s1[i] = o.endSize ?? this.s0[i];
    this.a0[i] = o.alpha ?? 1; this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0; this.lift[i] = o.lift ?? 0;
    this.rot[i] = o.rot ?? Math.random() * 6.28; this.rotV[i] = o.spin ?? rnd(-0.6, 0.6);
    const c = _c0.set(o.color ?? 0xffffff); this.r[i] = c.r; this.gC[i] = c.g; this.b[i] = c.b;
    const c1 = _c1.set(o.endColor ?? o.color ?? 0xffffff);
    this.r1[i] = c1.r; this.g1[i] = c1.g; this.b1[i] = c1.b;
    this.fadeIn[i] = o.fadeIn ?? 0.08; this.cb[i] = o.onGround || null;
    return i;
  }
  kill(i) {
    const j = --this.n; if (i === j) return;
    // move a última partícula para o lugar desta (remoção O(1))
    for (const k of ['vx', 'vy', 'vz', 'life', 'maxLife', 's0', 's1', 'a0', 'grav', 'drag', 'rotV', 'lift', 'r', 'gC', 'b', 'r1', 'g1', 'b1', 'fadeIn', 'rot', 'cb']) this[k][i] = this[k][j];
    this.cb[j] = null;
    this.pos[i * 3] = this.pos[j * 3]; this.pos[i * 3 + 1] = this.pos[j * 3 + 1]; this.pos[i * 3 + 2] = this.pos[j * 3 + 2];
  }
  update(dt) {
    for (let i = this.n - 1; i >= 0; i--) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const k = 1 - this.life[i] / this.maxLife[i]; // 0 → 1 ao longo da vida
      this.vy[i] += (this.lift[i] - this.grav[i]) * dt;
      if (this.drag[i]) { const d = Math.max(0, 1 - this.drag[i] * dt); this.vx[i] *= d; this.vy[i] *= d; this.vz[i] *= d; }
      const i3 = i * 3;
      this.pos[i3] += this.vx[i] * dt; this.pos[i3 + 1] += this.vy[i] * dt; this.pos[i3 + 2] += this.vz[i] * dt;
      if (this.grav[i] > 0 && this.vy[i] < 0 && this.pos[i3 + 1] < 0.35) {
        const fl = floorRay(this.pos[i3], this.pos[i3 + 2]) + 0.03;
        if (this.pos[i3 + 1] < fl) {
          if (this.cb[i]) { const cb = this.cb[i]; const x = this.pos[i3], z = this.pos[i3 + 2]; this.kill(i); cb(x, z); continue; }
          this.pos[i3 + 1] = fl; this.vy[i] *= -0.25; this.vx[i] *= 0.5; this.vz[i] *= 0.5;
        }
      }
      this.rot[i] += this.rotV[i] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * (1 - (1 - k) * (1 - k)); // cresce rápido e desacelera
      const fin = this.fadeIn[i] > 0 ? Math.min(1, k / this.fadeIn[i]) : 1;
      const i4 = i * 4;
      this.col[i4] = this.r[i] + (this.r1[i] - this.r[i]) * k; this.col[i4 + 1] = this.gC[i] + (this.g1[i] - this.gC[i]) * k; this.col[i4 + 2] = this.b[i] + (this.b1[i] - this.b[i]) * k;
      this.col[i4 + 3] = this.a0[i] * fin * (1 - k * k); // some devagar no começo e rápido no fim
    }
    this.geo.setDrawRange(0, this.n);
    for (const a of ['position', 'aColor', 'aSize', 'aRot']) this.geo.attributes[a].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- decalques
class DecalSet {
  constructor(tex, max, opts = {}) {
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, opacity: opts.opacity ?? 1 });
    if (opts.dark) mat.emissive = new THREE.Color(0x000000);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.receiveShadow = true;
    this.max = max; this.i = 0; this.grow = [];
    this.data = Array.from({ length: max }, () => ({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
    this.mesh.setColorAt(0, new THREE.Color()); // cria o buffer de cores
  }
  add(pos, normal, size, color, rot = Math.random() * 6.28, growTo = 0, growTime = 6) {
    const i = this.i; this.i = (this.i + 1) % this.max; this.mesh.count = Math.max(this.mesh.count, i + 1);
    const d = this.data[i];
    d.pos.copy(pos).addScaledVector(normal, 0.015);
    d.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rot));
    d.s = size; d.sx = rnd(0.85, 1.15);
    this.write(i);
    this.mesh.setColorAt(i, new THREE.Color(color)); this.mesh.instanceColor.needsUpdate = true;
    this.grow = this.grow.filter(g => g.i !== i);
    if (growTo) this.grow.push({ i, from: size, to: growTo, t: 0, T: growTime });
    return i;
  }
  write(i) {
    const d = this.data[i];
    _m.compose(d.pos, d.q, _s.set(d.s * d.sx, d.s, 1));
    this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    for (let k = this.grow.length - 1; k >= 0; k--) {
      const g = this.grow[k]; g.t += dt; const e = Math.min(1, g.t / g.T);
      this.data[g.i].s = g.from + (g.to - g.from) * (1 - (1 - e) ** 3); this.write(g.i);
      if (e >= 1) this.grow.splice(k, 1);
    }
  }
  clear() { this.mesh.count = 0; this.i = 0; this.grow = []; }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();

// ---------------------------------------------------------------- API pública
let smoke, glow, drops, DEC = null;
function init() {
  if (smoke || !G.scene) return !!smoke;
  smoke = new Layer(2200, smokeTex(), false);
  glow = new Layer(1200, glowTex(), true);
  drops = new Layer(1500, dropTex(), false);
  G.scene.add(smoke.points, glow.points, drops.points);
  DEC = {
    splat: new DecalSet(splatTex('splat'), 220),
    pool: new DecalSet(splatTex('pool'), 60),
    hole: new DecalSet(splatTex('hole'), 260),
    scorch: new DecalSet(splatTex('scorch'), 40, { opacity: 0.85 }),
  };
  for (const d of Object.values(DEC)) G.scene.add(d.mesh);
  return true;
}
const UP = new THREE.Vector3(0, 1, 0);

export const FX = {
  ready: () => init(),
  // fumaça/poeira macia (cinza, branca, preta...). Use lift > 0 para subir sozinha.
  smoke(o) { if (init()) smoke.add({ drag: 0.6, fadeIn: 0.15, ...o }); },
  // fogo, faísca, clarão (soma luz; não escurece nada)
  glow(o) { if (init()) glow.add({ fadeIn: 0, ...o }); },
  // gotas/detritos com borda dura; onGround(x, z) é chamado quando a gota encosta no chão
  drop(o) { if (init()) drops.add({ fadeIn: 0, ...o }); },
  // decalque: kind = 'splat' | 'pool' | 'hole' | 'scorch'
  decal(kind, pos, normal = UP, size = 1, color = 0xffffff, opts = {}) {
    if (!init()) return;
    const p = pos.clone();
    if (normal.y > 0.9) p.y = floorAt(p.x, p.z, p.y + 0.5) + 0.02;
    return DEC[kind].add(p, normal, size, color, opts.rot, opts.growTo, opts.growTime);
  },
  sparks(pos, dir, n = 8, color = 0xffc070, speed = 7) {
    if (!init()) return;
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.4, 1));
      if (dir) v.addScaledVector(dir, speed * 0.6);
      glow.add({ pos, vel: v, color, endColor: 0xff4010, size: rnd(0.05, 0.1), endSize: 0.02, life: rnd(0.15, 0.45), gravity: 14, drag: 1.5 });
    }
  },
  // explosão completa (bola de fogo, fumaça preta, faíscas, destroços, marca no chão)
  explosion(pos, big = 1) {
    if (!init()) return;
    const p = pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (let i = 0; i < 30 * big; i++) glow.add({ pos: p.clone().add(V(rnd(-1.2, 1.2), rnd(0, 1.2), rnd(-1.2, 1.2)).multiplyScalar(big)), vel: V(rnd(-6, 6), rnd(2, 9), rnd(-6, 6)).multiplyScalar(big), color: 0xfff0b0, endColor: 0xff3a00, size: rnd(2.2, 4) * big, endSize: rnd(4, 6) * big, life: rnd(0.45, 0.9), drag: 3, lift: 3 });
    for (let i = 0; i < 8 * big; i++) glow.add({ pos: p, vel: V(0, rnd(1, 3), 0), color: 0xffffff, endColor: 0xffa040, size: 3 * big, endSize: 9 * big, life: 0.18, alpha: 0.9 }); // clarão
    for (let i = 0; i < 34 * big; i++) smoke.add({ pos: p.clone().add(V(rnd(-2, 2), rnd(0.3, 2.5), rnd(-2, 2)).multiplyScalar(big)), vel: V(rnd(-4, 4), rnd(2, 7), rnd(-4, 4)).multiplyScalar(big), color: 0x141414, endColor: 0x3c3a38, size: rnd(2, 3) * big, endSize: rnd(8, 12) * big, life: rnd(4, 7), alpha: 0.92, drag: 1.4, lift: 0.8, fadeIn: 0.04 });
    for (let i = 0; i < 14 * big; i++) smoke.add({ pos: p.clone().setY(0.4), vel: V(rnd(-9, 9), rnd(0.3, 1.5), rnd(-9, 9)), color: 0x8a8070, endColor: 0xa8a090, size: 1, endSize: rnd(4, 6) * big, life: rnd(1.8, 3), alpha: 0.5, drag: 2.5 }); // poeira levantada no chão
    FX.sparks(p, null, Math.round(36 * big), 0xffc060, 16 * big);
    for (let i = 0; i < 26 * big; i++) drops.add({ pos: p, vel: V(rnd(-12, 12), rnd(5, 16), rnd(-12, 12)), color: Math.random() < 0.5 ? 0x1a1a1a : 0x4a4440, size: rnd(0.05, 0.16), life: 3, gravity: 22, drag: 0.3 });
    if (p.y < 4) FX.decal('scorch', V(p.x, 0, p.z), UP, 4.5 * big, 0x111111);
    bus.emit('explosion', { pos: p, big });
  },
  clearDecals() { if (DEC) for (const d of Object.values(DEC)) d.clear(); },
  stats: () => ({ fumaca: smoke?.n, brilho: glow?.n, gotas: drops?.n }),
};

onFrame(dt => {
  if (!init()) return;
  // escala do tamanho em pixels: altura da tela / tan(fov/2)
  const h = G.renderer.domElement.height, sc = h / (2 * Math.tan(THREE.MathUtils.degToRad(G.camera.fov) / 2));
  const fog = G.scene.fog, light = 0.28 + 0.72 * (1 - (G.night || 0));
  for (const L of [smoke, glow, drops]) {
    L.mat.uniforms.uScale.value = sc;
    if (fog) { L.mat.uniforms.fogColor.value.copy(fog.color); L.mat.uniforms.fogDensity.value = fog.density || 0; }
    L.mat.uniforms.uLight.value = light;
    L.update(dt);
  }
  for (const d of Object.values(DEC)) d.update(dt);
});
// ao trocar a qualidade gráfica / recarregar o mundo, os objetos continuam na cena
window.__melhoriasFX = FX;
