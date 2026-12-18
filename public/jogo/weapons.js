// Armas: soco, pistola, escopeta, metralhadora, lança-foguetes, minigun e canhão do tanque.
import { G, THREE, rand, sfx, explosionFx, sparks, tracer, spawnParticle, clamp } from './engine.js';
import { rayBlock, blastProps, RAY_HIT, terrainH } from './world.js';
let ROCKET_GEO = null, ROCKET_MAT = null; // [battle] foguete: malha única

export const WEAPONS = {
  soco:         { name: 'Soco', icon: '👊', dmg: 18, rate: 0.42, range: 2.4, melee: true },
  machado:      { name: 'Machado', icon: '🪓', dmg: 55, rate: 0.62, range: 2.9, melee: true, swing: 0.4 },
  pistola:      { name: 'Pistola', icon: '🔫', head: 3, dmg: 30, rate: 0.26, range: 90, spread: 0.012, mag: 12, reload: 1.2 },
  smg:          { name: 'Submetralhadora', icon: '🔫', dmg: 15, rate: 0.075, range: 70, spread: 0.035, mag: 30, reload: 1.6, recoil: 0.007, kick: 0.3 },
  escopeta:     { name: 'Escopeta', icon: '💥', head: 1.6, dmg: 17, pellets: 8, rate: 0.85, range: 45, spread: 0.075, mag: 6, reload: 2.2 },
  metralhadora: { name: 'Fuzil AK', icon: '🔫', dmg: 18, rate: 0.1, range: 95, spread: 0.03, mag: 30, reload: 2 },
  sniper:       { name: 'Fuzil de Precisão', icon: '🎯', head: 4, dmg: 140, rate: 1.25, range: 400, spread: 0.002, mag: 5, reload: 2.6, recoil: 0.07, kick: 1.2 },
  lanca:        { name: 'Lança-foguetes', icon: '🚀', rocket: true, rate: 1.1, dmg: 280, radius: 8, mag: 1, reload: 2.2 },
  minigun:      { name: 'Minigun', icon: '⚙️', dmg: 16, rate: 0.032, range: 95, spread: 0.05, mag: 200, reload: 3 },
  canhao:       { name: 'Canhão', icon: '💣', rocket: true, rate: 1.3, dmg: 420, radius: 11, speed: 80 },
  // [granadas] katana (corpo a corpo, golpe na diagonal) e granadas de arremesso (melhorias/granadas.js)
  katana:       { name: 'Katana', icon: '🗡️', dmg: 75, rate: 0.5, range: 3.1, melee: true, swing: 0.36 },
  granada:      { name: 'Granada M67', icon: '💣', thrown: true, dmg: 230, radius: 7.5, fuse: 3, rate: 0.9, mag: 1, reload: 0.45, kick: 0, recoil: 0 },
  flashbang:    { name: 'Granada de Luz', icon: '✨', thrown: true, flash: true, dmg: 0, radius: 16, fuse: 1.8, rate: 0.9, mag: 1, reload: 0.45, kick: 0, recoil: 0 },
  // [armas2] armas que faltavam do jogo da Unity (modelos/sons/3ª pessoa em melhorias/armas2.js). "som" = som de reserva/eco
  m4:           { name: 'Fuzil M4', icon: '🔫', dmg: 21, rate: 0.085, range: 110, spread: 0.022, mag: 30, reload: 2.1, recoil: 0.008, kick: 0.4 },
  scorpion:     { name: 'Scorpion Evo 3', icon: '🔫', dmg: 14, rate: 0.06, range: 70, spread: 0.036, mag: 30, reload: 1.8, recoil: 0.006, kick: 0.28, som: 'smg' },
  magnum:       { name: 'Revólver Magnum', icon: '🔫', head: 3.2, dmg: 62, rate: 0.55, range: 100, spread: 0.008, mag: 6, reload: 3.2, recoil: 0.05, kick: 1.1 },
  cal50:        { name: 'Fuzil Calibre .50', icon: '🎯', head: 5, dmg: 260, rate: 1.6, range: 520, spread: 0.0015, mag: 5, reload: 3, recoil: 0.11, kick: 1.5, luneta: 18 },
  carabina:     { name: 'Carabina com Luneta', icon: '🎯', head: 3, dmg: 48, rate: 0.32, range: 220, spread: 0.006, mag: 10, reload: 2.2, recoil: 0.025, kick: 0.7, luneta: 30 },
  faca:         { name: 'Faca de Combate', icon: '🔪', dmg: 45, rate: 0.38, range: 2.3, melee: true, swing: 0.3, som: 'machado' },
  dual:         { name: 'SMGs Duplas', icon: '🔫', dmg: 13, rate: 0.05, range: 60, spread: 0.05, mag: 60, reload: 2.4, recoil: 0.006, kick: 0.25, som: 'smg' },
  // [armas2] metralhadora montada na lancha (não aparece na roda de armas; munição infinita)
  barco_mg:     { name: 'Metralhadora do Barco', icon: '🚤', dmg: 34, rate: 0.085, range: 450, spread: 0.012, recoil: 0.004 },
};
// (as armas novas ficam no fim: os números 1-9/0 continuam escolhendo as mesmas armas de antes)
export const WEAPON_ORDER = ['soco', 'machado', 'pistola', 'smg', 'escopeta', 'metralhadora', 'sniper', 'lanca', 'minigun', 'katana', 'granada', 'flashbang', 'm4', 'scorpion', 'magnum', 'cal50', 'carabina', 'faca', 'dual'];
// golpe de katana: levanta no ombro direito e corta na diagonal até a esquerda (t = tempo que falta do golpe)
export function katanaPose(t) {
  if (!(t > 0)) return { x: 0, y: 0, z: 0 };
  const u = 1 - t / 0.36, e = u < 0.25 ? u / 0.25 : u < 0.6 ? 1 - (u - 0.25) / 0.35 * 2 : -1 + (u - 0.6) / 0.4;
  return { x: (e > 0 ? -0.9 : -1.3) * e - 0.3 * Math.sin(u * Math.PI), y: 0.7 * e, z: 0.5 * e };
}

// golpe de machado em 3 fases: levanta acima da cabeça, desce com força, volta para a guarda
export const AXE_REST = -1.55, AXE_UP = -3.3, AXE_DOWN = -0.55;
export function axeAngle(t) {
  if (!(t > 0)) return AXE_REST; const u = 1 - t / 0.4;
  if (u < 0.3) return AXE_REST + (AXE_UP - AXE_REST) * (u / 0.3);
  if (u < 0.6) return AXE_UP + (AXE_DOWN - AXE_UP) * ((u - 0.3) / 0.3);
  return AXE_DOWN + (AXE_REST - AXE_DOWN) * ((u - 0.6) / 0.4);
}
const tmp = new THREE.Vector3();
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc;
  if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t > 0 ? t : Infinity;
}

// [combate] gente = cápsula em pé (pé até o alto da cabeça); antes era uma esfera de quase 2 m de diâmetro no quadril:
// tiro passando 90 cm ao lado contava, e a esfera do corpo "engolia" a da cabeça (tiro na cabeça de frente quase nunca valia)
function rayCapsule(o, d, x, y0, y1, z, r) {
  const px = o.x - x, pz = o.z - z, hh = d.x * d.x + d.z * d.z;
  if (hh < 1e-8) { if (px * px + pz * pz > r * r || Math.abs(d.y) < 1e-6) return Infinity; const t = ((d.y < 0 ? y1 : y0) - o.y) / d.y; return t > 0 ? t : Infinity; }
  const tc = -(px * d.x + pz * d.z) / hh, cx = px + tc * d.x, cz = pz + tc * d.z, h2 = cx * cx + cz * cz;
  if (h2 > r * r) return Infinity;
  const half = Math.sqrt((r * r - h2) / hh), tin = tc - half, tout = tc + half;
  if (tout <= 0) return Infinity;
  // parte do trecho dentro do cilindro que fica entre o pé e a cabeça
  let a0 = Math.max(tin, 0), a1 = tout;
  if (Math.abs(d.y) > 1e-6) { let s0 = (y0 - o.y) / d.y, s1 = (y1 - o.y) / d.y; if (s0 > s1) { const k = s0; s0 = s1; s1 = k; } a0 = Math.max(a0, s0); a1 = Math.min(a1, s1); }
  else if (o.y < y0 || o.y > y1) return Infinity;
  return a0 <= a1 && a1 > 0 ? Math.max(a0, 1e-3) : Infinity;
}
// distância até acertar o ator (Infinity = errou) — usada pelo tiro e pela mira do jogador (player.aimPoint)
export function rayActor(o, d, a) {
  const sc = a.K.scale || 1;
  if (a.model?.biped) { const sy = sc * (a.model.root?.scale?.y || 1), y = a.pos.y || 0; return rayCapsule(o, d, a.pos.x, y + 0.05, y + a.model.height * sy, a.pos.z, (a.radius + 0.1) * Math.max(1, sc * 0.8)); }
  return raySphere(o, d, tmp.set(a.pos.x, (a.pos.y || 0) + a.model.height * 0.5 * sc, a.pos.z), (a.radius + 0.35) * Math.max(1, sc * 0.8));
}

// dispara uma arma; shooter = G.player ou um Actor
export function shoot(shooter, origin, dir, weaponId) {
  const W = WEAPONS[weaponId]; if (!W) return;
  const isPlayer = shooter === G.player;
  if (isPlayer) G.mp?.shot(origin, dir, weaponId);
  if (W.thrown) { G.throwGrenade?.(shooter, origin, dir, weaponId); return; } // [granadas] arremesso em arco (melhorias/granadas.js)
  const dp = Math.hypot(origin.x - G.player.pos.x, origin.z - G.player.pos.z);
  // tiros de NPC só fazem barulho perto do jogador (antes, tiroteios a 160 m pareciam tiro "do nada")
  if (isPlayer || dp < 90) sfx.shot(W.som || weaponId, isPlayer ? null : origin); /* [armas2] W.som: arma nova usa o som (e o eco) de uma parecida */
  // os pedestres por perto saem correndo
  for (const a of G.actors) if (a.kind === 'civil' && !a.dead && Math.hypot(a.pos.x - origin.x, a.pos.z - origin.z) < 30) { a.state = 'flee'; a.fleeFrom = origin.clone(); }
  if (W.melee) {
    for (const a of G.actors) {
      if (a === shooter || a.dead) continue;
      tmp.set(a.pos.x - origin.x, 0, a.pos.z - origin.z);
      if (tmp.length() < W.range + a.radius && tmp.normalize().dot(new THREE.Vector3(dir.x, 0, dir.z).normalize()) > 0.4) { a.damage(W.dmg, shooter); if (weaponId === 'machado') { sfx.axeHit(true, a.pos); spawnParticle({ pos: a.pos.clone().setY(1.3), vel: new THREE.Vector3(rand(-2, 2), rand(1, 3), rand(-2, 2)), color: 0x9a0d0d, size: 0.2, life: 0.5, gravity: 12 }); } else if (weaponId === 'katana' || weaponId === 'faca') { G.somExtra?.corte?.(a.pos) || sfx.axeHit(true, a.pos); a._hitDir = { d: new THREE.Vector3(dir.x, 0.2, dir.z), p: a.pos.clone().setY(1.3), t: G.t, head: false }; for (let k = 0; k < 4; k++) spawnParticle({ pos: a.pos.clone().setY(1.3), vel: new THREE.Vector3(rand(-2, 2), rand(1, 3), rand(-2, 2)), color: 0x9a0d0d, size: 0.15, life: 0.5, gravity: 12 }); if (isPlayer) G.onHitMarker?.(); } else sfx.hit(); }
    }
    if (isPlayer) for (const pr of G.mp?.list() || []) {
      tmp.set(pr.pos.x - origin.x, 0, pr.pos.z - origin.z);
      if (!pr.dead && Math.abs(pr.pos.y - origin.y) < 2.5 && tmp.length() < W.range + 0.6 && tmp.normalize().dot(new THREE.Vector3(dir.x, 0, dir.z).normalize()) > 0.4) { G.mp.hit(pr, W.dmg * 0.6, weaponId); sfx.hit(); G.onHitMarker?.(); }
    }
    // machado também acerta carro (amassa)
    if (weaponId === 'machado') for (const c of G.cars || []) { if (Math.hypot(c.pos.x - origin.x, c.pos.z - origin.z) < W.range + 1.6) { c.damage?.(W.dmg * 0.6, shooter); sfx.axeHit(false, c.pos); break; } }
    return;
  }
  spawnParticle({ pos: origin.clone().addScaledVector(dir, 0.8), color: 0xfff1a0, size: 0.25, life: 0.05 });
  if (W.rocket) {
    const m = new THREE.Mesh(ROCKET_GEO ||= new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6), ROCKET_MAT ||= new THREE.MeshBasicMaterial({ color: 0x556b2f })); /* [battle] compartilhados */
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    m.position.copy(origin); G.scene.add(m);
    G.projectiles.push({ m, pos: origin.clone(), vel: dir.clone().multiplyScalar(W.speed || 60), owner: shooter, W, life: 4 });
    return;
  }
  const s = isPlayer && W._tiro != null ? W._tiro : (W.spread || 0); if (isPlayer) W._tiro = null; // [combate] espalhamento só deste tiro (armas.js)
  for (let p = 0; p < (W.pellets || 1); p++) {
    const d = dir.clone();
    d.x += rand(-s, s); d.y += rand(-s, s) * 0.6; d.z += rand(-s, s); d.normalize();
    let best = rayBlock(origin, d, W.range), hitObj = null; const hitB = RAY_HIT.b;
    if (d.y < 0) { const tg = (terrainH(origin.x, origin.z) - origin.y) / d.y; if (tg > 0 && tg < best) best = tg; } /* chão no terreno de onde saiu o tiro (antes y=0 fixo) */
    for (const a of G.actors) {
      if (a === shooter || a.dead) continue;
      const t = rayActor(origin, d, a); /* altura relativa ao pé (morro/telhado) */
      if (t < best) { best = t; hitObj = a; }
    }
    for (const c of G.cars) {
      if (c === G.player.inCar && isPlayer) continue;
      const t = raySphere(origin, d, tmp.set(c.pos.x, (c.pos.y || 0) + (c.y || 0) + 0.9, c.pos.z), c.radius * 0.75);
      if (t < best) { best = t; hitObj = c; }
    }
    if (isPlayer) for (const pr of G.mp?.list() || []) {
      if (pr.dead) continue;
      const t = raySphere(origin, d, tmp.set(pr.pos.x, pr.pos.y + (pr.veh ? 1 : 1.1), pr.pos.z), pr.veh ? 1.6 : 0.6);
      if (t < best) { best = t; hitObj = { peer: pr }; }
    }
    if (!isPlayer) {
      const P = G.player; const target = P.inCar ? P.inCar : P;
      const t = raySphere(origin, d, tmp.set(target.pos.x, (target.pos.y || 0) + (P.inCar ? 1 : 1.3), target.pos.z), P.inCar ? P.inCar.radius * 0.75 : 0.7);
      if (t < best) { best = t; hitObj = target; }
    }
    const end = origin.clone().addScaledVector(d, Math.min(best, W.range));
    // [melhorias] tiro na cabeça: confere a esfera da cabeça de quem foi atingido
    let head = false;
    if (hitObj && hitObj.K && hitObj.model?.biped) {
      const sc = (hitObj.K.scale || 1) * (hitObj.model.root?.scale?.y || 1), hy = (hitObj.pos.y || 0) + hitObj.model.height * sc * 0.9;
      head = raySphere(origin, d, tmp.set(hitObj.pos.x, hy, hitObj.pos.z), 0.27 * sc) < best + (hitObj.radius + 0.1) * 2;
    }
    // [melhorias] dano cai com a distância (como no CS) e multiplica na cabeça
    const falloff = W.rocket || W.melee ? 1 : Math.max(0.6, 1 - Math.pow(Math.min(best, W.range) / W.range, 2) * 0.4);
    const dmg = W.dmg * falloff * (head ? (W.head ?? 2.5) : 1);
    if (hitObj && hitObj.K) hitObj._hitDir = { d: d.clone(), p: end.clone(), t: G.t, head };
    G.onBulletImpact?.({ origin: origin.clone(), end: end.clone(), dir: d.clone(), hit: hitObj, block: hitObj ? null : hitB, dist: best, range: W.range, weaponId, shooter, isPlayer, head });
    if (head && isPlayer) G.onHeadshot?.(hitObj);
    if (isPlayer || Math.random() < 0.6) tracer(origin.clone().addScaledVector(d, 0.6), end);
    if (hitObj?.peer) { G.mp.hit(hitObj.peer, W.dmg * 0.55, weaponId); sfx.hit(); G.onHitMarker?.(); sparks(end, 0xff4040, 4); }
    else if (hitObj) {
      if (hitObj === G.player) G.player.damage(W.dmg * (W.rate < 0.13 ? 0.4 : 0.55), shooter); // [combate] NPC com arma automática atira em rajada: cada bala dói menos
      else { hitObj.damage(hitObj.K ? dmg : W.dmg * falloff, shooter); if (isPlayer) { sfx.hit(); G.onHitMarker?.(); } }
      if (hitObj.T) sparks(end, 0xffe08a, 5);
    } else if (best < W.range) { sparks(end, 0xcccccc, 3); if (hitB?.shop && end.y < 4 && end.y > 0.4) G.shatter?.(end, d); }
  }
}

// explosão com dano em área
export function explode(pos, radius, dmg, source) {
  explosionFx(pos, clamp(radius / 7, 0.8, 2));
  const dp = Math.hypot(pos.x - G.player.pos.x, pos.z - G.player.pos.z);
  G._explosaoDireta = true; try { sfx.boom(1, pos); } finally { G._explosaoDireta = false; } // [fisica] o evento 'blast' sai marcado com direto: true
  G.destruicao?.explosao(pos, radius * 0.4); G.fisica?.explosao(pos, 1, radius * 1.5); // [fisica] raio real da arma (quem escuta 'blast' deve ignorar b.direto)
  G.shake = Math.max(G.shake, clamp(1.6 - dp / 40, 0, 1.4));
  for (const a of G.actors) {
    if (a.dead) continue; const d = Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z);
    if (d < radius + a.radius) a.damage(dmg * (1 - d / (radius + a.radius + 1)), source);
  }
  for (const c of G.cars) {
    if (c.wreck || c.falling) continue; const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
    if (d < radius + c.radius) c.damage(dmg * 1.3 * (1 - d / (radius + c.radius + 1)), source);
  }
  const P = G.player; const pp = P.inCar ? P.inCar.pos : P.pos; const d = Math.hypot(pp.x - pos.x, pp.z - pos.z);
  if (!P.inCar && d < radius + 0.5) P.damage(dmg * 0.35 * (1 - d / (radius + 1)), source);
  blastProps(pos, radius * 1.1);
  if (source === G.player) for (const pr of G.mp?.list() || []) { const dd = Math.hypot(pr.pos.x - pos.x, pr.pos.z - pos.z); if (!pr.dead && dd < radius + 0.5) G.mp.hit(pr, dmg * 0.35 * (1 - dd / (radius + 1)), 'explosao'); }
  // explosão não dá mais estrela (só matar pedestres em sequência, policial ou assalto)
}

// tiro de outro jogador (online): só o efeito (som, rastro, faísca, explosão do foguete); o dano vem pela rede
export function fxShot(o, d, weaponId) {
  const W = WEAPONS[weaponId]; if (!W) return;
  const origin = new THREE.Vector3(o.x, o.y, o.z), dir = new THREE.Vector3(d.x, d.y, d.z).normalize();
  if (W.thrown) { G.throwGrenade?.(null, origin, dir, weaponId, true); return; } // [granadas] granada de outro jogador: só o efeito (o dano vem pela rede)
  if (Math.hypot(origin.x - G.player.pos.x, origin.z - G.player.pos.z) < 160) sfx.shot(W.som || weaponId, origin);
  if (W.melee) return;
  spawnParticle({ pos: origin.clone().addScaledVector(dir, 0.8), color: 0xfff1a0, size: 0.25, life: 0.05 });
  let t = rayBlock(origin, dir, W.range || 200); if (!isFinite(t)) t = W.range || 200;
  if (dir.y < 0) t = Math.min(t, -origin.y / dir.y);
  const end = origin.clone().addScaledVector(dir, t);
  if (W.rocket) { setTimeout(() => { explosionFx(end, 1.2); sfx.boom(1, end); }, Math.min(3000, t / (W.speed || 60) * 1000)); return; }
  for (let p = 0; p < Math.min(3, W.pellets || 1); p++) tracer(origin.clone().addScaledVector(dir, 0.6), end);
  sparks(end, 0xcccccc, 3);
}

export function updateProjectiles(dt) {
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const p = G.projectiles[i]; p.life -= dt;
    const stepLen = p.vel.length() * dt, dir = p.vel.clone().normalize();
    let hit = rayBlock(p.pos, dir, stepLen) < stepLen || p.pos.y < terrainH(p.pos.x, p.pos.z) + 0.2 || p.life <= 0; /* explode no terreno (morro), não só em y=0 */
    if (!hit) for (const a of G.actors) if (!a.dead && a !== p.owner && Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < a.radius + 0.6 && p.pos.y < (a.pos.y || 0) + a.model.height * (a.K.scale || 1) + 0.5 && p.pos.y > (a.pos.y || 0) - 0.5) { hit = true; break; }
    if (!hit) for (const c of G.cars) if (!c.falling && !(c === G.player.inCar && p.owner === G.player) && Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) < c.radius * 0.8 && p.pos.y < (c.pos.y || 0) + 2.5 && p.pos.y > (c.pos.y || 0) - 0.5) { hit = true; break; }
    if (!hit && p.owner !== G.player && !G.player.inCar && !G.player.dead) { const P = G.player; if (Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z) < 0.9 && p.pos.y > P.pos.y - 0.3 && p.pos.y < P.pos.y + 2.1) hit = true; } // [combate] foguete de NPC acerta o jogador a pé (antes passava direto)
    if (hit) { explode(p.pos.clone(), p.W.radius, p.W.dmg, p.owner); G.scene.remove(p.m); G.projectiles.splice(i, 1); continue; }
    p.pos.addScaledVector(p.vel, dt); p.vel.y -= 2 * dt;
    p.m.position.copy(p.pos);
    spawnParticle({ pos: p.pos.clone(), vel: new THREE.Vector3(rand(-.3, .3), rand(0, .5), rand(-.3, .3)), color: 0xaaaaaa, size: 0.3, life: 0.6, grow: 2, emissive: false });
    spawnParticle({ pos: p.pos.clone(), color: 0xffa040, size: 0.2, life: 0.08 });
  }
}
