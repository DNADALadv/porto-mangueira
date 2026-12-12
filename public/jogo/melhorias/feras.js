// Battle Boys — FERAS DA MATA (do projeto da Unity: Gameplay.cs, lobos e ursos). Usa os bichos que já existem no jogo
// (actors.js: 'lobo' = Quaternius wolf, 'urso' = modelo do serra.js) em dois TERRITÓRIOS fixos nas montanhas:
//  • TOCA DO URSO (-470, -990): gruta de pedra com ossos; um urso grande mora lá (volta 2 min depois de morto);
//  • TERRITÓRIO DOS LOBOS (990, -870): carcaça e ossos no meio da mata; matilha de 4 lobos (5 à noite).
// Os bichos só nascem com o jogador a menos de 150 m (o main.js apaga atores longe). São hostis e dá para lutar com eles.
// Console: G.feras.ir('urso' | 'lobos') • G.feras.territorios
import { G, THREE, makeLabel } from '../engine.js';
import { terrainH, addCollider } from '../world.js';
import { spawnActor } from '../actors.js';
import { hasQA } from '../models.js';
import { onFrame } from './fx.js';
import { Kit, mat, TEX, semente, quandoIniciar, porDistancia, avisarMontado, irPara } from './kitlugares.js';

export const TERRITORIOS = [
  { id: 'urso', nome: 'Toca do Urso', x: -470, z: -990, kind: 'urso', n: 1, nNoite: 1, r: 22, volta: 120, qa: 'urso' },
  { id: 'lobos', nome: 'Território dos Lobos', x: 990, z: -870, kind: 'lobo', n: 4, nNoite: 5, r: 38, volta: 90, qa: 'wolf' },
];

function toca(T, kit, M, rnd) {
  const y = terrainH(T.x, T.z);
  // gruta: pedras grandes em arco com a boca escura virada para o sul
  for (let k = 0; k < 11; k++) {
    const a = Math.PI * 0.15 + k / 10 * Math.PI * 1.7 - Math.PI / 2 + Math.PI, r = 5 + rnd() * 1.5, s = 2.2 + rnd() * 1.8;
    const x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r;
    kit.geo(new THREE.DodecahedronGeometry(s, 1), M.pedra, x, terrainH(x, z) + s * 0.45, z, rnd() * 6, rnd(), rnd(), null, [1, 0.8 + rnd() * 0.5, 1]);
    addCollider({ x0: x - s * 0.7, x1: x + s * 0.7, z0: z - s * 0.7, z1: z + s * 0.7, h: terrainH(x, z) + s * 1.1 });
  }
  kit.geo(new THREE.DodecahedronGeometry(6.5, 1), M.pedra, T.x, y + 5.5, T.z - 1, 0.4, 0, 0, null, [1.1, 0.55, 1]); // teto
  kit.geo(new THREE.CircleGeometry(3.6, 16).rotateX(-Math.PI / 2), M.escuro, T.x, y + 0.08, T.z - 0.5);
  ossos(kit, M, rnd, T.x, T.z + 6, 7);
}
function ossos(kit, M, rnd, x0, z0, n) {
  for (let k = 0; k < n; k++) {
    const x = x0 + (rnd() - 0.5) * 6, z = z0 + (rnd() - 0.5) * 6, y = terrainH(x, z);
    kit.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.6 + rnd() * 0.5, 5), M.osso, x, y + 0.06, z, rnd() * 6, Math.PI / 2, 0);
    if (rnd() < 0.4) kit.geo(new THREE.SphereGeometry(0.16, 6, 5), M.osso, x + 0.3, y + 0.1, z, 0, 0, 0, null, [1.3, 1, 1]);
  }
}
function carcaca(T, kit, M, rnd) {
  // costelas de um bicho grande + ossos espalhados + tronco caído
  const y = terrainH(T.x, T.z);
  for (let k = 0; k < 7; k++) { const g = new THREE.TorusGeometry(0.55, 0.05, 5, 10, Math.PI); kit.geo(g, M.osso, T.x - 1.2 + k * 0.38, y + 0.05, T.z, Math.PI / 2, 0, 0); }
  kit.geo(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), M.osso, T.x, y + 0.08, T.z, 0, 0, Math.PI / 2);
  ossos(kit, M, rnd, T.x, T.z, 10);
  kit.geo(new THREE.CylinderGeometry(0.35, 0.45, 7, 8), M.tronco, T.x + 5, terrainH(T.x + 5, T.z + 3) + 0.35, T.z + 3, 0.6, 0, Math.PI / 2);
}
function placaAviso(kit, M, root, x, z, texto) {
  const y = terrainH(x, z); kit.caixa(0.15, 1.8, 0.15, M.tronco, x, y + 0.9, z);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#6d4c2f'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#ffe9b0'; g.font = '900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⚠ PERIGO', 128, 42); g.font = '700 28px Arial'; g.fillText(texto, 128, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide })); m.position.set(x, y + 1.7, z + 0.09); root.add(m);
}

function montar() {
  const M = { pedra: mat({ color: 0x7c766c, map: TEX.concreto(), roughness: 1, tile: 3, flatShading: true }), escuro: mat({ color: 0x0b0a09, roughness: 1 }), osso: mat({ color: 0xe8e0cc, roughness: 0.7 }), tronco: mat({ color: 0x4e3b2a, roughness: 1 }) };
  for (const T of TERRITORIOS) {
    const root = new THREE.Group(); root.name = 'feras_' + T.id; G.scene.add(root);
    const kit = new Kit(), rnd = semente(T.x * 3 + T.z);
    if (T.id === 'urso') { toca(T, kit, M, rnd); placaAviso(kit, M, root, T.x + 10, T.z + 22, 'ÁREA DE URSOS'); }
    else { carcaca(T, kit, M, rnd); placaAviso(kit, M, root, T.x - 14, T.z + 24, 'LOBOS'); }
    kit.build(root, true, true);
    const lbl = makeLabel(T.id === 'urso' ? '🐻 ' + T.nome : '🐺 ' + T.nome, '#ffffff', 'rgba(90,30,10,.8)', 2.2); lbl.position.set(T.x, terrainH(T.x, T.z) + 14, T.z); root.add(lbl);
    porDistancia(root, T.x, T.z, 600);
    avisarMontado(root);
    T.bichos = []; T.mortoEm = -1e9;
  }
}
quandoIniciar(montar, 7);

let tChk = 0;
onFrame(dt => {
  if ((tChk -= dt) > 0 || !G.player || G.interior) return; tChk = 1;
  const P = G.player, p = P.inCar ? P.inCar.pos : P.pos, t = G.t || performance.now() / 1000;
  for (const T of TERRITORIOS) {
    if (!T.bichos) continue;
    T.bichos = T.bichos.filter(a => G.actors.includes(a) && !(a.dead && a.deadT > 20));
    const vivos = T.bichos.filter(a => !a.dead);
    if (T.bichos.length && !vivos.length && T.mortoEm < 0) T.mortoEm = t; // matou todos: só voltam depois de um tempo
    const d = Math.hypot(p.x - T.x, p.z - T.z);
    if (d > 150 || !hasQA(T.qa)) continue;
    if (T.mortoEm > 0 && t - T.mortoEm < T.volta) continue;
    T.mortoEm = -1;
    const quer = (G.night || 0) > 0.6 ? T.nNoite : T.n;
    if (vivos.length < quer && d > 35) { // nasce longe da vista (não "brota" na frente do jogador)
      const a = Math.random() * 6.283, r = Math.random() * T.r * 0.5, x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r;
      try { const b = spawnActor(T.kind, x, z); b.home = { x: T.x, z: T.z, r: T.r }; b.territorio = T.id; T.bichos.push(b); } catch (e) { console.warn('[feras]', e); }
    }
  }
});

G.feras = {
  territorios: TERRITORIOS.map(T => ({ id: T.id, nome: T.nome, x: T.x, z: T.z })),
  ir(id = 'urso') { const T = TERRITORIOS.find(q => q.id === id) || TERRITORIOS[0]; irPara(T.x, T.z + 45, Math.PI); },
  marcar(id = 'urso') { const T = TERRITORIOS.find(q => q.id === id) || TERRITORIOS[0]; G.waypoint = { x: T.x, z: T.z, name: T.nome }; },
};
