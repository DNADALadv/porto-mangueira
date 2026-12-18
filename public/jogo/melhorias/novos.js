// Battle Boys — MODELOS REAIS do Sketchfab (CC BY 4.0, ver assets/novos/LICENCAS.txt):
// helicóptero EC 135, lancha, jet-ski e ônibus urbano trocam o modelo antigo (feito à mão) sem mexer na física.
// Também registra as armas novas (revólver S&W 686 na pistola, MP5 na submetralhadora).
import { G, THREE, ASSETS, loadGLTF, SkeletonUtils } from '../engine.js';
import { REAL_GUN } from '../models.js';
import { Boat } from '../boat.js';
import { onFrame } from './fx.js';

export const NOVOS = ['oscar', 'ec135', 'lancha', 'jetski', 'onibus', 'dragao_mont', 'nemesis', 'mp5', 'revolver']; // [battle] bichos/T-rex já carregam pelo serra.js (antes baixava e decodificava 2x)
export const pronto = {};
for (const n of NOVOS) loadGLTF('n_' + n, `assets/novos/${n}.glb`).then(g => { if (g) pronto[n] = true; if (n === 'mp5' || n === 'revolver') ASSETS.gltf['x_' + n] = g; });
// armas: a submetralhadora vira a MP5 (o resto continua)
// (o revólver S&W ficou mal posicionado na mão em 1ª pessoa: a pistola continua a própria do jogo)
REAL_GUN.smg = { f: 'mp5', len: 0.68, grip: 0.42 };

// ---------------------------------------------------------------- encaixe genérico
// devolve o modelo centralizado, apoiado no chão, com a frente em +Z e o comprimento pedido
const AJUSTE = { ec135: { yaw: 0 }, lancha: { yaw: 0 }, jetski: { yaw: 0 }, onibus: { yaw: 0 } }; // giro extra se a frente vier trocada
G.ajusteNovos = AJUSTE; // dá para ajustar pelo console
export function encaixar(nome, comp, { clone = false, altura = 0, manter = false } = {}) {
  const g = ASSETS.gltf['n_' + nome]; if (!g) return null;
  const inner = clone ? SkeletonUtils.clone(g.scene) : g.scene.clone(true);
  // tira peças de cenário que vêm junto (mar, céu, esteira de água): muito maiores que o resto do modelo
  { inner.updateMatrixWorld(true); const L = []; inner.traverse(o => { if (o.isMesh) { const sz = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); L.push([o, Math.max(sz.x, sz.y, sz.z)]); } });
    const d = L.map(x => x[1]).sort((a, b) => a - b), p75 = d[Math.floor(d.length * 0.75)] || 0;
    if (L.length > 3 && !manter) for (const [o, m] of L) if (m > p75 * 3) o.parent.remove(o); }
  const holder = new THREE.Group(), turn = new THREE.Group(); turn.add(inner); holder.add(turn);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3());
  turn.rotation.y = (altura ? 0 : size.x > size.z ? -Math.PI / 2 : 0) + (AJUSTE[nome]?.yaw || 0); // eixo comprido vira o Z (personagem em pé: não gira)
  turn.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(turn), s2 = b2.getSize(new THREE.Vector3()), c2 = b2.getCenter(new THREE.Vector3());
  const k = altura ? altura / Math.max(s2.y, 0.01) : comp / Math.max(s2.z, 0.01); holder.scale.setScalar(k); // altura: personagem em pé
  turn.position.set(-c2.x, -b2.min.y, -c2.z);
  inner.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (/dragao|trex/.test(nome) && o.material?.alphaTest) { o.material = o.material.clone(); o.material.alphaTest = 0; o.material.transparent = false; } } }); // [battle] recorte por alpha apagava o corpo do dragão
  return { holder, inner, anims: g.animations, size: s2.clone().multiplyScalar(k) };
}

// ---------------------------------------------------------------- helicóptero EC 135
function trocarHeli(h) {
  const r = encaixar('ec135', 12.4, { clone: true }); if (!r) return false;
  const old = h.model, g = new THREE.Group(), body = new THREE.Group(); g.add(body); body.add(r.holder);
  const dummy = () => new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.01, 3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 })); disc.visible = false;
  g.userData = { body, rotor: dummy(), trot: dummy(), disc, paint: new THREE.MeshStandardMaterial(), real: true };
  body.add(g.userData.rotor, g.userData.trot, disc);
  if (r.anims?.length) {
    // [battle] só as trilhas de peças que ainda existem (as de cenário foram tiradas; antes enchia o console de avisos)
    const clip = r.anims[0].clone(); clip.tracks = clip.tracks.filter(t => r.inner.getObjectByName(THREE.PropertyBinding.parseTrackName(t.name).nodeName));
    if (clip.tracks.length) { const mx = new THREE.AnimationMixer(r.inner); mx.clipAction(clip).play(); g.userData.mixer = mx; g.userData.lastRot = 0; }
  }
  g.position.copy(old.position); g.rotation.copy(old.rotation);
  G.scene.remove(old); G.scene.add(g); h.model = g; h._real = true;
  return true;
}
// ---------------------------------------------------------------- lancha e jet-ski
function trocarBarco(b) {
  const jet = !!b.jet, r = encaixar(jet ? 'jetski' : 'lancha', jet ? 3.3 : 7.4, { clone: true }); if (!r) return false;
  const old = b.model, g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  r.holder.position.y = jet ? -0.25 : -0.55; // linha d'água
  body.add(r.holder);
  const wheel = new THREE.Group(); body.add(wheel);
  g.userData = { body, paint: new THREE.MeshStandardMaterial(), wheel, real: true };
  g.position.copy(old.position); g.rotation.copy(old.rotation);
  G.scene.remove(old); G.scene.add(g); b.model = g; b._real = true;
  return true;
}
// jet-ski: a mesma lancha da física, menor, mais rápida e mais solta
export function criarJetski(x, z, yaw = 0) {
  const b = new Boat(x, z, yaw, 0xffffff);
  b.jet = true; b.T = { l: 3.3, w: 1.2, h: 1.1, max: 44, name: 'Jet-ski', bike: false }; b.radius = 1.8; b.hp = b.maxHp = 220;
  G.cars.push(b); return b;
}
// ---------------------------------------------------------------- ônibus
function trocarOnibus(c) {
  const r = encaixar('onibus', c.T.l, { clone: true }); if (!r) return false;
  const u = c.model.userData, body = u.body;
  // esconde a carroceria feita à mão e põe o ônibus real no lugar (mantém o grupo para a física/rodas)
  body.traverse(o => { if (o.isMesh) o.visible = false; });
  body.add(r.holder); u.wheels = []; c._real = true;
  return true;
}

let check = 0, jetsFeitos = false;
onFrame(dt => {
  if ((check -= dt) > 0) return; check = 0.8;
  const all = [...(G.cars || [])];
  for (const p of G.mp?.peers?.values?.() || []) if (p.veh) all.push(p.veh);
  for (const c of all) {
    if (c._real || c._realTried) continue;
    if (c.heli && pronto.ec135) c._realTried = !trocarHeli(c) ? true : false;
    else if (c.boat && pronto[c.jet ? 'jetski' : 'lancha']) c._realTried = !trocarBarco(c) ? true : false;
    else if (c.T?.bus && pronto.onibus && c.model?.userData?.body) c._realTried = !trocarOnibus(c) ? true : false;
  }
  // jet-skis no píer (ao lado das lanchas)
  if (!jetsFeitos && pronto.jetski && G.world) {
    const lanchas = (G.cars || []).filter(c => c.boat && !c.jet && !c.remote);
    if (lanchas.length) { jetsFeitos = true; for (let i = 0; i < Math.min(3, lanchas.length); i++) { const l = lanchas[i], lado = Math.sign(l.pos.x - (G.world.pier?.x ?? l.pos.x - 1)) || 1; criarJetski(l.pos.x + lado * 4.4, l.pos.z, l.yaw); /* [battle] do lado de fora da lancha (antes ficava colado nela e no píer) */ } }
  }
});
// rotor do helicóptero real: a animação do modelo acompanha a velocidade do rotor do jogo
onFrame(dt => {
  for (const h of G.cars || []) {
    const u = h.model?.userData; if (!u?.real || !u.mixer) continue;
    const a = u.rotor.rotation.y, d = Math.abs(a - (u.lastRot || 0)); u.lastRot = a;
    u.mixer.update(Math.min(0.2, d * 0.02 + (h.driver ? dt * 0.5 : 0)));
  }
});
