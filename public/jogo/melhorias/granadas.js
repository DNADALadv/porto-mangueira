// =====================================================================================
// GRANADAS E KATANA (portado do jogo da Unity: ThrownGrenade.cs / PlayerWeapons.cs)
//
//  • GRANADA M67 (fragmentação) e GRANADA DE LUZ (flashbang): vão em arco, quicam no chão,
//    nas paredes e nos carros; espoleta de ~3 s (luz: 1,8 s).
//      - como arma (TAB / rodinha do mouse / números): clique esquerdo arremessa;
//      - arremesso rápido com qualquer arma: SEGURE o botão do meio do mouse (aparece a curva)
//        e SOLTE para lançar (usa a M67; se não tiver, a de luz).
//    M67: explosão com dano em área (mesma explode() do lança-foguetes).
//    Luz: clarão branco; quem estiver perto e com visão livre fica cego (polícia/bandido param
//    de atirar, civis fogem) e a sua tela fica branca se você estiver olhando + zumbido.
//  • KATANA: golpe na diagonal (a katana não entra no combo de socos: dano próprio, corta).
//  • Modelos 3D (Sketchfab, CC BY 4.0): "Granada M67" — Firewarden3D; "Flashbang grenade" —
//    knik211 (Nikolay Kudrin); "Two Katanas" — Andrewlxlxl99 (LP Cupcake).
// =====================================================================================
import { G, THREE, loadGLTF, explosionFx, sfx, playSample } from '../engine.js';
import { WEAPONS, explode, katanaPose, shoot } from '../weapons.js';
import { rayBlock, RAY_HIT } from '../world.js';
import { onFrame, floorAt, boxNormal, FX, rnd } from './fx.js';

const V3 = THREE.Vector3;
const GRAV = 16, R = 0.06; // gravidade do arremesso e raio da granada (m)

// ---------------------------------------------------------------- modelos (carregados uma vez, geometria "assada")
const ARQ = { granada: 'granada_m67', flashbang: 'flashbang', katana: 'katanas' };
const MODELO = {}; // id -> Group pronto (clonado a cada uso; geometria e material compartilhados)
function assar(id, gltf) {
  gltf.scene.updateMatrixWorld(true);
  const keep = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    // (o GLTFLoader tira o ponto dos nomes: "Blade.001" vira "Blade001" — antes nenhuma peça batia e a katana ficava invisível
    //  na mão, e a M67 aparecia em dobro, com a 2ª granada desmontada ao lado)
    if (id === 'katana' && !/^Blade\.?001/.test(o.name)) return;   // só uma das katanas (a lâmina com o cabo)
    if (id === 'granada' && /\.?001(_|$)/.test(o.name)) return;     // o arquivo traz duas granadas: fica a primeira
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    keep.push(new THREE.Mesh(geo, o.material));
  });
  if (!keep.length) return null;
  const box = new THREE.Box3(); for (const m of keep) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const c = box.getCenter(new V3()), s = box.getSize(new V3());
  let esc = 1;
  if (id === 'katana') {
    // cabo fica em -Z: a origem vai para o meio do cabo; lâmina aponta para +Z
    const cabo = new THREE.Box3();
    for (const m of keep) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) < box.min.z + s.z * 0.2) cabo.expandByPoint(new V3(p.getX(i), p.getY(i), p.getZ(i))); }
    cabo.getCenter(c); esc = 1.15;
  } else if (id === 'flashbang') esc = 0.14 / s.y; // ~14 cm de altura
  else esc = 1.25; // M67 um pouco maior que a real para aparecer na mão
  const g = new THREE.Group();
  for (const m of keep) { m.geometry.translate(-c.x, -c.y, -c.z); m.geometry.scale(esc, esc, esc); m.geometry.computeBoundingSphere(); m.castShadow = true; m.frustumCulled = true; g.add(m); }
  g.userData.bbExtra = id;
  return g;
}
const carregando = {};
function pedir(id) {
  if (MODELO[id] || carregando[id]) return;
  carregando[id] = true;
  loadGLTF('bb_' + id, `/jogo/assets/unity/armas/${ARQ[id]}.glb`).then(g => { if (g) MODELO[id] = assar(id, g); });
}
// modelo pronto (ou null enquanto baixa); usado também pelo viewmodel.js (1ª pessoa)
G.armaModelo = id => { if (!ARQ[id]) return null; pedir(id); return MODELO[id] ? MODELO[id].clone() : null; };
for (const id of Object.keys(ARQ)) setTimeout(() => pedir(id), 4000); // baixa logo depois da tela de carregamento

// ---------------------------------------------------------------- granadas voando (pool fixo)
const voando = [];
const _d = new V3(), _n = new V3(), _p = new V3(), _q = new THREE.Quaternion();
function corpoGranada(id) {
  const m = G.armaModelo(id);
  if (m) return m;
  // ainda baixando: esfera verde-oliva / cinza
  const T = corpoGranada.tmp ||= { geo: new THREE.SphereGeometry(R, 10, 8), flash: new THREE.MeshStandardMaterial({ color: 0x6a6e72, roughness: 0.6 }), m67: new THREE.MeshStandardMaterial({ color: 0x3f4a2c, roughness: 0.6 }) }; // (uma malha só para todas: antes criava geometria e material a cada arremesso e nunca liberava)
  return new THREE.Mesh(T.geo, id === 'flashbang' ? T.flash : T.m67);
}
// arremessa: origin = mão, dir = mira (normalizada). visual = granada de outro jogador (sem dano)
G.throwGrenade = (shooter, origin, dir, id, visual = false) => {
  const W = WEAPONS[id]; if (!W?.thrown || !G.scene) return;
  if (voando.length >= 12) { const v = voando.shift(); G.scene.remove(v.m); }
  const m = corpoGranada(id); m.position.copy(origin); G.scene.add(m);
  const vel = dir.clone().multiplyScalar(17).add(new V3(0, 3.2, 0));
  const pv = shooter?.vel; if (pv && isFinite(pv.x)) vel.add(_d.set(pv.x * 0.5, 0, pv.z * 0.5));
  voando.push({ id, W, m, pos: origin.clone(), vel, spin: new V3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)), t: 0, quique: 0, owner: shooter || null, visual });
  G.somExtra?.pino?.(origin);
  if (shooter === G.player) G._granadaT = G.t; // animação do arremesso (1ª e 3ª pessoa)
};
function passo(v, dt) {
  v.vel.y -= GRAV * dt;
  const L = v.vel.length() * dt;
  if (L > 1e-5) {
    _d.copy(v.vel).normalize();
    const t = rayBlock(v.pos, _d, L + R);
    if (t < L + R && RAY_HIT.b) { // parede: rebate pela normal da face
      _p.copy(v.pos).addScaledVector(_d, t);
      _n.copy(boxNormal(RAY_HIT.b, _p));
      v.vel.addScaledVector(_n, -2 * v.vel.dot(_n)).multiplyScalar(0.4);
      v.pos.copy(_p).addScaledVector(_n, R + 0.01);
      bateu(v, L / dt);
      return;
    }
  }
  v.pos.addScaledVector(v.vel, dt);
  // carros: rebate na lataria (esfera aproximada)
  for (const c of G.cars || []) {
    if (c.falling) continue;
    const dx = v.pos.x - c.pos.x, dz = v.pos.z - c.pos.z, d = Math.hypot(dx, dz), r = c.radius * 0.7;
    if (d < r && v.pos.y < (c.pos.y || 0) + 1.6 && d > 1e-3) {
      _n.set(dx / d, 0, dz / d); const vn = v.vel.dot(_n);
      if (vn < 0) { v.vel.addScaledVector(_n, -1.6 * vn); v.vel.multiplyScalar(0.6); bateu(v, -vn); }
      v.pos.x = c.pos.x + _n.x * r; v.pos.z = c.pos.z + _n.z * r;
      if (v.pos.y > (c.pos.y || 0) + 1.2 && v.vel.y < 0) { v.vel.y *= -0.3; v.pos.y = (c.pos.y || 0) + 1.6; } // caiu no teto
    }
  }
  // chão (calçada, terreno, piso de interior)
  const chao = floorAt(v.pos.x, v.pos.z, v.pos.y + 0.5) + R;
  if (v.pos.y < chao) {
    v.pos.y = chao;
    if (v.vel.y < 0) {
      const vy = -v.vel.y;
      v.vel.y = vy > 1.5 ? vy * 0.32 : 0;
      v.vel.x *= 0.62; v.vel.z *= 0.62;
      v.spin.multiplyScalar(0.6);
      if (vy > 1.5) bateu(v, vy);
    }
    if (v.vel.y === 0) { const k = Math.max(0, 1 - dt * 3.5); v.vel.x *= k; v.vel.z *= k; v.spin.multiplyScalar(k); } // rola e para
  }
}
function bateu(v, vel) {
  const now = G.t; if (now - v.quique < 0.12 || vel < 1.2) return; v.quique = now;
  G.somExtra?.quique?.(v.pos, Math.min(1, vel / 12));
}
onFrame(dt => {
  for (let i = voando.length - 1; i >= 0; i--) {
    const v = voando[i]; v.t += dt;
    const n = Math.max(1, Math.ceil(v.vel.length() * dt / 0.25)); // passos menores em alta velocidade (não atravessa parede)
    for (let k = 0; k < n; k++) passo(v, dt / n);
    v.m.position.copy(v.pos);
    _q.setFromEuler(new THREE.Euler(v.spin.x * dt, v.spin.y * dt, v.spin.z * dt)); v.m.quaternion.multiply(_q);
    if (v.t >= v.W.fuse) { voando.splice(i, 1); G.scene.remove(v.m); estourar(v); }
  }
});

// ---------------------------------------------------------------- explosões
function estourar(v) {
  const p = v.pos.clone(); p.y += 0.1;
  if (!v.W.flash) {
    if (v.visual) { explosionFx(p, 1); sfx.boom(1, p); return; }
    explode(p, v.W.radius, v.W.dmg, v.owner || G.player);
    return;
  }
  flash(v, p);
}
const _cam = new V3(), _f = new V3();
function flash(v, p) {
  G.somExtra?.flash?.(p);
  // clarão: luz forte reaproveitada + brilho
  const light = G.fxLights?.[G.fxLightI++ % G.fxLights.length];
  if (light) { light.position.copy(p).y += 0.6; light.color.setHex(0xffffff); light.intensity = 260; light.distance = 40; clearTimeout(light._t); light._t = setTimeout(() => { light.intensity = 0; light.color.setHex(0xff8a30); }, 160); }
  FX.glow({ pos: p, size: 3, endSize: 9, life: 0.22, color: 0xffffff, endColor: 0xfff4d0, alpha: 1 });
  FX.sparks(p, null, 14, 0xffffff, 8);
  FX.smoke({ pos: p, vel: new V3(0, 0.6, 0), color: 0xbdbdbd, endColor: 0xdddddd, size: 0.4, endSize: 3.2, life: 3.5, alpha: 0.5, drag: 1, lift: 0.3 });
  G.shake = Math.max(G.shake || 0, 0.2);
  if (v.visual) return;
  const rad = v.W.radius;
  // NPCs: cegos se perto e com visão livre
  for (const a of G.actors) {
    if (a.dead) continue;
    const dx = a.pos.x - p.x, dz = a.pos.z - p.z, d = Math.hypot(dx, dz); if (d > rad) continue;
    const olho = _p.set(a.pos.x, (a.pos.y || 0) + 1.6, a.pos.z), dir = _d.copy(olho).sub(p), L = dir.length(); dir.divideScalar(L || 1);
    if (rayBlock(p, dir, L) < L - 0.3) continue; // parede no meio
    cegar(a, 2 + 5 * (1 - d / rad));
  }
  // jogador local: tela branca conforme distância, se está olhando e sem parede
  const P = G.player; if (!P || P.dead) return;
  _cam.copy(G.camera.position); const to = _d.copy(p).sub(_cam), dist = to.length(); if (dist > rad * 1.3) return; to.divideScalar(dist || 1);
  const bloq = rayBlock(_cam, to, dist) < dist - 0.4;
  G.camera.getWorldDirection(_f);
  const olhando = Math.min(1, Math.max(0, (_f.dot(to) + 0.3) / 1.1)), perto = 1 - Math.min(1, dist / (rad * 1.3));
  const cego = bloq ? 0 : Math.min(1, perto * 1.4) * (0.35 + 0.65 * olhando), surdo = Math.min(1, perto * 1.3) * (bloq ? 0.5 : 1);
  if (cego > 0.02) telaBranca(cego);
  if (surdo > 0.05) G.somExtra?.zumbido?.(surdo);
}
const cegos = new Set();
function cegar(a, seg) {
  a._cegoAte = Math.max(a._cegoAte || 0, G.t + seg);
  if (a._stunAte == null) a._stayOrig = a.stay; // mesmo atordoamento do combate.js (ele devolve o "stay" no fim)
  a.stay = true; a._stunAte = Math.max(a._stunAte || 0, G.t + seg * 0.7);
  if (a.kind === 'civil') { a.state = 'flee'; a.fleeFrom = a.pos.clone(); }
  if (Math.random() < 0.5) a.say?.(['NÃO TÔ VENDO NADA!', 'MEUS OLHOS!', 'AAAH!', 'CADÊ ELE?'][Math.floor(Math.random() * 4)], 2);
  cegos.add(a);
}
onFrame(() => {
  for (const a of cegos) {
    if (a.dead || G.t > a._cegoAte) { cegos.delete(a); continue; }
    a.fireCd = Math.max(a.fireCd || 0, 0.4); // não atira enquanto estiver cego
    if (!G.combo && a._stunAte != null && G.t > a._stunAte) { a.stay = a._stayOrig; a._stunAte = null; } // sem combate.js: devolve sozinho
  }
});
// tela branca (fica toda branca e vai voltando aos poucos)
let branco = null, brancoV = 0;
function telaBranca(k) {
  if (!branco) { branco = document.createElement('div'); branco.style.cssText = 'position:fixed;inset:0;background:#fff;pointer-events:none;z-index:15;opacity:0'; document.body.appendChild(branco); }
  brancoV = Math.max(brancoV, k * 1.6); // >1 = segura o branco total por um tempo
}
onFrame((dt, raw) => {
  if (!branco || brancoV <= 0) return;
  brancoV = Math.max(0, brancoV - raw * 0.32);
  branco.style.opacity = Math.min(1, brancoV).toFixed(3);
});

// ---------------------------------------------------------------- arremesso rápido: botão do meio do mouse
// segura = mostra a curva; solta = arremessa (M67 primeiro; se não tiver, a de luz)
let mirando = false;
const N_ARCO = 40;
let arco = null;
function arcoObj() {
  if (arco) return arco;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_ARCO * 3), 3));
  arco = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe08a, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false }));
  arco.frustumCulled = false; arco.visible = false; G.scene.add(arco);
  return arco;
}
const qual = P => P.has('granada') ? 'granada' : P.has('flashbang') ? 'flashbang' : null;
const podeJogar = P => P && !P.dead && !P.swim && !P.ride && !G.shopOpen && !G.paused && !G.mapOpen && !G.interiorMenu && (!P.inCar || (!P.inCar.T?.tank && !P.inCar.heli));
function maoEDirecao(P) {
  const dir = G.camera.getWorldDirection(new V3());
  const side = new V3(-dir.z, 0, dir.x).normalize();
  const o = P.inCar ? P.inCar.pos.clone().setY((P.inCar.pos.y || 0) + 1.6).addScaledVector(side, 1.2) : P.pos.clone().setY(P.pos.y + 1.55).addScaledVector(side, 0.25).addScaledVector(new V3(dir.x, 0, dir.z).normalize(), 0.35);
  return { o, dir };
}
addEventListener('mousedown', e => {
  if (e.button !== 1 || !G.locked || !G.started) return;
  e.preventDefault();
  const P = G.player; if (!podeJogar(P)) return;
  if (!qual(P)) { G.feed?.('💣 Sem granadas — compre na <b>Armas &amp; Cia</b>', 'help'); return; }
  mirando = true;
});
addEventListener('mouseup', e => {
  if (e.button !== 1 || !mirando) return;
  mirando = false; if (arco) arco.visible = false;
  const P = G.player, id = qual(P); if (!id || !podeJogar(P)) return;
  const { o, dir } = maoEDirecao(P);
  // gasta uma granada (do pente primeiro)
  if (P.mag[id] > 0) P.mag[id]--; else P.weapons[id]--;
  if (P.weapon === id && !(P.mag[id] > 0) && P.weapons[id] > 0) P.reload?.();
  G.mp?.shot(o, dir, id);
  G.throwGrenade(P, o, dir, id);
});
addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
onFrame(() => {
  if (!mirando) return;
  const P = G.player, a = arcoObj();
  if (!podeJogar(P) || !qual(P)) { mirando = false; a.visible = false; return; }
  const { o, dir } = maoEDirecao(P), pos = a.geometry.attributes.position, arr = pos.array;
  const p = o.clone(), v = dir.multiplyScalar(17).add(new V3(0, 3.2, 0)), h = 0.045;
  let n = 0, parou = false;
  for (let i = 0; i < N_ARCO; i++) {
    if (!parou) {
      for (let k = 0; k < 2; k++) {
        v.y -= GRAV * h; const L = v.length() * h; _d.copy(v).normalize();
        if (rayBlock(p, _d, L) < L || p.y < floorAt(p.x, p.z, p.y + 0.5)) { parou = true; break; }
        p.addScaledVector(v, h);
      }
    }
    arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; n++;
  }
  pos.needsUpdate = true; a.geometry.setDrawRange(0, n); a.visible = true;
});

// ---------------------------------------------------------------- sem clarão de cano / troca automática ao acabar
const _mf = G.muzzleFlash;
G.muzzleFlash = function (pos, kind) { if (WEAPONS[kind]?.thrown) return; return _mf?.apply(this, arguments); };
onFrame(() => {
  const P = G.player; if (!P || P.dead || P.inCar) return;
  if (WEAPONS[P.weapon]?.thrown && !P.has(P.weapon) && !(P.reloading > 0)) P.switchWeapon(-1);
});

// ---------------------------------------------------------------- katana: golpe próprio (fora do combo de socos)
function golpeKatana(P) {
  const W = WEAPONS.katana;
  P.swingT = W.swing; P.aimT = 0.5;
  const dir = G.camera.getWorldDirection(new V3()); dir.y = 0; dir.normalize();
  P.yaw = Math.atan2(dir.x, dir.z); if (P.model?.root) P.model.root.rotation.y = P.yaw;
  const o = P.pos.clone().setY(P.pos.y + 1.2);
  setTimeout(() => { if (!P.dead && P.weapon === 'katana') shoot(P, o.copy(P.pos).setY(P.pos.y + 1.2), dir, 'katana'); }, 110); // o corte acerta no meio do movimento
  return W.rate;
}
onFrame(() => {
  const C = G.combo;
  if (C && !C._katana) {
    const orig = C.ataque; C._katana = true;
    C.ataque = function (P, w) { return (w ?? P?.weapon) === 'katana' ? golpeKatana(P) : orig.apply(this, arguments); };
  }
});
// som do golpe: o shoot() chama sfx.shot('katana') — tratado aqui (sem eco de tiro do som.js); sem o som extra, usa o do machado
const _shot = sfx.shot;
sfx.shot = function (kind, pos) {
  if (kind !== 'katana') return _shot.apply(this, arguments);
  if (!G.somExtra?.golpe?.(pos)) playSample('machado_golpe', { pos, vol: 0.7, rate: rnd(1.15, 1.3), wet: 0 });
};

// ---------------------------------------------------------------- 3ª pessoa: modelo na mão + animação
function naMao(m, P) {
  const id = m?.heldWeapon, holder = m?.parts?.gun; if (!holder || !ARQ[id]) return;
  let w = holder.children.find(c => c.userData.bbExtra);
  if (!w || w.userData.bbExtra !== id) { const novo = G.armaModelo(id); if (!novo) return; if (w) holder.remove(w); w = novo; holder.add(w); holder.visible = true; }
  if (id === 'katana') {
    const k = katanaPose(P?.swingT || 0);
    w.rotation.set(-1.55 + k.x, k.y, k.z);
  } else {
    w.rotation.set(0, 0, 0);
    w.visible = !(P && G.t - (G._granadaT ?? -9) < 0.45) && !(P?.reloading > 0); // na mão some no arremesso e volta com a próxima
  }
}
onFrame(dt => {
  const P = G.player;
  if (P?.model) naMao(P.model, P);
  for (const pr of G.mp?.list?.() || []) naMao(pr.model || pr.m, null);
});
window.__granadas = { voando, MODELO };
