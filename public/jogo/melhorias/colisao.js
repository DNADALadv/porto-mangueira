// COLISÃO entre corpos: jogador, pessoas, inimigos e carros não se atravessam mais.
// - jogador x pessoas: empurra o civil para o lado (como no GTA); bicho grande/chefão empurra o jogador
// - jogador x carro: o carro é uma caixa do tamanho dele (antes era só um círculo no meio do carro)
// - pessoas x pessoas e pessoas x carros parados/devagar
// (carro rápido continua atropelando: isso é do vehicles.js e do ragdoll.js)
import { G } from '../engine.js';
import { Actor } from '../actors.js';
import { collideCircle } from '../world.js';

const atravessa = a => a.dead || a.kind === 'fantasma' || a.ragdoll || a._rag;

// empurra um círculo (pos, r) para fora da caixa do carro; devolve true se encostou
function foraDoCarro(pos, r, c, y = 0) {
  if (c.falling || c.air || !c.T) return false;
  const T = c.T, hw = T.w / 2, hl = T.l / 2;
  if (y > (c.pos.y || 0) + (T.h || 1.5) - 0.2) return false; // em cima do teto
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), sx = fz, sz = -fx;
  const dx = pos.x - c.pos.x, dz = pos.z - c.pos.z;
  const lx = dx * sx + dz * sz, lz = dx * fx + dz * fz;
  if (Math.abs(lx) > hw + r || Math.abs(lz) > hl + r) return false;
  const cx = Math.max(-hw, Math.min(hw, lx)), cz = Math.max(-hl, Math.min(hl, lz));
  let ox = lx - cx, oz = lz - cz, d = Math.hypot(ox, oz), nx, nz, pen;
  if (d > 1e-4) { if (d >= r) return false; nx = ox / d; nz = oz / d; pen = r - d; }
  else { // centro dentro da caixa: sai pelo lado mais perto
    const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
    if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; pen = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = pz + r; }
  }
  pos.x += (nx * sx + nz * fx) * pen; pos.z += (nx * sz + nz * fz) * pen;
  return true;
}

// dois círculos: separa dividindo o empurrão (k = parte que cabe ao primeiro)
function separa(a, ra, b, rb, k) {
  const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), min = ra + rb;
  if (d >= min) return false;
  const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, pen = min - d;
  a.x += nx * pen * k; a.z += nz * pen * k; b.x -= nx * pen * (1 - k); b.z -= nz * pen * (1 - k);
  return true;
}

// ---------- jogador (chamado pelo player.js a cada passo) ----------
function jogador(P) {
  const r = P.radius || 0.45;
  for (const c of G.cars) if (c !== P.inCar) foraDoCarro(P.pos, r, c, P.pos.y);
  for (const a of G.actors) {
    if (atravessa(a) || Math.abs(a.pos.y - P.pos.y) > 1.6) continue;
    const ra = (a.radius || 0.45) * (a.K?.scale || 1) * 0.85;
    // civil sai da frente; inimigo comum divide; bicho grande ou chefão não se mexe
    const k = ra > 1 || a.K?.boss ? 1 : a.kind === 'civil' ? 0.25 : 0.5;
    if (separa(P.pos, r, a.pos, ra, k) && k < 1) { collideCircle(a.pos, a.radius || 0.4, 0, true); a.model.root.position.x = a.pos.x; a.model.root.position.z = a.pos.z; }
  }
  collideCircle(P.pos, r, P.pos.y + 0.05);
}

// ---------- pessoas e inimigos (depois do update de cada um) ----------
const up0 = Actor.prototype.update;
Actor.prototype.update = function (dt) {
  up0.call(this, dt);
  if (atravessa(this)) return;
  const r = (this.radius || 0.45) * (this.K?.scale || 1) * 0.85;
  let mexeu = false;
  for (const c of G.cars) if (Math.abs(c.speed || 0) < 4 && foraDoCarro(this.pos, r, c)) mexeu = true;
  for (const o of G.actors) {
    if (o === this || atravessa(o)) continue;
    const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z; if (dx * dx + dz * dz > 16) continue;
    const ro = (o.radius || 0.45) * (o.K?.scale || 1) * 0.85;
    if (separa(this.pos, r, o.pos, ro, 0.5)) { mexeu = true; o.model.root.position.x = o.pos.x; o.model.root.position.z = o.pos.z; }
  }
  if (mexeu) { collideCircle(this.pos, this.radius || 0.4, 0, true); this.model.root.position.x = this.pos.x; this.model.root.position.z = this.pos.z; }
};

G.colisao = { jogador, foraDoCarro };
