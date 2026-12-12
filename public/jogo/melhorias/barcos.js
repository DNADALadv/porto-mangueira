// Battle Boys — BARCOS E IATE do projeto da Unity (Sketchfab, CC BY 4.0 — créditos em assets/unity/LICENCAS.txt).
// Usam a mesma física da lancha (entrar com F, pilotar com WASD, Shift = turbo); só trocam o modelo, o tamanho e a velocidade.
// Ficam ancorados no píer do começo: o iate grande um pouco mais para fora, no fundo.
import { G, THREE, loadGLTF } from '../engine.js';
import { Boat } from '../boat.js';
import { terrainH, WATER_Y } from '../world.js';
import { encaixar } from './novos.js';
import { onFrame } from './fx.js';

const BARCOS = {
  iate:           { nome: 'Iate', len: 30, max: 14, w: 7, raio: 9, agua: -2.2, hp: 2500, dx: 32, dz: 18 },
  iate_peq:       { nome: 'Lancha esportiva', len: 13, max: 30, w: 3.6, raio: 5, agua: 0, hp: 700, dx: -15, dz: -6, manter: true },
  barco_mil:      { nome: 'Bote militar', len: 9.3, max: 32, w: 4, raio: 4.3, agua: -0.7, hp: 900, dx: 15, dz: -6 },
  barco_assalto:  { nome: 'Lancha de assalto', len: 7.2, max: 42, w: 2.2, raio: 3.2, agua: 0.15, hp: 500, dx: -15, dz: -22 },
  barco_patrulha: { nome: 'Barco de patrulha', len: 11, max: 34, w: 3.5, raio: 5, agua: -0.9, hp: 1200, dx: 15, dz: -24, manter: true },
};
const pronto = {};

function criar(nome, x, z, yaw) {
  const B = BARCOS[nome], r = encaixar(nome, B.len, { clone: true, manter: !!B.manter }); if (!r) return null;
  const b = new Boat(x, z, yaw, 0xffffff);
  b._real = true; // (o novos.js não troca este pela lancha)
  b.T = { l: B.len, w: B.w, h: r.size.y, max: B.max, name: B.nome }; b.radius = B.raio; b.hp = b.maxHp = B.hp; b.especial = true;
  const old = b.model, g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  r.holder.position.y = B.agua; body.add(r.holder);
  const wheel = new THREE.Group(); body.add(wheel);
  g.userData = { body, paint: new THREE.MeshStandardMaterial(), wheel, real: true };
  g.position.copy(old.position); g.rotation.copy(old.rotation);
  G.scene.remove(old); G.scene.add(g); b.model = g;
  G.cars.push(b); return b;
}
// água funda o bastante para o casco
function fundo(x, z, len) { for (let k = 0; k < 40; k++, z += 4) if (WATER_Y - terrainH(x, z) > 2.2 && WATER_Y - terrainH(x, z + len / 2) > 2.2) return z; return z; }

const FILA = Object.keys(BARCOS); let tIni = 6, carregando = false, feito = false;
function proximo() {
  if (G.leve) return; // [celular] iate e barcos decorativos (~1,1 MB) não carregam no celular (memória)
  const n = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!n) return;
  pronto['_' + n] = true; carregando = true;
  loadGLTF('n_' + n, '/jogo/assets/unity/barcos/' + n + '.glb').then(g => { if (g) pronto[n] = true; carregando = false; setTimeout(proximo, 300); });
}
onFrame(dt => {
  if (!G.started || feito) return;
  if (!pronto._ini) { if ((tIni -= dt) > 0) return; pronto._ini = true; proximo(); return; }
  if (carregando || !FILA.every(n => pronto[n] || pronto['_' + n])) return;
  const pier = G.world?.pier; if (!pier) return;
  feito = true;
  for (const n of FILA) {
    if (!pronto[n]) continue; const B = BARCOS[n];
    try { const x = pier.x + B.dx, z = fundo(x, pier.z1 + B.dz, B.len); criar(n, x, z, 0); } catch (e) { console.warn('[barcos]', n, e); }
  }
});
