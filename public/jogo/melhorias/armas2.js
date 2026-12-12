// =====================================================================================
// ARMAS NOVAS DO JOGO DA UNITY (o que faltava do PlayerWeapons.cs): Fuzil M4, Scorpion Evo 3, Revólver Magnum,
// Fuzil Calibre .50, Carabina com luneta, Faca de combate e SMGs duplas.
//
//  • Números (dano, cadência, pente) em weapons.js; braços e arma em 1ª pessoa em melhorias/fpsreal.js (tabela ARMAS);
//    preço na loja Armas & Cia (interiors.js).
//  • 3ª pessoa: a arma na mão é tirada do MESMO arquivo da 1ª pessoa (só as peças da arma, na pose parada, "assadas"
//    numa malha parada com o cano para a frente). Só baixa quando a arma está na mão; no celular (G.leve) não baixa —
//    fica a arma parecida feita à mão (M4/carabina = fuzil, Scorpion/duplas = submetralhadora, Magnum = pistola...).
//  • Sons: M4 (Free Firearm Sound Library, CC0), Magnum e .50 (Freesound, CC0) — assets/unity/armas2/ e sons/unity/50cal.
//    Scorpion e duplas usam o som da submetralhadora; a carabina usa o tiro da M4 mais grave. Nada da pasta "ArmasReais"
//    sem origem (pistola_*, smg_*, fuzil_*, escopeta_*, sniper_*).
//  • Faca: golpe rápido para a frente (fora do combo de socos), com o corte da katana.
//  • Luneta (.50 e carabina): na mira, em 1ª pessoa, a arma some e a câmera aproxima.
//  Modelos: Sketchfab, CC BY 4.0 — ver assets/unity/armas2/CREDITOS.txt.
//  Console: G.armas2.dar() dá todas com munição; G.armas2.dar('m4') só uma; G.armas2.estado().
// =====================================================================================
import { G, THREE, ASSETS, SkeletonUtils, playSample, hasSound, loadSoundFiles } from '../engine.js';
import { WEAPONS, shoot } from '../weapons.js';
import { buildWeaponModel } from '../models.js';
import { onFrame, rnd } from './fx.js';

const V3 = THREE.Vector3;
export const NOVAS = ['m4', 'scorpion', 'magnum', 'cal50', 'carabina', 'faca', 'dual'];
// 3ª pessoa: comprimento real (m), onde fica o cabo (0 = traseira, 1 = boca), peças a ignorar, arma parecida enquanto baixa
const TERC = {
  m4:       { len: 0.84, grip: 0.36, parecida: 'metralhadora', sem: /Mag2|001$/ }, // (pente reserva da recarga fica solto)
  scorpion: { len: 0.62, grip: 0.42, parecida: 'smg' },
  magnum:   { len: 0.3, grip: 0.18, parecida: 'pistola', sem: /bullet/i },
  cal50:    { len: 1.45, grip: 0.33, parecida: 'sniper' },
  carabina: { len: 0.9, grip: 0.33, parecida: 'sniper' },
  faca:     { len: 0.3, grip: 0.1, parecida: null },
  dual:     { len: 0.36, grip: 0.3, parecida: 'smg', sem: /_2_/ }, // na mão de fora aparece uma só
};
const BRACO = /arm|sleeve|glove|hand|knuckle|cloth|watch|body|shirt/i;

// ---------------------------------------------------------------- sons
const A2 = '../unity/armas2/'; // (loadSoundFiles busca em assets/sons/<pasta>/)
const SOM = {
  m4:       { perto: [A2 + 'm4_a', A2 + 'm4_b'], longe: [A2 + 'm4_longe_a'], vol: 0.85, wet: 0.3, reserva: 'fuzil' },
  carabina: { perto: [A2 + 'm4_a', A2 + 'm4_b'], longe: [A2 + 'm4_longe_a'], vol: 1, rate: 0.8, wet: 0.4, reserva: 'rifle' },
  magnum:   { perto: [A2 + 'magnum'], longe: [A2 + 'magnum'], vol: 1, wet: 0.4, reserva: 'pistola' },
  cal50:    { perto: ['unity/50cal'], longe: ['unity/50cal'], vol: 1.25, rate: 0.82, wet: 0.5, reserva: 'rifle', maxD: 380 },
  barco_mg: { perto: ['unity/50cal'], longe: ['unity/50cal'], vol: 0.7, rate: 1.08, wet: 0.2, reserva: 'fuzil', maxD: 300 },
};
let sonsPedidos = false;
function pedirSons() {
  if (sonsPedidos) return; sonsPedidos = true;
  loadSoundFiles(['m4_a', 'm4_b', 'm4_longe_a', 'magnum'], '../unity/armas2');
  loadSoundFiles(['50cal'], 'unity');
}
const pick = a => a[Math.floor(Math.random() * a.length)];
function tiro(kind, pos) {
  const T = SOM[kind]; if (!T) return false;
  const far = pos && G.camera && Math.hypot(pos.x - G.camera.position.x, pos.z - G.camera.position.z) > 45;
  const n = pick(far ? T.longe : T.perto), o = { pos, vol: T.vol * (far ? 0.7 : 1), rate: (T.rate || 1) * rnd(0.96, 1.04), wet: far ? T.wet * 0.5 : T.wet, maxD: T.maxD || 240 };
  if (hasSound(n) && playSample(n, o)) return true;
  return !!(T.reserva && playSample(T.reserva + (far && hasSound(T.reserva + '_longe') ? '_longe' : ''), o));
}
function instalarSom() { // o sfx.shot do engine pergunta primeiro ao G.somExtra.shot (melhorias/sons.js)
  const S = G.somExtra; if (!S || S._armas2) return;
  const orig = S.shot; S.shot = function (k, pos) { return tiro(k, pos) || (orig ? orig.apply(this, arguments) : false); }; S._armas2 = true;
}
G.somArmas2 = { pedir: pedirSons, tiro };

// ---------------------------------------------------------------- 3ª pessoa: arma "assada" do arquivo da 1ª pessoa
const MODELO = {}, estado = {}; // id -> Group pronto | 'baixando'/'pronto'/'falhou'
function clipeParado(A, g) {
  if (A.cortes) { const m = /Idle:(\d+)-(\d+)/.exec(A.cortes), base = g.animations[0]; if (m && base) return THREE.AnimationUtils.subclip(base, 'Idle', +m[1], Math.max(+m[1] + 1, +m[2]), 30); }
  return g.animations.find(c => /(^|\|)idle$/i.test(c.name)) || g.animations[0] || null;
}
function assar(id) {
  const A = G.fpReal?.ARMAS?.[id], T = TERC[id], g = A && ASSETS.gltf['fp_' + A.f]; if (!g) return null;
  const model = SkeletonUtils.clone(g.scene), c = clipeParado(A, g);
  if (c) { const mx = new THREE.AnimationMixer(model); mx.clipAction(c).play(); mx.update(0.15); }
  model.updateMatrixWorld(true);
  const partes = [], todos = [], braco = new V3(); let nb = 0; const v = new V3();
  model.traverse(o => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    const nome = (o.name || '') + ' ' + (o.material?.name || '');
    const pos = o.geometry.attributes.position;
    if (BRACO.test(nome)) { const passo = Math.max(1, Math.floor(pos.count / 400)); for (let i = 0; i < pos.count; i += passo) { o.getVertexPosition(i, v); braco.add(v.applyMatrix4(o.matrixWorld)); nb++; } return; }
    if (T.sem && T.sem.test(o.name)) return;
    const P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; if (i % 3 === 0) todos.push(v.clone()); }
    partes.push({ o, P });
  });
  if (todos.length < 8) return null;
  // eixo do cano: direção mais comprida da arma (PCA 3D por iteração); a boca fica longe dos braços
  const gc = todos.reduce((a, p) => a.add(p), new V3()).multiplyScalar(1 / todos.length);
  const C = [0, 0, 0, 0, 0, 0]; for (const p of todos) { const x = p.x - gc.x, y = p.y - gc.y, z = p.z - gc.z; C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z; }
  const ax = new V3(1, 0.1, 0.1).normalize();
  for (let k = 0; k < 40; k++) ax.set(C[0] * ax.x + C[1] * ax.y + C[2] * ax.z, C[1] * ax.x + C[3] * ax.y + C[4] * ax.z, C[2] * ax.x + C[4] * ax.y + C[5] * ax.z).normalize();
  // a boca fica do lado oposto à mão direita (o meio da arma está sempre à frente do cabo); sem o osso, longe dos braços
  let mao = null; model.traverse(o => { if (!mao && o.isBone && /^(RightHand|R_palm|DEF-hand\.R|ORG-hand\.R|R_wrist_\d+)$/.test(o.name)) mao = o; });
  const ref = mao ? mao.getWorldPosition(new V3()) : nb ? braco.multiplyScalar(1 / nb) : null;
  if (ref && ax.dot(gc.clone().sub(ref)) < 0) ax.negate();
  const up = new V3(0, 1, 0).addScaledVector(ax, -ax.y); if (up.lengthSq() < 1e-6) up.set(1, 0, 0); up.normalize();
  const sd = new V3().crossVectors(up, ax).normalize();
  // acerto fino: o eixo mais comprido pende com pente/coronha; deita a arma no ângulo (±25°) em que ela fica mais baixa
  { let melhor = Infinity, ang = 0; const hs = new Float32Array(todos.length), a2 = new V3(), u2 = new V3();
    for (let d = -25; d <= 25; d++) {
      const r = d * Math.PI / 180; u2.copy(up).multiplyScalar(Math.cos(r)).addScaledVector(ax, -Math.sin(r));
      for (let i = 0; i < todos.length; i++) hs[i] = u2.x * (todos[i].x - gc.x) + u2.y * (todos[i].y - gc.y) + u2.z * (todos[i].z - gc.z);
      hs.sort(); const alt = hs[Math.floor(hs.length * 0.98)] - hs[Math.floor(hs.length * 0.02)]; if (alt < melhor - 1e-9) { melhor = alt; ang = r; }
    }
    a2.copy(ax).multiplyScalar(Math.cos(ang)).addScaledVector(up, Math.sin(ang)); u2.copy(up).multiplyScalar(Math.cos(ang)).addScaledVector(ax, -Math.sin(ang));
    ax.copy(a2).normalize(); up.copy(u2).normalize(); }
  const inv = new THREE.Matrix4().makeBasis(sd, up, ax).invert(); // modelo -> arma (x lado, y cima, z cano)
  // medidas no espaço da arma (sem 1% das pontas)
  const zs = [], b = new THREE.Box3();
  for (const p of todos) { v.copy(p).sub(gc).applyMatrix4(inv); zs.push(v.z); b.expandByPoint(v); }
  zs.sort((a, c) => a - c); const k4 = Math.floor(zs.length * 0.01), L = Math.max(1e-5, zs[zs.length - 1 - k4] - zs[k4]);
  const s = T.len / L, ctr = b.getCenter(new V3()), h = (b.max.y - b.min.y) * s;
  const off = new V3(0, h * 0.18, -(T.grip - 0.5) * T.len); // o cabo fica na origem (mão), como no models.js
  const nm = new THREE.Matrix3(), grupo = new THREE.Group();
  for (const { o, P } of partes) {
    const geo = new THREE.BufferGeometry(), n = P.length / 3, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { v.set(P[i * 3] - gc.x, P[i * 3 + 1] - gc.y, P[i * 3 + 2] - gc.z).applyMatrix4(inv).sub(ctr).multiplyScalar(s).add(off); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
    const src = o.geometry;
    if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv);
    if (src.index) geo.setIndex(src.index);
    if (src.attributes.normal && !o.isSkinnedMesh) { // peça rígida: gira as normais junto
      nm.getNormalMatrix(o.matrixWorld); const N = src.attributes.normal, on = new Float32Array(n * 3), r3 = new THREE.Matrix3().setFromMatrix4(inv);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(N, i).applyMatrix3(nm).applyMatrix3(r3).normalize(); on[i * 3] = v.x; on[i * 3 + 1] = v.y; on[i * 3 + 2] = v.z; }
      geo.setAttribute('normal', new THREE.BufferAttribute(on, 3));
    } else geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, o.material); m.castShadow = true; m.receiveShadow = true; grupo.add(m);
  }
  const muzzle = new THREE.Object3D(); muzzle.name = 'muzzle'; muzzle.position.set(0, h * 0.3, T.len * (1 - T.grip)); grupo.add(muzzle);
  grupo.userData.a2 = id;
  return grupo;
}
function pedir3P(id) {
  if (estado[id] || G.leve || !G.fpReal?.ARMAS?.[id]) return;
  estado[id] = 'baixando'; G.fpReal.pedir(id); // mesmo arquivo da 1ª pessoa (baixa uma vez só)
}
function conferir() {
  for (const id of NOVAS) {
    if (estado[id] !== 'baixando') continue;
    const A = G.fpReal.ARMAS[id];
    if (ASSETS.gltf['fp_' + A.f]) { try { MODELO[id] = assar(id); } catch (e) { console.warn('[armas2] 3ª pessoa', id, e); } estado[id] = MODELO[id] ? 'pronto' : 'falhou'; if (MODELO[id]) icone(id, MODELO[id]); }
    else if (G.fpReal.tem && !G.fpReal.tem(id)) estado[id] = 'falhou';
  }
}
// faca feita à mão (enquanto baixa / no celular)
function facaSimples() {
  const g = new THREE.Group(), aco = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.3 }), cabo = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.7 });
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.03, 0.19).translate(0, 0.005, 0.12), aco), c = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.11).translate(0, 0, -0.02), cabo);
  l.castShadow = c.castShadow = true; g.add(l, c); return g;
}
const reservas = {};
function modeloPara(id) {
  if (MODELO[id]) return { m: MODELO[id].clone(), real: true };
  const p = TERC[id]?.parecida;
  if (!reservas[id]) reservas[id] = p ? buildWeaponModel(p) : facaSimples();
  return { m: reservas[id].clone(), real: false };
}
function naMao(m, P) {
  const id = m?.heldWeapon, holder = m?.parts?.gun; if (!holder || !TERC[id]) return;
  pedir3P(id); // (só na 1ª vez que alguém aparece com ela na mão; no celular não baixa)
  let w = holder.children.find(c => c.userData.a2w);
  const quer = (MODELO[id] ? 'r:' : 'p:') + id;
  if (!w || w.userData.a2w !== quer) {
    if (w) holder.remove(w);
    const { m: novo } = modeloPara(id); novo.userData.a2w = quer; w = novo; holder.add(w); holder.visible = true;
    for (const c of holder.children) if (c !== w) c.visible = false; // o modelo vazio que o models.js guardou para o id novo
    m.muzzle = w.getObjectByName('muzzle') || m.muzzle;
  }
  if (id === 'faca') { // estocada: vai para a frente e volta
    const t = P?.swingT > 0 ? Math.sin((1 - P.swingT / (WEAPONS.faca.swing || 0.3)) * Math.PI) : 0;
    w.position.set(0, 0, t * 0.22); w.rotation.set(-t * 0.4, 0, 0);
  }
}

// ---------------------------------------------------------------- ícones (silhueta branca, igual ao hud.js)
function icone(id, g) {
  const I = window.__weaponIcons; if (!I || G.leve) return;
  try {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(220, 90); r.setClearColor(0, 0);
    const sc = new THREE.Scene(); sc.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff }); sc.add(g.clone());
    const box = new THREE.Box3().setFromObject(sc), c = box.getCenter(new V3()), s = box.getSize(new V3());
    const half = Math.max(s.z / 2 / (220 / 90), s.y / 2) * 1.08, cam = new THREE.OrthographicCamera(-half * 220 / 90, half * 220 / 90, half, -half, 0.01, 10);
    cam.position.set(c.x + 2, c.y, c.z); cam.lookAt(c); r.render(sc, cam); I[id] = r.domElement.toDataURL('image/png');
    r.dispose(); r.forceContextLoss?.();
  } catch (e) { console.warn('[armas2] ícone', e); }
}
let iconesOk = false;
function iconesReserva() { // até a arma de verdade baixar: ícone da parecida (no celular, o emoji)
  const I = window.__weaponIcons; if (!I) return; iconesOk = true;
  for (const id of NOVAS) { const p = TERC[id].parecida; if (!G.leve && p && I[p]) I[id] = I[p]; else delete I[id]; }
}

// ---------------------------------------------------------------- faca: golpe próprio (fora do combo de socos)
function golpeFaca(P) {
  const W = WEAPONS.faca;
  P.swingT = W.swing; P.aimT = 0.5;
  const dir = G.camera.getWorldDirection(new V3()); dir.y = 0; dir.normalize();
  P.yaw = Math.atan2(dir.x, dir.z); if (P.model?.root) P.model.root.rotation.y = P.yaw;
  const R = window.__vm?.rig; if (R?.real && R.id === 'faca') G.fpReal.tiro(R); // estocada em 1ª pessoa
  setTimeout(() => { if (!P.dead && P.weapon === 'faca') shoot(P, P.pos.clone().setY(P.pos.y + 1.2), dir, 'faca'); }, 90);
  return W.rate;
}

// ---------------------------------------------------------------- quadro a quadro
let tConf = 0;
onFrame(dt => {
  const P = G.player; if (!P) return;
  instalarSom();
  if (!iconesOk) iconesReserva();
  const C = G.combo; if (C && !C._faca) { const orig = C.ataque; C._faca = true; C.ataque = function (Pl, w) { return (w ?? Pl?.weapon) === 'faca' ? golpeFaca(Pl) : orig.apply(this, arguments); }; }
  if ((tConf -= dt) <= 0) { tConf = 0.25; if (NOVAS.some(id => P.has?.(id))) pedirSons(); conferir(); }
  if (P.model) naMao(P.model, P);
  for (const pr of G.mp?.list?.() || []) naMao(pr.model || pr.m, null);
  // luneta (.50 e carabina): aproxima a câmera na mira em 1ª pessoa (a arma some no fpsreal.js/viewmodel.js)
  const W = WEAPONS[P.weapon];
  if (W?.luneta && G.fp && G.mouse.right && !P.inCar && !P.dead && G.camera) { const c = G.camera; c.fov += (W.luneta - c.fov) * Math.min(1, dt * 14); c.updateProjectionMatrix(); }
});

// ---------------------------------------------------------------- console
G.armas2 = {
  NOVAS, TERC, MODELO,
  dar(id) { const P = G.player; for (const w of id ? [id] : NOVAS) { if (!WEAPONS[w]) continue; if (WEAPONS[w].melee) { P.weapons[w] = Infinity; P.mag[w] = Infinity; } else P.give(w, (WEAPONS[w].mag || 1) * 4); } if (id) P.equip(id); }, // (como a loja faz)
  estado: () => Object.fromEntries(NOVAS.map(id => [id, { terceira: estado[id] || '-', primeira: G.fpReal?.pronto?.(id) ? 'pronto' : '-' }])),
  reassar(id) { delete MODELO[id]; estado[id] = 'baixando'; }, // depois de mexer em TERC pelo console
};
