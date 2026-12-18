// Battle Boys — PLATÔ: chão plano para lugares grandes fora da cidade (Vila Rio Seco, Nova York) em cima dos morros.
// Porte da ideia do projeto da Unity (CidadesCalm em Editor/OpenWorldSetup.Oeste.cs: o relevo fica quase plano nas cidades).
// Aqui o terreno não é mexido (outros módulos dependem dele): o platô fica na altura do ponto MAIS ALTO da área,
// com um talude de terra descendo até o morro em volta. Andar/dirigir em cima funciona pelo G.world.alturaExtra
// (o groundAt do world.js usa a maior altura). Árvores e pedras da mata que caem em cima são tiradas.
import { G, THREE } from '../engine.js';
import { terrainH } from '../world.js';
import { TEX, matChao } from './kitlugares.js';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3();

// distância (m) de um ponto até fora do retângulo (0 dentro)
const fora = (R, x, z) => { const dx = Math.max(R.x0 - x, 0, x - R.x1), dz = Math.max(R.z0 - z, 0, z - R.z1); return Math.hypot(dx, dz); };

/**
 * Cria o platô. R = { x0, z0, x1, z1 } (retângulo plano), opts: { talude: subida por metro (0.55), cor, corTalude, folga }
 * Devolve { y, R, alt(x,z), malha, raio } — alt() = altura do chão (platô/talude/terreno).
 */
export function criarPlato(R, { talude = 0.55, cor = 0xb59a72, corTalude = 0x8a7454, folga = 3, nome = 'plato' } = {}) {
  let mx = -1e9, mn = 1e9;
  for (let x = R.x0 - folga; x <= R.x1 + folga; x += 3) for (let z = R.z0 - folga; z <= R.z1 + folga; z += 3) { const h = terrainH(x, z); if (h > mx) mx = h; if (h < mn) mn = h; }
  const y = mx + 0.35, alcance = (y - mn) / talude + 6;
  const alt = (x, z) => { const d = fora(R, x, z); return d > alcance ? -1e9 : y - Math.max(0, d - folga) * talude; };
  // malha: uma grade cobrindo platô + talude; onde o talude já está abaixo do morro, o vértice afunda (some embaixo do terreno)
  const X0 = R.x0 - alcance, X1 = R.x1 + alcance, Z0 = R.z0 - alcance, Z1 = R.z1 + alcance, passo = 4;
  const nx = Math.ceil((X1 - X0) / passo), nz = Math.ceil((Z1 - Z0) / passo);
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3), cA = new THREE.Color(cor), cB = new THREE.Color(corTalude), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (X0 + X1) / 2, z = p.getZ(i) + (Z0 + Z1) / 2, t = terrainH(x, z), a = alt(x, z), d = fora(R, x, z);
    p.setXYZ(i, x, a >= t ? a : t - 0.8, z); uv.setXY(i, x / 6, z / 6);
    c.copy(cA).lerp(cB, Math.min(1, d / (folga + 4))); const n = (Math.sin(x * 0.37) * Math.cos(z * 0.29) + Math.sin(x * 0.11 + z * 0.13)) * 0.04; c.offsetHSL(0, 0, n);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  const mat = matChao({ map: TEX.grao(), vertexColors: true, roughness: 1 }, 6); mat.polygonOffset = false;
  const malha = new THREE.Mesh(g, mat); malha.name = nome; malha.receiveShadow = true; malha.userData.semLonge = true; malha.frustumCulled = true;
  G.scene.add(malha);
  (G.world.alturaExtra ||= []).push(alt);
  tirarMata((x, z) => fora(R, x, z) < alcance * 0.85);
  return { y, R, alt, malha, alcance, chao: (x, z) => Math.max(terrainH(x, z), alt(x, z)) };
}

// tira árvores/pedras instanciadas da mata (não as da cidade) de uma área
export function tirarMata(dentro) {
  const cidade = new Set((G.world?.trees || []).flatMap(t => (t.ims || []).map(([im]) => im)));
  let n = 0;
  G.scene.traverse(im => {
    if (!im.isInstancedMesh || cidade.has(im) || im.count > 20000 || im.userData.meuLugar) return;
    let mudou = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); if (_p.y > -500 && dentro(_p.x, _p.z)) { im.setMatrixAt(i, _m.makeScale(0, 0, 0).setPosition(0, -1000, 0)); mudou = true; n++; } }
    if (mudou) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere?.(); }
  });
  // colisões das pedras da mata dentro da área (chamar ANTES de pôr as colisões do lugar)
  const W = G.world; if (W?.colliders) for (const b of [...W.colliders]) if (!b.interior && !b.meu && dentro((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) { const i = W.colliders.indexOf(b); if (i >= 0) W.colliders.splice(i, 1); for (const l of W.grid.values()) { const k = l.indexOf(b); if (k >= 0) l.splice(k, 1); } }
  return n;
}

// fita de estrada que segue o chão (terreno ou platô) — usa a fita do kit com outra altura
export const alturaComPlatos = (x, z) => { let h = terrainH(x, z); for (const f of G.world?.alturaExtra || []) { const v = f(x, z); if (v > h) h = v; } return h; };
