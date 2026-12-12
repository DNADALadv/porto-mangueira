// Battle Boys — PRAÇA CENTRAL (do projeto da Unity: a praça principal da cidade). Usa um quarteirão de PARQUE do centro
// (o mais perto do começo, sem ser o do começo): calçadão de PEDRA PORTUGUESA em ondas, CHAFARIZ de dois andares com
// água jorrando, bancos em roda virados para o chafariz, postes antigos que acendem à noite, banca de jornal e POMBOS.
// O quarteirão é escolhido na hora (a cidade muda com a semente do servidor) sem pegar o do posto/oficina.
// Console: G.praca.ir() • G.praca.marcar()
import { G, THREE, makeLabel } from '../engine.js';
import { addCollider } from '../world.js';
import { onFrame, floorAt } from './fx.js';
import { Kit, mat, TEX, matChao, placa, leve, quandoIniciar, porDistancia, avisarMontado, irPara, reservarQuarteirao, tirarObjetosDeRua } from './kitlugares.js';

let lugar = null, agua = null, jatos = [], lampMat = null;

function escolher() {
  const W = G.world, sp = W.spawn || { x: 0, z: 0 }, d = b => Math.hypot((b.x0 + b.x1) / 2 - sp.x, (b.z0 + b.z1) / 2 - sp.z);
  return reservarQuarteirao('praca', b => b.type === 'park' && b.district === 'centro', d)
    || reservarQuarteirao('praca', b => b.type === 'park' && b.district !== 'orla', d);
}

function montar() {
  const b = escolher(); if (!b) { console.warn('[praça] nenhum parque livre'); return; }
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = floorAt(cx, cz, 5) + 0.02, half = (b.x1 - b.x0) / 2;
  lugar = { b, x: cx, z: cz, y };
  // tira bancos e arbustos do parque (a praça traz os seus)
  tirarObjetosDeRua((x, z) => x > b.x0 + 3.5 && x < b.x1 - 3.5 && z > b.z0 + 3.5 && z < b.z1 - 3.5);
  const raiz = new THREE.Group(); raiz.name = 'praca_central'; G.scene.add(raiz);
  const kit = new Kit(), chao = new Kit();
  const M = {
    pedra: matChao({ map: TEX.pedraPortuguesa(), roughness: 0.8 }, 6),
    granito: mat({ map: TEX.concreto(), color: 0xe4ddd0, roughness: 0.7, tile: 2, side: THREE.DoubleSide }), // bacia aberta: vê por dentro e por fora
    madeira: mat({ map: TEX.madeira(), roughness: 0.8, tile: 1.5 }),
    ferro: mat({ color: 0x1d2a22, roughness: 0.5, metalness: 0.7 }),
    banca: mat({ color: 0x1b6b3a, roughness: 0.6 }),
    agua: new THREE.MeshStandardMaterial({ color: 0x3aa7c9, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.82, emissive: 0x0d3c52, emissiveIntensity: 0.3 }),
  };
  lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffd28a, emissiveIntensity: 0.1, roughness: 0.3 });
  // calçadão: quadrado central + 4 caminhos até as calçadas
  const R = half - 5.5;
  const quad = (x0, z0, x1, z1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + (x0 + x1) / 2) / 2.5, (p.getZ(i) + (z0 + z1) / 2) / 2.5); chao.geo(g, M.pedra, (x0 + x1) / 2, y, (z0 + z1) / 2); };
  quad(cx - R, cz - R, cx + R, cz + R);
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = R, bb = half + 0.2; if (sx) quad(Math.min(cx + sx * a, cx + sx * bb), cz - 2.5, Math.max(cx + sx * a, cx + sx * bb), cz + 2.5); else quad(cx - 2.5, Math.min(cz + sz * a, cz + sz * bb), cx + 2.5, Math.max(cz + sz * a, cz + sz * bb)); }
  // meio-fio de granito em volta do calçadão
  for (const s of [-1, 1]) { kit.caixa(2 * R + 0.4, 0.18, 0.3, M.granito, cx, y + 0.05, cz + s * R); kit.caixa(0.3, 0.18, 2 * R + 0.4, M.granito, cx + s * R, y + 0.05, cz); }
  // CHAFARIZ: bacia, borda larga (dá para sentar/subir), coluna com duas tigelas
  const Rb = 5.2;
  kit.geo(new THREE.CylinderGeometry(Rb, Rb + 0.2, 0.75, 40, 1, true), M.granito, cx, y + 0.37, cz);
  kit.geo(new THREE.CylinderGeometry(Rb - 0.6, Rb - 0.6, 0.72, 40, 1, true), M.granito, cx, y + 0.36, cz);
  kit.geo(new THREE.RingGeometry(Rb - 0.6, Rb + 0.05, 40).rotateX(-Math.PI / 2), M.granito, cx, y + 0.75, cz);
  kit.geo(new THREE.CylinderGeometry(0.55, 0.8, 2.4, 14), M.granito, cx, y + 1.2, cz);
  kit.geo(new THREE.CylinderGeometry(2.2, 0.6, 0.55, 24), M.granito, cx, y + 2.5, cz);
  kit.geo(new THREE.CylinderGeometry(0.3, 0.42, 1.4, 12), M.granito, cx, y + 3.4, cz);
  kit.geo(new THREE.CylinderGeometry(1.1, 0.35, 0.4, 20), M.granito, cx, y + 4.2, cz);
  kit.geo(new THREE.SphereGeometry(0.35, 12, 8), M.granito, cx, y + 4.6, cz);
  agua = new THREE.Mesh(new THREE.CircleGeometry(Rb - 0.6, 40).rotateX(-Math.PI / 2), M.agua); agua.position.set(cx, y + 0.55, cz); raiz.add(agua);
  const agua2 = new THREE.Mesh(new THREE.CircleGeometry(2.0, 24).rotateX(-Math.PI / 2), M.agua); agua2.position.set(cx, y + 2.72, cz); raiz.add(agua2);
  // véus de água caindo das tigelas + jatos (cilindros abertos que pulsam)
  const mJ = new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
  for (const [r0, r1, h, yy] of [[2.15, 2.6, 2.0, y + 1.6], [1.05, 1.35, 1.6, y + 3.4]]) { const v = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28, 1, true), mJ); v.position.set(cx, yy, cz); raiz.add(v); jatos.push({ m: v, base: 1, tipo: 'veu' }); }
  const jg = new THREE.CylinderGeometry(0.05, 0.12, 2.2, 6, 1, true); jg.translate(0, 1.1, 0);
  const jt = new THREE.Mesh(jg, mJ); jt.position.set(cx, y + 4.8, cz); raiz.add(jt); jatos.push({ m: jt, base: 1, tipo: 'jato' });
  if (!leve()) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, j = new THREE.Mesh(jg, mJ); j.position.set(cx + Math.cos(a) * (Rb - 0.9), y + 0.55, cz + Math.sin(a) * (Rb - 0.9)); j.rotation.set(Math.sin(a) * -0.55, 0, Math.cos(a) * 0.55); j.scale.set(1, 0.7, 1); raiz.add(j); jatos.push({ m: j, base: 0.7, tipo: 'jato', fase: k }); }
  // colisão: borda da bacia (anel em 8 caixas) — 75 cm, dá para subir
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, x = cx + Math.cos(a) * (Rb - 0.3), z = cz + Math.sin(a) * (Rb - 0.3); addCollider({ x0: x - 1.4, x1: x + 1.4, z0: z - 1.4, z1: z + 1.4, h: y + 0.76 }); }
  addCollider({ x0: cx - 0.8, x1: cx + 0.8, z0: cz - 0.8, z1: cz + 0.8, h: y + 4.8 });
  G.world.platforms.push({ x0: cx - Rb + 0.6, x1: cx + Rb - 0.6, z0: cz - Rb + 0.6, z1: cz + Rb - 0.6, h: y + 0.1 }); // fundo da bacia (anda dentro com água no tornozelo)
  // bancos em roda virados para o chafariz
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 + Math.PI / 8, x = cx + Math.cos(a) * 11, z = cz + Math.sin(a) * 11, ry = -a + Math.PI / 2;
    kit.caixa(2.2, 0.1, 0.55, M.madeira, x, y + 0.47, z, ry);
    const bx = x + Math.cos(a) * 0.3, bz = z + Math.sin(a) * 0.3; kit.geo(new THREE.BoxGeometry(2.2, 0.5, 0.08), M.madeira, bx, y + 0.82, bz, ry);
    for (const s of [-0.9, 0.9]) { const px = x + Math.cos(ry) * s, pz = z - Math.sin(ry) * s; kit.caixa(0.08, 0.45, 0.5, M.ferro, px, y + 0.22, pz, ry); }
    addCollider({ x0: x - 0.7, x1: x + 0.7, z0: z - 0.7, z1: z + 0.7, h: y + 0.5 });
  }
  // postes antigos (3 globos) nos cantos do calçadão
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = cx + sx * (R - 2), z = cz + sz * (R - 2);
    kit.geo(new THREE.CylinderGeometry(0.09, 0.16, 3.6, 8), M.ferro, x, y + 1.8, z);
    kit.caixa(1.3, 0.06, 0.06, M.ferro, x, y + 3.55, z, Math.PI / 4);
    for (const o of [-0.6, 0, 0.6]) { const ox = o * Math.SQRT1_2, oz = o * -Math.SQRT1_2; kit.geo(new THREE.SphereGeometry(0.2, 10, 8), lampMat, x + ox, y + (o ? 3.8 : 4.0), z + oz); }
    addCollider({ x0: x - 0.15, x1: x + 0.15, z0: z - 0.15, z1: z + 0.15, h: y + 3.6 });
  }
  // banca de jornal num canto
  { const x = cx + R - 4, z = cz - R + 9; kit.caixa(2.6, 2.4, 1.8, M.banca, x, y + 1.2, z); kit.caixa(3, 0.12, 2.4, M.banca, x, y + 2.5, z); addCollider({ x0: x - 1.3, x1: x + 1.3, z0: z - 0.9, z1: z + 0.9, h: y + 2.6 });
    const p = placa('BANCA', { bg: '#1b6b3a', fg: '#ffe066', w: 1.8, h: 0.4, borda: false }); p.position.set(x - 1.32, y + 2.2, z); p.rotation.y = -Math.PI / 2; raiz.add(p); }
  // placa da praça
  const pl = placa('PRAÇA CENTRAL', { bg: '#0b3d2e', fg: '#ffffff', w: 3.4, h: 0.7, dupla: true }); pl.position.set(cx, y + 2.2, cz + half - 0.6); raiz.add(pl);
  kit.caixa(0.1, 2.2, 0.1, M.ferro, cx - 1.6, y + 1.1, cz + half - 0.6); kit.caixa(0.1, 2.2, 0.1, M.ferro, cx + 1.6, y + 1.1, cz + half - 0.6);
  kit.build(raiz, !leve(), true);
  for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  const lbl = makeLabel('⛲ Praça Central', '#ffffff', 'rgba(11,61,46,.8)', 2); lbl.position.set(cx, y + 9, cz); raiz.add(lbl);
  (G.pontosPombos ||= []).push({ x: cx, z: cz, r: 15, y, nome: 'Praça Central', evita: Rb + 0.5 });
  porDistancia(raiz, cx, cz, 520);
  avisarMontado(raiz);
  console.log('[praça] montada em', Math.round(cx), Math.round(cz));
}
quandoIniciar(montar, 3.5);

let t = 0;
onFrame(dt => {
  if (!lugar) return;
  t += dt;
  if (lampMat) lampMat.emissiveIntensity = 0.1 + (G.night || 0) * 2.4;
  const c = G.camera.position; if (Math.hypot(c.x - lugar.x, c.z - lugar.z) > 160) return;
  for (const j of jatos) { if (j.tipo === 'jato') j.m.scale.y = j.base * (0.85 + 0.15 * Math.sin(t * 9 + (j.fase || 0) * 1.7)); else j.m.material.opacity = 0.32 + 0.06 * Math.sin(t * 7); }
  if (agua) { agua.material.emissiveIntensity = 0.25 + 0.08 * Math.sin(t * 3); }
});

G.praca = { ir: () => lugar && irPara(lugar.x, lugar.z - 13, 0), marcar: () => lugar && (G.waypoint = { x: lugar.x, z: lugar.z, name: 'Praça Central' }), lugar: () => lugar };
