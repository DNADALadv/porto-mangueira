// Battle Boys — BAIRRO NOVO HORIZONTE (do projeto da Unity: BairroNovo.cs). Loteamento novo subindo o morro a OESTE da cidade,
// ao norte da favela: casas "no tijolo" (tijolo baiano sem reboco, colunas e vigas de concreto, laje com ferro esperando o
// 2º andar, caixa d'água azul), algumas já rebocadas e pintadas, muros com portão, terrenos baldios com monte de areia.
// Ruas: Rua A (asfalto, x≈-766) e Rua B (terra, x≈-800) seguindo o morro; duas travessas ligam a cidade (z=432 e z=576).
// Pracinha de bairro com pombos (x≈-755, z≈505). Área reservada no SEM_MATA do world.js: x -820..-736, z 318..662.
// Console: G.novoHorizonte.ir()
import { G, THREE, makeLabel } from '../engine.js';
import { HALF, terrainH, addCollider } from '../world.js';
import { onFrame } from './fx.js';
import { Kit, mat, TEX, fita, matChao, placa, semente, leve, quandoIniciar, porDistancia, avisarMontado, irPara } from './kitlugares.js';

export const NH = { ruaA: -766, ruaB: -800, z0: 322, z1: 656, travessas: [HALF - 296, HALF - 152], praca: { x0: -762, x1: -748, z0: 490, z1: 520 } };
const CORES = [0xf2e8d5, 0xf5d76e, 0x9ccbe8, 0xe9a3b3, 0xa8d8a0, 0xf4a96a, 0xd6c6f0, 0xffffff, 0x7fd1c7];

function materiais() {
  return {
    tijolo: mat({ map: TEX.tijolo(), roughness: 0.95, tile: 2 }),
    concreto: mat({ map: TEX.concreto(), color: 0xc9c6bf, roughness: 0.95, tile: 2 }),
    reboco: mat({ vertexColors: true, map: TEX.reboco(), roughness: 0.9, tile: 2 }),
    fibro: mat({ map: TEX.fibro(), roughness: 0.8, tile: 2, side: THREE.DoubleSide }),
    escuro: mat({ color: 0x1d1c1b, roughness: 0.8 }),
    vidro: new THREE.MeshStandardMaterial({ color: 0x24313b, roughness: 0.2, metalness: 0.3, emissive: 0xffc27a, emissiveIntensity: 0 }),
    ferro: mat({ color: 0x5a3a2a, roughness: 0.7, metalness: 0.6 }),
    portao: mat({ vertexColors: true, roughness: 0.5, metalness: 0.5 }),
    caixa: mat({ color: 0x2a6fc0, roughness: 0.45 }),
    areia: mat({ color: 0xcdb88e, map: TEX.grao(), roughness: 1, tile: 2 }),
    asfalto: matChao({ map: TEX.asfalto(), color: 0x9a9a9a }, 4),
    terra: matChao({ map: TEX.grao(), color: 0x9b7b58 }, 3),
    calcada: matChao({ map: TEX.concreto(), color: 0xbdb9b0 }, 2),
    pedra: matChao({ map: TEX.pedraPortuguesa() }, 4),
    madeira: mat({ map: TEX.madeira(), roughness: 0.85, tile: 2 }),
    verde: mat({ color: 0x4d7d33, roughness: 0.9, flatShading: true }),
  };
}

// uma casa: frente para a rua no lado "s" (s=+1 rua a leste, -1 a oeste); w = largura (ao longo de z), d = fundo (ao longo de x)
function casa(kit, M, rnd, cx, cz, s, w, d) {
  const xs = [cx - d / 2, cx + d / 2], zs = [cz - w / 2, cz + w / 2];
  let ymax = -1e9, ymin = 1e9; for (const x of xs) for (const z of zs) { const h = terrainH(x, z); ymax = Math.max(ymax, h); ymin = Math.min(ymin, h); }
  const yb = ymax + 0.15, H = 2.8, tipo = rnd();
  const pronta = tipo < 0.35, laje = !pronta || rnd() < 0.4, segundo = laje && !pronta && rnd() < 0.35;
  // alicerce/arrimo de concreto (no morro aparece do lado de baixo)
  kit.coluna(d + 0.2, w + 0.2, ymin - 0.6, yb, M.concreto, cx, cz);
  // paredes
  if (pronta) kit.coluna(d, w, yb, yb + H, M.reboco, cx, cz, 0, CORES[(rnd() * CORES.length) | 0]);
  else kit.coluna(d, w, yb, yb + H, M.tijolo, cx, cz);
  // colunas e viga de concreto aparente (casa no tijolo)
  if (!pronta) {
    for (const x of [cx - d / 2, cx + d / 2]) for (const z of [cz - w / 2, cz, cz + w / 2]) kit.coluna(0.32, 0.32, yb, yb + H, M.concreto, x, z);
    kit.coluna(d + 0.1, w + 0.1, yb + H - 0.3, yb + H, M.concreto, cx, cz);
  }
  // frente: porta e janela
  const fx = cx + s * (d / 2 + 0.02);
  kit.caixa(0.08, 2.1, 0.95, M.escuro, fx, yb + 1.05, cz + w * 0.22);
  kit.caixa(0.08, 1.0, 1.2, M.vidro, fx, yb + 1.55, cz - w * 0.2);
  if (!pronta && rnd() < 0.5) kit.caixa(0.06, 1.1, 1.3, M.madeira, fx + s * 0.02, yb + 1.55, cz - w * 0.2); // tábua no lugar do vidro
  // lateral: janelinha do banheiro
  kit.caixa(0.6, 0.5, 0.06, M.vidro, cx - s * d * 0.2, yb + 2, cz + w / 2 + 0.02);
  let topo = yb + H;
  if (laje) {
    kit.coluna(d + 0.4, w + 0.4, topo, topo + 0.15, M.concreto, cx, cz); topo += 0.15;
    if (!leve()) {
      // caixa d'água azul e ferros esperando o próximo andar
      kit.geo(new THREE.CylinderGeometry(0.62, 0.55, 0.85, 10), M.caixa, cx - s * d * 0.25, topo + 0.43, cz - w * 0.25);
      kit.geo(new THREE.CylinderGeometry(0.66, 0.66, 0.08, 10), M.caixa, cx - s * d * 0.25, topo + 0.88, cz - w * 0.25);
      if (!pronta) for (const x of [cx - d / 2, cx + d / 2]) for (const z of [cz - w / 2, cz, cz + w / 2]) for (const o of [-0.08, 0.08]) kit.caixa(0.025, segundo ? 0.5 : 0.9, 0.025, M.ferro, x + o, topo + (segundo ? 0.25 : 0.45), z + o);
    }
    if (segundo) {
      // 2º andar começado: colunas e meia parede de tijolo
      for (const x of [cx - d / 2, cx + d / 2]) for (const z of [cz - w / 2, cz + w / 2]) kit.coluna(0.3, 0.3, topo, topo + 2.6, M.concreto, x, z);
      kit.coluna(0.2, w, topo, topo + 1.1 + rnd() * 0.8, M.tijolo, cx - s * (d / 2 - 0.1), cz);
      kit.coluna(d * 0.6, 0.2, topo, topo + 0.6 + rnd() * 1.2, M.tijolo, cx - s * d * 0.2, cz - w / 2 + 0.1);
    }
  } else {
    // telhado de fibrocimento caindo para os fundos
    const g = new THREE.BoxGeometry(d + 0.8, 0.05, w + 0.6); const p = g.attributes.uv; for (let i = 0; i < p.count; i++) p.setXY(i, p.getX(i) * (d + 0.8) / 2, p.getY(i) * (w + 0.6) / 2);
    kit.geo(g, M.fibro, cx, topo + 0.45, cz, 0, 0, s * 0.16);
    topo += 0.9;
  }
  addCollider({ x0: cx - d / 2 - 0.1, x1: cx + d / 2 + 0.1, z0: cz - w / 2 - 0.1, z1: cz + w / 2 + 0.1, h: yb + H + (laje ? 0.15 : 0.9) });
  return { yb, topo };
}
// muro da frente com portão (deixa passar a pé pelo portão aberto de quem tem)
function muro(kit, M, rnd, x, cz, w) {
  const a = Math.max(terrainH(x, cz - w / 2), terrainH(x, cz + w / 2)), y0 = Math.min(terrainH(x, cz - w / 2), terrainH(x, cz + w / 2)) - 0.3;
  const H = 1.9, portaoW = 2.8, z0 = cz - w / 2, zp = cz + w / 2 - portaoW - 0.4;
  const bloco = rnd() < 0.5 ? M.tijolo : M.concreto;
  kit.coluna(0.18, zp - z0, y0, a + H, bloco, x, (z0 + zp) / 2);
  kit.coluna(0.18, 0.4, y0, a + H, bloco, x, cz + w / 2 - 0.2);
  if (rnd() < 0.75) kit.coluna(0.06, portaoW, a + 0.05, a + H - 0.1, M.portao, x, zp + portaoW / 2, 0, [0x2b2b2b, 0x6b1f1f, 0x1f3f6b, 0xd9d9d9, 0x3a5f2a][(rnd() * 5) | 0]);
  addCollider({ x0: x - 0.15, x1: x + 0.15, z0, z1: zp, h: a + H });
}
function terreno(kit, M, rnd, cx, cz) {
  // terreno baldio: monte de areia, tijolos empilhados e placa de "vende-se"
  const y = terrainH(cx, cz);
  kit.geo(new THREE.ConeGeometry(1.6, 1.1, 9), M.areia, cx, y + 0.5, cz + 1.5);
  for (let i = 0; i < 3; i++) kit.caixa(1.2, 0.5, 0.9, M.tijolo, cx - 1, y + 0.25 + i * 0.5, cz - 1.6, rnd() * 0.3);
  return y;
}

let raiz = null;
function montar() {
  const M = materiais(), rnd = semente(20251), kit = new Kit(), chao = new Kit();
  raiz = new THREE.Group(); raiz.name = 'novo_horizonte'; G.scene.add(raiz);
  // ruas
  const zA0 = NH.z0, zA1 = NH.z1;
  chao.geo(fita([[NH.ruaA, zA0], [NH.ruaA, zA1]], 7, M.asfalto, { off: 0.08 }), M.asfalto);
  chao.geo(fita([[NH.ruaB, zA0 + 20], [NH.ruaB, zA1 - 20]], 6, M.terra, { off: 0.08 }), M.terra);
  for (const z of NH.travessas) { chao.geo(fita([[-HALF - 2, z], [NH.ruaB - 3, z]], 7, M.asfalto, { off: 0.1, suavizar: 0 }), M.asfalto); }
  // calçadinha estreita dos dois lados da rua A
  for (const s of [-1, 1]) chao.geo(fita([[NH.ruaA + s * 4.4, zA0], [NH.ruaA + s * 4.4, zA1]], 1.8, M.calcada, { off: 0.12 }), M.calcada);
  // lotes
  const fileiras = [[NH.ruaA, 1], [NH.ruaA, -1], [NH.ruaB, 1], [NH.ruaB, -1]];
  let casas = 0;
  for (const [rx, s] of fileiras) {
    const largRua = rx === NH.ruaA ? 3.5 + 1.9 : 3;
    for (let z = (rx === NH.ruaB ? zA0 + 26 : zA0 + 6); z < (rx === NH.ruaB ? zA1 - 24 : zA1 - 6); z += 10.5 + rnd() * 1.5) {
      if (NH.travessas.some(t => Math.abs(z - t) < 10)) continue;
      if (s > 0 && rx === NH.ruaA && z > NH.praca.z0 - 6 && z < NH.praca.z1 + 6) continue;
      const w = 7 + rnd() * 1.5, d = 6.5 + rnd() * 1.2, frente = rx + s * largRua, cx = frente + s * (1.8 + d / 2);
      if (rnd() < 0.12) { terreno(kit, M, rnd, cx, z); continue; }
      casa(kit, M, rnd, cx, z, -s, w, d); casas++;
      if (rnd() < 0.7) muro(kit, M, rnd, frente + s * 0.6, z, w + 1.5);
    }
  }
  // PRACINHA: platô de pedra portuguesa com muro de arrimo, escada para a cidade, bancos, árvores e orelhão
  const P = NH.praca; let topo = 0; for (let x = P.x0; x <= P.x1; x += 2) for (let z = P.z0; z <= P.z1; z += 2) topo = Math.max(topo, terrainH(x, z));
  topo += 0.12;
  kit.coluna(P.x1 - P.x0, P.z1 - P.z0, -0.5, topo - 0.06, M.concreto, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2);
  const piso = new THREE.PlaneGeometry(P.x1 - P.x0, P.z1 - P.z0).rotateX(-Math.PI / 2); { const uv = piso.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (P.x1 - P.x0) / 4, uv.getY(i) * (P.z1 - P.z0) / 4); }
  chao.geo(piso, M.pedra, (P.x0 + P.x1) / 2, topo, (P.z0 + P.z1) / 2);
  G.world.platforms.push({ x0: P.x0, x1: P.x1, z0: P.z0, z1: P.z1, h: topo });
  // escada para a calçada da cidade (degraus de 35 cm, andáveis)
  const nDeg = Math.ceil(topo / 0.35), zE = (P.z0 + P.z1) / 2;
  for (let i = 0; i < nDeg; i++) { const h = topo - (i + 1) * (topo / nDeg), x0 = P.x1 + i * 0.45, x1 = x0 + 0.45; if (h <= 0.05) break; kit.coluna(0.45, 4, -0.2, h, M.concreto, (x0 + x1) / 2, zE); G.world.platforms.push({ x0, x1, z0: zE - 2, z1: zE + 2, h }); }
  // guarda-corpo do lado da cidade (menos a escada)
  for (const [z0, z1] of [[P.z0, zE - 2], [zE + 2, P.z1]]) { kit.caixa(0.08, 0.08, z1 - z0, M.ferro, P.x1 - 0.1, topo + 1, (z0 + z1) / 2); for (let z = z0; z <= z1; z += 1.5) kit.caixa(0.05, 1, 0.05, M.ferro, P.x1 - 0.1, topo + 0.5, z); addCollider({ x0: P.x1 - 0.2, x1: P.x1, z0, z1, h: topo + 1.05 }); }
  for (let k = 0; k < 4; k++) { const z = P.z0 + 4 + k * 7.3, x = k % 2 ? P.x0 + 1.5 : P.x1 - 2.5; kit.caixa(0.5, 0.1, 2, M.madeira, x, topo + 0.48, z); kit.caixa(0.35, 0.45, 1.6, M.concreto, x, topo + 0.22, z); }
  for (const [x, z] of [[P.x0 + 4, P.z0 + 3], [P.x0 + 4, P.z1 - 3], [P.x1 - 5, zE]]) {
    kit.geo(new THREE.CylinderGeometry(0.18, 0.28, 3, 7), M.madeira, x, topo + 1.5, z);
    for (let j = 0; j < 3; j++) kit.geo(new THREE.IcosahedronGeometry(1.7, 0), M.verde, x + (rnd() - 0.5) * 1.4, topo + 3.4 + j * 0.4, z + (rnd() - 0.5) * 1.4, rnd() * 6);
    addCollider({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, h: topo + 3, tree: true });
  }
  // orelhão
  kit.caixa(0.1, 2.2, 0.1, M.ferro, P.x0 + 1, topo + 1.1, P.z1 - 1); kit.geo(new THREE.SphereGeometry(0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI / 1.6), M.caixa, P.x0 + 1, topo + 2.2, P.z1 - 1);
  (G.pontosPombos ||= []).push({ x: (P.x0 + P.x1) / 2, z: zE, r: 5, y: topo, nome: 'Pracinha do Novo Horizonte' });
  // placa do bairro na entrada (travessa sul)
  const pl = placa('BAIRRO NOVO HORIZONTE', { bg: '#1b5e20', fg: '#ffffff', w: 5.5, h: 1, dupla: true }); const zt = NH.travessas[0] - 5;
  pl.position.set(-HALF - 6, terrainH(-HALF - 6, zt) + 3, zt); pl.rotation.y = Math.PI / 2; raiz.add(pl);
  kit.caixa(0.12, 3.3, 0.12, M.ferro, -HALF - 6, terrainH(-HALF - 6, zt) + 1.6, zt - 2.4); kit.caixa(0.12, 3.3, 0.12, M.ferro, -HALF - 6, terrainH(-HALF - 6, zt) + 1.6, zt + 2.4);
  const lbl = makeLabel('🏘️ Novo Horizonte', '#ffffff', 'rgba(27,94,32,.8)', 2.2); lbl.position.set(-785, 30, 490); raiz.add(lbl);
  kit.build(raiz, !leve(), true);
  for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  M.vidro.userData.noite = true; NH.vidro = M.vidro;
  porDistancia(raiz, -785, 490, 950);
  avisarMontado(raiz);
  console.log('[novo horizonte]', casas, 'casas');
}
quandoIniciar(montar, 4);
onFrame(() => { if (NH.vidro) NH.vidro.emissiveIntensity = (G.night || 0) * 0.8; });

G.novoHorizonte = { ir: () => irPara(NH.ruaA, NH.travessas[0] + 14, Math.PI / 2), praca: () => irPara(-754, 505), NH };
