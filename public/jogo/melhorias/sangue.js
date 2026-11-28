// =====================================================================================
// SUGESTÃO 2 — SANGUE REALISTA (respingo, névoa, gotas, manchas, poças e rastro)
//
// Antes: uma bolinha vermelha por tiro, que sumia em 0,4 s.
// Agora (referências: CS2, RDR2, GTA V):
//  • névoa vermelha rápida no ponto do impacto (o "puff" do CS) — saindo PARA TRÁS da vítima,
//    na direção da bala;
//  • gotas com gravidade que viram manchas quando encostam no chão;
//  • respingo na PAREDE atrás da vítima, se houver uma a menos de 3 m;
//  • poça que cresce devagar embaixo do corpo (≈ 8 s);
//  • ferido (menos de 50% de vida) vai deixando rastro de gotas enquanto foge;
//  • atropelamento e corpo batendo em parede/chão deixam marca (com ragdoll.js);
//  • cada criatura tem o seu: zumbi = sangue escuro, alien = verde, fantasma = névoa azul,
//    esqueleto = pó de osso, robô = faísca e óleo.
//
// Configuração G.settings.sangue: 'realista' (padrão) | 'leve' | 'desligado'.
// 'leve' é bom para a live (regras de TikTok/YouTube sobre violência gráfica).
// =====================================================================================
import { G, THREE } from '../engine.js';
import { Actor } from '../actors.js';
import { rayBlock, RAY_HIT } from '../world.js';
import { FX, bus, rnd, goreLevel, boxNormal, onFrame } from './fx.js';

// cor do "sangue" de cada tipo (null = não sangra)
const BLOOD = {
  default: { c: 0x7a0a0a, mist: 0x9a1010, dec: 0x4a0505 },
  zumbi: { c: 0x3a1a0a, mist: 0x4a2a10, dec: 0x231208 },
  zumbi3d: { c: 0x3a1a0a, mist: 0x4a2a10, dec: 0x231208 },
  mortovivo: { c: 0x3a1a0a, mist: 0x4a2a10, dec: 0x231208 },
  alien: { c: 0x3aa020, mist: 0x6ad040, dec: 0x2a6a12 },
  fantasma: { c: 0x9ad8ff, mist: 0xc8ecff, dec: null, ghost: true },
  esqueleto: { c: 0xd8d0c0, mist: 0xe8e0d0, dec: null, dust: true },
};
const bloodOf = a => (a.model?.robot ? { c: 0x111111, mist: 0x333333, dec: 0x0a0a0a, robot: true } : BLOOD[a.kind] || BLOOD.default);
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- impacto
function hitDirection(a, source) {
  const hd = a._hitDir; // armas.js anota a direção exata da bala
  if (hd && G.t - hd.t < 0.05) return { dir: hd.d.clone().normalize(), point: hd.p.clone() };
  const sp = source?.pos || G.player.pos;
  const dir = new THREE.Vector3(a.pos.x - sp.x, 0, a.pos.z - sp.z);
  if (dir.lengthSq() < 1e-4) dir.set(rnd(-1, 1), 0, rnd(-1, 1));
  dir.normalize(); dir.y = rnd(-0.05, 0.15);
  const h = (a.model?.height || 1.8) * (a.model?.root?.scale?.y || 1) * rnd(0.5, 0.8);
  return { dir, point: new THREE.Vector3(a.pos.x, (a.pos.y || 0) + h, a.pos.z).addScaledVector(dir, -0.2) };
}

function spray(a, amount, source) {
  const lvl = goreLevel(); if (!lvl) return;
  const B = bloodOf(a), { dir, point } = hitDirection(a, source);
  const k = Math.min(1, amount / 60) * (lvl === 2 ? 1 : 0.35);
  if (B.robot) { FX.sparks(point, dir, 10, 0xffd080, 8); return; }
  // névoa no ponto do impacto, puxada para trás (saída da bala)
  const mistN = B.ghost ? 6 : 3 + Math.round(5 * k);
  for (let i = 0; i < mistN; i++) FX.smoke({ pos: point.clone().addScaledVector(dir, rnd(0, 0.4)), vel: dir.clone().multiplyScalar(rnd(1, 4)).add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.2, 0.8), rnd(-0.6, 0.6))), color: B.mist, size: rnd(0.25, 0.5), endSize: rnd(0.8, 1.4), life: rnd(0.25, 0.5), alpha: B.ghost ? 0.5 : 0.85, drag: 5 });
  if (B.ghost || B.dust) return;
  // gotas
  const n = Math.round((6 + 22 * k) * (lvl === 2 ? 1 : 0.4));
  let stains = 0;
  for (let i = 0; i < n; i++) {
    const v = dir.clone().multiplyScalar(rnd(1.5, 6)).add(new THREE.Vector3(rnd(-1.4, 1.4), rnd(0, 2.5), rnd(-1.4, 1.4)));
    FX.drop({ pos: point.clone(), vel: v, color: B.c, size: rnd(0.025, 0.06), life: 3, gravity: 13, drag: 0.4,
      onGround: lvl === 2 && B.dec && stains++ < 4 ? (x, z) => FX.decal('splat', new THREE.Vector3(x, 0, z), UP, rnd(0.18, 0.45), B.dec) : null });
  }
  // parede atrás da vítima?
  if (lvl === 2 && B.dec && amount > 15) {
    const t = rayBlock(point, dir, 3);
    if (t < 3 && RAY_HIT.b) {
      const p = point.clone().addScaledVector(dir, t), nrm = boxNormal(RAY_HIT.b, p);
      FX.decal('splat', p, nrm, rnd(0.5, 1.1) * (0.6 + k), B.dec, { rot: Math.atan2(dir.y - 0.6, 1) });
    }
  }
}

// ---------------------------------------------------------------- liga no Actor
const _damage = Actor.prototype.damage;
Actor.prototype.damage = function (amount, source) {
  const wasDead = this.dead;
  _damage.call(this, amount, source);
  if (wasDead) return;
  if (amount > 0.5) spray(this, amount, source);
  if (!wasDead && this.dead) onDeath(this);
};

function onDeath(a) {
  const lvl = goreLevel(), B = bloodOf(a);
  if (lvl < 2 || !B.dec) return;
  // a poça aparece quando o corpo para de se mexer (ragdoll) e cresce devagar
  a._poolPending = 0.6;
}

// rastro de quem está ferido + poça embaixo do corpo (roda por quadro, independe da ordem dos módulos)
const TRAIL = new WeakMap();
onFrame(dt => {
  if (goreLevel() < 2) return;
  for (const a of G.actors) {
    const B = bloodOf(a); if (!B.dec || B.ghost) continue;
    if (a._poolPending > 0) {
      const resting = !a.rag || (a.rag.ground && Math.hypot(a.rag.v.x, a.rag.v.z) < 0.4);
      if (resting && (a._poolPending -= dt) <= 0) {
        a._poolPending = 0;
        const big = (a.K.scale || 1) * (a.model.biped ? 1 : 1.3);
        FX.decal('pool', new THREE.Vector3(a.pos.x + rnd(-0.2, 0.2), 0, a.pos.z + rnd(-0.2, 0.2)), UP, 0.3, B.dec, { growTo: rnd(1.5, 2.3) * big, growTime: rnd(6, 10) });
      }
    }
    if (!a.dead && a.hp < a.maxHp * 0.5) {
      const last = TRAIL.get(a);
      if (!last || Math.hypot(a.pos.x - last.x, a.pos.z - last.z) > rnd(0.7, 1.4)) {
        TRAIL.set(a, { x: a.pos.x, z: a.pos.z });
        if (last) FX.decal('splat', new THREE.Vector3(a.pos.x + rnd(-0.25, 0.25), 0, a.pos.z + rnd(-0.25, 0.25)), UP, rnd(0.08, 0.22), B.dec);
      }
    }
  }
});

// corpo voando/batendo (ragdoll.js)
bus.on('ragImpact', e => {
  const lvl = goreLevel(); if (lvl < 2 || e.speed < 6) return;
  const B = bloodOf(e.actor); if (!B.dec || B.ghost) return;
  FX.decal('splat', e.pos, e.normal, Math.min(1.6, 0.4 + e.speed * 0.07), B.dec);
});
bus.on('runOver', e => {
  const lvl = goreLevel(); if (!lvl) return;
  const B = bloodOf(e.actor); if (B.robot) { FX.sparks(e.actor.pos.clone().setY(1), null, 14); return; }
  const p = e.actor.pos.clone().setY(1);
  for (let i = 0; i < (lvl === 2 ? 4 : 1); i++) FX.smoke({ pos: p, vel: new THREE.Vector3(rnd(-2, 2), rnd(0, 2), rnd(-2, 2)), color: B.mist, size: 0.4, endSize: 1.2, life: 0.4, alpha: 0.8, drag: 5 });
});

export const Sangue = { spray };
