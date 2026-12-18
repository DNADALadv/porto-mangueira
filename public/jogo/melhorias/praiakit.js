// Battle Boys — PRAIA VIVA (porte do Editor/OpenWorldSetup.Praia.cs da Unity): guarda-sóis, cadeiras de praia, cangas,
// caixas térmicas, caixinhas de som e bolas espalhados na faixa de areia seca da orla (sem atrapalhar o píer).
// Modelo "Beach kit" — jungle_jim (Sketchfab 6e0e5cc33a1542679f8383e9e260eb90), CC BY 4.0 — assets/unity/praia/beach_kit.glb (400 KB).
// Tudo junto por material (≈4 desenhos). Não carrega no modo leve/celular. Console: G.praiaKit.ir()
import { G, THREE, ASSETS, loadGLTF } from '../engine.js';
import { terrainH, addCollider, WATER_Y, HALF } from '../world.js';
import { Kit, leve, quandoIniciar, porDistancia, avisarMontado, irPara, juntarModelo, semente } from './kitlugares.js';

const PECAS = { cadeira: /chair_chair/i, guarda: /umbrella/i, caixa: /coolbox/i, canga: /towel/i, som: /boombox/i, bola: /ball/i };
let raiz = null; const sets = [];

function separar(cena) {
  cena.updateMatrixWorld(true); const out = {};
  for (const [k, re] of Object.entries(PECAS)) {
    let alvo = null; cena.traverse(o => { if (!alvo && o.isMesh && re.test(o.name)) alvo = o; }); if (!alvo) continue;
    const b = new THREE.Box3().setFromObject(alvo), c = b.getCenter(new THREE.Vector3());
    const norm = new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z);
    // só esta peça: as outras ficam de fora pelo nome
    const nm = o => { for (let p = o; p; p = p.parent) if (p.name) return p.name; return ''; }, meu = nm(alvo);
    out[k] = { pecas: juntarModelo(cena, norm, { test: n => n !== meu }), size: b.getSize(new THREE.Vector3()) };
  }
  return out;
}
// faixa de areia seca em x: devolve z no meio dela (ou null)
function areia(x) {
  let z0 = null, z1 = null;
  for (let z = HALF + 12; z < HALF + 160; z += 0.5) { const h = terrainH(x, z); if (h > -0.08) { /* [chefe] a areia seca fica em y≈0 (abaixo do WATER_Y) */ if (z0 == null) z0 = z; z1 = z; } else if (z0 != null) break; }
  return z0 != null && z1 - z0 > 3.5 ? { z0, z1 } : null;
}
function montar(P) {
  raiz = new THREE.Group(); raiz.name = 'praia_kit'; G.scene.add(raiz);
  const kit = new Kit(), rnd = semente(2024), pier = G.world?.pier;
  const ilhaPerto = x => (G.world?.platforms || []).some(p => p.ilha && x > p.x0 - 10 && x < p.x1 + 10 && p.z0 < HALF + 80);
  for (let x = -HALF + 20; x < HALF - 20; x += 18 + rnd() * 14) {
    if (pier && Math.abs(x - pier.x) < 16) continue; if (ilhaPerto(x)) continue;
    const A = areia(x); if (!A) continue;
    const z = A.z0 + Math.min(2.5, (A.z1 - A.z0) * 0.4), y = terrainH(x, z), ry = (rnd() - 0.5) * 0.6;
    const put = (k, dx, dz, r = 0) => { const p = P[k]; if (!p) return; const px = x + dx, pz = z + dz, py = terrainH(px, pz); for (const { geo, mat } of p.pecas) kit.geo(geo, mat, px, py, pz, ry + r); };
    put('guarda', 0, 0);
    put('cadeira', -1.2, 0.8, Math.PI); put('cadeira', 1.2, 0.8, Math.PI + 0.2);
    if (rnd() < 0.7) put('canga', 3.2, 0.5, rnd());
    if (rnd() < 0.6) put('caixa', -0.2, -1.4, rnd() * 3);
    if (rnd() < 0.3) put('som', 0.9, -1.2, rnd() * 3);
    if (rnd() < 0.25) put('bola', 4 + rnd() * 3, 2 + rnd() * 2);
    addCollider({ x0: x - 0.12, x1: x + 0.12, z0: z - 0.12, z1: z + 0.12, h: y + 2.4 }); // haste do guarda-sol
    sets.push({ x, z, y });
  }
  kit.build(raiz, true, true);
  porDistancia(raiz, 0, HALF + 30, 900);
  avisarMontado(raiz);
  console.log('[praia] ', sets.length, 'conjuntos de praia');
}
quandoIniciar(() => {
  if (leve()) return;
  loadGLTF('praia_kit', '/jogo/assets/unity/praia/beach_kit.glb').then(g => { if (!g) return; try { montar(separar(g.scene)); } catch (e) { console.warn('[praia]', e); } });
}, 9);
G.praiaKit = { ir: () => { const s = sets[Math.floor(sets.length / 2)]; if (s) irPara(s.x + 3, s.z - 5, 0); }, sets };
