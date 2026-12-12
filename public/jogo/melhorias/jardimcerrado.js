// Battle Boys — JARDIM CERRADO + AÇUDE (do projeto da Unity). No planalto a NOROESTE, logo ao norte da fazenda:
// pedaço de cerrado com árvores tortas de casca grossa, IPÊS amarelos e roxos floridos, cupinzeiros de terra vermelha,
// uma chácara com varanda e trapiche, e um AÇUDE (represa de terra) com água de verdade — dá para entrar com a água
// pela cintura. Na margem mora o dragão-barbudo (melhorias/barbudo.js).
// Estrada de terra sai da fazenda (z≈-322) e sobe até a chácara. Área no SEM_MATA do world.js: x -1030..-925, z -322..-195.
// Console: G.cerrado.ir() • G.cerrado.acude()
import { G, THREE, makeLabel } from '../engine.js';
import { terrainH, addCollider } from '../world.js';
import { onFrame } from './fx.js';
import { Kit, mat, TEX, fita, matChao, placa, semente, leve, quandoIniciar, porDistancia, avisarMontado, irPara } from './kitlugares.js';

export const ACUDE = { x: -985, z: -250, R: 20, nivel: null };
export const CERRADO = { x0: -1030, x1: -925, z0: -322, z1: -195, chacara: { x: -948, z: -222 } };

// nível da água: 75% do fundo fica alagado; a represa fecha onde a borda é mais baixa
function nivelAgua() {
  const hs = []; for (let r = 0; r <= ACUDE.R; r += 2.5) for (let a = 0; a < 6.28; a += 0.3) hs.push(terrainH(ACUDE.x + Math.cos(a) * r, ACUDE.z + Math.sin(a) * r));
  hs.sort((a, b) => a - b); return hs[Math.floor(hs.length * 0.75)] + 0.05;
}
export function naAgua(x, z) { return ACUDE.nivel != null && Math.hypot(x - ACUDE.x, z - ACUDE.z) < ACUDE.R && terrainH(x, z) < ACUDE.nivel; }

let aguaMat = null;
function montar() {
  const L = ACUDE.nivel = nivelAgua(), rnd = semente(1977);
  const raiz = new THREE.Group(); raiz.name = 'jardim_cerrado'; G.scene.add(raiz);
  const kit = new Kit(), chao = new Kit();
  const M = {
    terra: mat({ color: 0x9b6a45, map: TEX.grao(), roughness: 1, tile: 3 }), cupim: mat({ color: 0xa4552e, map: TEX.grao(), roughness: 1, tile: 1.5, flatShading: true }),
    casca: mat({ color: 0x5a4030, roughness: 1, flatShading: true }), folha: mat({ vertexColors: true, roughness: 0.9, flatShading: true }),
    reboco: mat({ map: TEX.reboco(), color: 0xf3e6c8, tile: 2 }), telha: mat({ map: TEX.telha(), roughness: 0.85, tile: 2 }), madeira: mat({ map: TEX.madeira(), roughness: 0.85, tile: 2 }),
    escuro: mat({ color: 0x2b2118 }), arame: mat({ color: 0x6d6a66, metalness: 0.6, roughness: 0.5 }),
    estrada: matChao({ map: TEX.grao(), color: 0xa27650 }, 3),
  };
  // ---- AÇUDE: água, represa de terra onde a borda é baixa, chão raso para andar dentro
  aguaMat = new THREE.MeshStandardMaterial({ color: 0x3f6f62, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.86 });
  const agua = new THREE.Mesh(new THREE.CircleGeometry(ACUDE.R + 0.6, 48).rotateX(-Math.PI / 2), aguaMat); agua.position.set(ACUDE.x, L, ACUDE.z); agua.receiveShadow = true; agua.name = 'acude_agua'; raiz.add(agua);
  const segs = 48; let represa = 0;
  for (let k = 0; k < segs; k++) {
    const a = k / segs * Math.PI * 2, x = ACUDE.x + Math.cos(a) * (ACUDE.R + 1.5), z = ACUDE.z + Math.sin(a) * (ACUDE.R + 1.5), h = terrainH(x, z);
    if (h > L + 0.35) continue;
    const topo = L + 0.6, alt = topo - (h - 0.6), comp = 2 * Math.PI * (ACUDE.R + 1.5) / segs * 1.25;
    const g = new THREE.CylinderGeometry(1.6, 3.2, alt, 4, 1).rotateY(Math.PI / 4); g.scale(1, 1, comp / 4.5); // talude (trapézio): grosso no pé, estreito em cima
    kit.geo(g, M.terra, x, h - 0.6 + alt / 2, z, -a); // comprido ao longo da borda
    G.world.platforms.push({ x0: x - 1.5, x1: x + 1.5, z0: z - 1.5, z1: z + 1.5, h: topo });
    represa++;
  }
  const rr = ACUDE.R * 0.92; for (const [hx, hz] of [[0.924 * rr, 0.383 * rr], [0.383 * rr, 0.924 * rr], [0.653 * rr, 0.653 * rr]]) G.world.platforms.push({ x0: ACUDE.x - hx, x1: ACUDE.x + hx, z0: ACUDE.z - hz, z1: ACUDE.z + hz, h: L - 0.85, acude: true });
  // taboas na beira
  if (!leve()) for (let k = 0; k < 60; k++) { const a = rnd() * 6.283, r = ACUDE.R * (0.75 + rnd() * 0.3), x = ACUDE.x + Math.cos(a) * r, z = ACUDE.z + Math.sin(a) * r, h = terrainH(x, z); if (h > L + 0.4 || h < L - 0.9) continue; kit.geo(new THREE.ConeGeometry(0.06, 1.6 + rnd(), 3), M.folha, x, h + 0.8, z, rnd() * 6, (rnd() - 0.5) * 0.3, 0, 0x6b8a3a); }
  // ---- CHÁCARA: casa com varanda, cerca de arame, trapiche até a água
  const C = CERRADO.chacara, yc = Math.max(terrainH(C.x - 5, C.z - 4), terrainH(C.x + 5, C.z - 4), terrainH(C.x - 5, C.z + 4), terrainH(C.x + 5, C.z + 4)) + 0.2;
  kit.coluna(10.4, 8.4, yc - 1.5, yc, M.terra, C.x, C.z);
  kit.coluna(10, 6, yc, yc + 3, M.reboco, C.x, C.z + 1);
  kit.geo(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-5.8, 0), new THREE.Vector2(5.8, 0), new THREE.Vector2(0, 2.2)]), { depth: 9.4, bevelEnabled: false }).translate(0, 0, -4.7), M.telha, C.x, yc + 3, C.z);
  for (const x of [-4.6, -1.5, 1.5, 4.6]) kit.caixa(0.22, 3, 0.22, M.madeira, C.x + x, yc + 1.5, C.z - 3.8);
  kit.caixa(1, 2.1, 0.08, M.escuro, C.x, yc + 1.05, C.z - 2.02); kit.caixa(1.2, 1, 0.08, M.escuro, C.x - 3, yc + 1.6, C.z - 2.02); kit.caixa(1.2, 1, 0.08, M.escuro, C.x + 3, yc + 1.6, C.z - 2.02);
  addCollider({ x0: C.x - 5, x1: C.x + 5, z0: C.z - 2, z1: C.z + 4, h: yc + 4.5 });
  G.world.platforms.push({ x0: C.x - 5.2, x1: C.x + 5.2, z0: C.z - 4.2, z1: C.z + 4.2, h: yc }); // piso da varanda
  // trapiche: da margem mais perto da chácara até 8 m dentro do açude
  const ang = Math.atan2(C.z - ACUDE.z, C.x - ACUDE.x), tx0 = ACUDE.x + Math.cos(ang) * (ACUDE.R - 9), tz0 = ACUDE.z + Math.sin(ang) * (ACUDE.R - 9), tx1 = ACUDE.x + Math.cos(ang) * (ACUDE.R + 2), tz1 = ACUDE.z + Math.sin(ang) * (ACUDE.R + 2);
  { const cx = (tx0 + tx1) / 2, cz = (tz0 + tz1) / 2, comp = Math.hypot(tx1 - tx0, tz1 - tz0), ry = Math.atan2(tx1 - tx0, tz1 - tz0);
    kit.caixa(2, 0.15, comp, M.madeira, cx, L + 0.45, cz, ry);
    for (let t = 0; t <= 1; t += 0.2) { const x = tx0 + (tx1 - tx0) * t, z = tz0 + (tz1 - tz0) * t; for (const s of [-0.9, 0.9]) kit.caixa(0.14, 2.5, 0.14, M.madeira, x + Math.cos(ry) * s, L - 0.8, z - Math.sin(ry) * s); G.world.platforms.push({ x0: x - 1.3, x1: x + 1.3, z0: z - 1.3, z1: z + 1.3, h: L + 0.52 }); }
    // canoa amarrada
    const g = new THREE.CylinderGeometry(0.45, 0.45, 4.2, 10, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI); kit.geo(g, M.madeira, tx0 + Math.cos(ry) * 2, L + 0.35, tz0 - Math.sin(ry) * 2, ry + Math.PI / 2);
  }
  // cerca de arame em volta da chácara (mourões)
  for (let k = 0; k < 18; k++) { const x = C.x - 16 + (k % 9) * 4, z = k < 9 ? C.z + 14 : C.z - 14; kit.caixa(0.16, 1.4, 0.16, M.madeira, x, terrainH(x, z) + 0.7, z); }
  // ---- estrada de terra da fazenda até a chácara
  chao.geo(fita([[-960, -330], [-958, -300], [-950, -270], [C.x, C.z - 8]], 4.5, M.estrada, { off: 0.07 }), M.estrada);
  // ---- vegetação do cerrado
  const livre = (x, z) => Math.hypot(x - ACUDE.x, z - ACUDE.z) > ACUDE.R + 5 && Math.hypot(x - C.x, z - C.z) > 12 && (Math.abs(x + 955) > 6 || z > -262); // estrada livre
  const nArv = leve() ? 22 : 48;
  for (let k = 0, t = 0; k < nArv && t < 400; t++) {
    const x = CERRADO.x0 + 4 + rnd() * (CERRADO.x1 - CERRADO.x0 - 8), z = CERRADO.z0 + 6 + rnd() * (CERRADO.z1 - CERRADO.z0 - 10); if (!livre(x, z)) continue;
    const y = terrainH(x, z), r = rnd();
    if (r < 0.2) ipe(kit, M, rnd, x, y, z, rnd() < 0.6 ? 0xf2c40f : 0xb04fa8); else arvoreTorta(kit, M, rnd, x, y, z);
    addCollider({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, h: y + 4, tree: true }); k++;
  }
  for (let k = 0, t = 0; k < (leve() ? 6 : 14) && t < 200; t++) { const x = CERRADO.x0 + rnd() * (CERRADO.x1 - CERRADO.x0), z = CERRADO.z0 + rnd() * (CERRADO.z1 - CERRADO.z0); if (!livre(x, z)) continue; const y = terrainH(x, z), h = 0.8 + rnd() * 1.4; kit.geo(new THREE.ConeGeometry(0.55 + h * 0.3, h, 7, 2), M.cupim, x, y + h / 2 - 0.05, z, rnd() * 6); addCollider({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5, h: y + h }); k++; }
  // placa
  const pl = placa('JARDIM CERRADO • AÇUDE', { bg: '#6b4a1e', fg: '#fff3c4', w: 4.4, h: 0.8, dupla: true }); const py = terrainH(-962, -312); pl.position.set(-962, py + 2.2, -312); raiz.add(pl);
  kit.caixa(0.14, 2.2, 0.14, M.madeira, -964, py + 1.1, -312); kit.caixa(0.14, 2.2, 0.14, M.madeira, -960, py + 1.1, -312);
  kit.build(raiz, !leve(), true); for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  const lbl = makeLabel('🌳 Jardim Cerrado', '#ffffff', 'rgba(107,74,30,.85)', 2.2); lbl.position.set(ACUDE.x + 20, L + 16, ACUDE.z + 10); raiz.add(lbl);
  porDistancia(raiz, ACUDE.x + 15, ACUDE.z + 10, 800);
  avisarMontado(raiz);
  console.log('[jardim cerrado] açude no nível', L.toFixed(2), '•', represa, 'trechos de represa');
}
// árvore do cerrado: tronco tortuoso em 3 pedaços e copa baixa e larga
function arvoreTorta(kit, M, rnd, x, y, z) {
  let px = x, py = y - 0.2, pz = z, ang = rnd() * 6.28;
  for (let i = 0; i < 3; i++) { const h = 1.1 + rnd() * 0.6, inc = 0.25 + rnd() * 0.35; ang += (rnd() - 0.5) * 2; const dx = Math.sin(ang) * Math.sin(inc) * h, dz = Math.cos(ang) * Math.sin(inc) * h, dy = Math.cos(inc) * h; kit.geo(new THREE.CylinderGeometry(0.13 - i * 0.025, 0.2 - i * 0.03, h * 1.05, 6), M.casca, px + dx / 2, py + dy / 2, pz + dz / 2, ang, inc, 0); px += dx; py += dy; pz += dz; }
  const verde = [0x6b7f36, 0x7a8a3e, 0x5d7031][(rnd() * 3) | 0];
  for (let j = 0; j < 3; j++) kit.geo(new THREE.IcosahedronGeometry(1.3 + rnd() * 0.6, 0), M.folha, px + (rnd() - 0.5) * 2, py + 0.3 + rnd() * 0.4, pz + (rnd() - 0.5) * 2, rnd() * 6, 0, 0, verde, [1.3, 0.55, 1.3]);
}
function ipe(kit, M, rnd, x, y, z, cor) {
  const h = 4.5 + rnd() * 2; kit.geo(new THREE.CylinderGeometry(0.16, 0.28, h, 7), M.casca, x, y + h / 2 - 0.2, z, 0, (rnd() - 0.5) * 0.2, 0);
  for (let j = 0; j < 5; j++) kit.geo(new THREE.IcosahedronGeometry(1.2 + rnd() * 0.7, 0), M.folha, x + (rnd() - 0.5) * 3, y + h + rnd() * 1.4, z + (rnd() - 0.5) * 3, rnd() * 6, 0, 0, cor, [1.2, 0.8, 1.2]);
}
quandoIniciar(montar, 7.5);

// reflexo leve da água mexendo (só perto)
let t = 0;
onFrame(dt => { if (!aguaMat) return; t += dt; const c = G.camera.position; if (Math.hypot(c.x - ACUDE.x, c.z - ACUDE.z) > 250) return; aguaMat.roughness = 0.08 + 0.04 * Math.sin(t * 0.7); });

G.cerrado = { ir: () => irPara(CERRADO.chacara.x, CERRADO.chacara.z - 12, Math.PI), acude: () => irPara(ACUDE.x + ACUDE.R + 6, ACUDE.z, -Math.PI / 2), ACUDE, CERRADO, naAgua };
