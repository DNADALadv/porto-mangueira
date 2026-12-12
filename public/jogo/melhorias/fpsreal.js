// Battle Boys — ARMAS E BRAÇOS REAIS EM 1ª PESSOA (tecla C), do projeto da Unity. Braços com luva e manga, arma de
// verdade e animações de verdade: sacar, parado, andar, correr, atirar e recarregar (a recarga é acelerada/freada
// para durar o mesmo tempo da recarga do jogo). Sketchfab, CC BY 4.0 — créditos em assets/unity/LICENCAS.txt.
// Cada arma só é baixada quando o jogador entra em 1ª pessoa com ela; até chegar, fica a arma feita à mão de antes.
// Enquadramento igual ao do projeto da Unity: mede a arma na pose parada, acerta a escala pelo comprimento real e
// põe o meio dela num ponto fixo na frente do olho; a frente é a direção dos ombros para a arma.
import { G, THREE, ASSETS, loadGLTF, SkeletonUtils } from '../engine.js';
import { WEAPONS } from '../weapons.js';

// id da arma no jogo -> arquivo, comprimento real (m), alvo do meio da arma na câmera e cortes (quadros, 30/s)
const ARMAS = {
  pistola:      { f: 'fp_pistol', len: 0.21, alvo: [0.1, -0.12, -0.36] },
  smg:          { f: 'fp_uzi', len: 0.36, alvo: [0.12, -0.16, -0.58] },
  escopeta:     { f: 'fp_pump', len: 0.95, alvo: [0.14, -0.19, -0.72], cortes: 'Fire:0-25,Reload:26-72,Idle:103-123,Equip:124-140' },
  metralhadora: { f: 'fp_ak47', len: 0.88, alvo: [0.14, -0.18, -0.74] },
  /* sniper fica com a arma feita à mão: o modelo fp_sniper mostra o toco do ombro perto da câmera e a luneta é uma peça solta */
  minigun:      { f: 'fp_minigun', len: 0.95, alvo: [0.1, -0.27, -0.78], cortes: 'Fire:0-6,Idle:7-60,Reload:61-128,Equip:140-159' },
  // [armas2] armas novas (assets/unity/armas2/, créditos no CREDITOS.txt de lá). Conferidas desenhando a pose parada, o
  // tiro, a recarga e o saque no node (nenhuma peça a menos de 12 cm tampando o meio da tela).
  //   cam: usa a câmera do próprio arquivo (a M4 vem com a "FPS_Camera" do autor); alvo aí só serve para a mira (ADS)
  //   frente 'ombros': a frente é ombros → arma (a faca não tem cano; as duas SMGs lado a lado enganavam o eixo comprido)
  //   escala: multiplica a escala pelos ombros (0,38 m entre eles); luneta: na mira a arma some (zoom no armas2.js)
  m4:           { f: 'fp_m4', dir: 'armas2', len: 0.84, cam: true, desloca: [0.03, -0.015, -0.06], alvo: [0.068, -0.1, -0.22] },
  scorpion:     { f: 'fp_scorpion', dir: 'armas2', len: 0.82, alvo: [0.12, -0.17, -0.55] },
  magnum:       { f: 'fp_revolver', dir: 'armas2', len: 0.3, alvo: [0.1, -0.12, -0.38], cortes: 'Fire:0-13,Reload:14-222,Equip:223-268,Idle:270-295' },
  cal50:        { f: 'fp_50cal', dir: 'armas2', len: 1.45, alvo: [0.17, -0.22, -0.95], cortes: 'Fire:0-11,Reload:12-132,Equip:153-174,Idle:175-199', luneta: true },
  carabina:     { f: 'fp_carbine', dir: 'armas2', len: 0.9, alvo: [0.14, -0.18, -0.74], cortes: 'Fire:0-6,Reload:9-68,Equip:155-177,Idle:178-204', luneta: true },
  faca:         { f: 'fp_faca', dir: 'armas2', len: 0.3, alvo: [0.13, -0.17, -0.42], cortes: 'Fire:41-60,Equip:81-99,Idle:100-100', frente: 'ombros', escala: 0.55 },
  dual:         { f: 'fp_dual', dir: 'armas2', len: 0.36, alvo: [0, -0.16, -0.5], cortes: 'Fire:0-7,Reload:8-53,Equip:55-76,Idle:77-101', frente: 'ombros', escala: 1 },
};
const BRACO = /arm|sleeve|glove|hand|knuckle|cloth|watch|body|shirt/i;
const estado = {}; // f -> 'baixando' | 'pronto' | 'falhou'
const rigs = new Map(); // id da arma -> braços/arma já montados (reaproveitados na troca)

function nomeEstado(raw) {
  let n = raw.toLowerCase(); const b = n.lastIndexOf('|'); if (b >= 0) n = n.slice(b + 1);
  n = n.replace('rig_ue5_comando_', '').replace('ak_', '').replace('srifle_', '').replace(/^_+|_+$/g, '');
  return { equip: 'Equip', draw: 'Equip', idle: 'Idle', walk: 'Walk', run: 'Run', fire: 'Fire', shot_nosight: 'Fire', aim_fire: 'AimFire', reload: 'Reload', reload_full: 'ReloadFull' }[n] || null;
}
function clipes(A, g) {
  const out = {};
  if (A.cortes) {
    const base = g.animations[0]; if (!base) return out;
    for (const c of A.cortes.split(',')) { const [n, r] = c.split(':'), [a, b] = r.split('-').map(Number); out[n] = THREE.AnimationUtils.subclip(base, n, a, Math.max(a + 1, b), 30); }
  } else for (const c of g.animations) { const n = nomeEstado(c.name); if (n && !out[n]) out[n] = c; }
  return out;
}

const _box = new THREE.Box3(), _v = new THREE.Vector3();
// pontos da arma (sem os braços) na pose atual, em coordenadas do modelo
function pontosArma(model) {
  const pts = [];
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh || !o.visible || BRACO.test((o.name || '') + ' ' + (o.material?.name || ''))) return;
    const pos = o.geometry.attributes.position, passo = Math.max(1, Math.floor(pos.count / 1500));
    for (let i = 0; i < pos.count; i += passo) { o.getVertexPosition(i, _v); pts.push(_v.clone().applyMatrix4(o.matrixWorld)); }
  });
  return pts;
}
function ossosOmbro(model) {
  let l = null, r = null;
  model.traverse(o => { if (!o.isBone) return; const n = o.name; if (!l && /(upperarm_l|upper_?arm\.?l|l_arm|upperarm_L)/i.test(n) && !/pole/i.test(n)) l = o; if (!r && /(upperarm_r|upper_?arm\.?r|r_arm|upperarm_R)/i.test(n) && !/pole/i.test(n)) r = o; });
  return l && r ? [l.getWorldPosition(new THREE.Vector3()), r.getWorldPosition(new THREE.Vector3())] : null;
}
function ombros(model) { const o = ossosOmbro(model); return o ? o[0].clone().add(o[1]).multiplyScalar(0.5) : null; }

function bracos(model) { // centro dos braços (quando não acha os ossos dos ombros)
  const c = new THREE.Vector3(); let n = 0;
  model.traverse(o => { if (o.isMesh && BRACO.test((o.name || '') + ' ' + (o.material?.name || ''))) { const pos = o.geometry.attributes.position, passo = Math.max(1, Math.floor(pos.count / 500)); for (let i = 0; i < pos.count; i += passo) { o.getVertexPosition(i, _v); c.add(_v.applyMatrix4(o.matrixWorld)); n++; } } });
  return n ? c.multiplyScalar(1 / n) : null;
}
function montar(id) {
  const A = ARMAS[id], g = ASSETS.gltf['fp_' + A.f]; if (!g) return null;
  const model = SkeletonUtils.clone(g.scene), holder = new THREE.Group(), root = new THREE.Group();
  holder.add(model); root.add(holder);
  model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; if (o.material) { o.material = o.material.clone(); o.material.depthWrite = true; if (o.material.transparent && o.material.opacity > 0.9) o.material.transparent = false; } } if (o.isCamera) o.visible = false; if (o.isMesh && A.esconder && A.esconder.test(o.material?.name || '')) o.visible = false; });
  const mixer = new THREE.AnimationMixer(model), C = clipes(A, g), acts = {};
  for (const [n, c] of Object.entries(C)) acts[n] = mixer.clipAction(c);
  // pose parada para medir
  const parado = acts.Idle || acts.Walk || Object.values(acts)[0];
  if (parado) { parado.play(); mixer.update(0.15); }
  const pts = pontosArma(model); if (pts.length < 8) return null;
  const gc = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const sh = ombros(model);
  // frente: dos ombros para a arma (sem ombros: o eixo mais comprido da arma, apontando para longe do centro dos braços)
  // arquivo com a câmera do próprio autor: usa a visão dele (só acerta a escala pelo comprimento real da arma)
  let camAutor = null; if (A.cam) model.traverse(o => { if (!camAutor && (o.isCamera || /^camera/i.test(o.name))) camAutor = o; });
  if (camAutor) {
    camAutor.updateMatrixWorld(true);
    const inv = camAutor.matrixWorld.clone().invert(), pc = pts.map(p => p.clone().applyMatrix4(inv));
    const zs = pc.map(p => p.z).sort((a, b) => a - b), kk = Math.floor(zs.length * 0.04), lenC = Math.max(1e-4, zs[zs.length - 1 - kk] - zs[kk]);
    const sc = A.len / lenC, M = new THREE.Matrix4().makeScale(sc, sc, sc).multiply(inv);
    M.decompose(holder.position, holder.quaternion, holder.scale);
    if (A.desloca) holder.position.add(new THREE.Vector3(...A.desloca));
    const muzzle = new THREE.Object3D(); muzzle.position.set(0.1, -0.1, -0.9); root.add(muzzle);
    for (const n of ['Fire', 'AimFire', 'Equip', 'Reload', 'ReloadFull']) if (acts[n]) { acts[n].setLoop(THREE.LoopOnce); acts[n].clampWhenFinished = true; }
    const R = { real: true, g: root, model, mixer, acts, atual: null, muzzle, id, A, P: {}, hip: [0, 0, 0], ads: 0, sightY: 0, melee: !!WEAPONS[id]?.melee, recarregando: false, ocupadoAte: 0 };
    tocar(R, acts.Equip ? 'Equip' : 'Idle', 0.05);
    return R;
  }
  // frente = eixo do cano: a direção mais comprida da arma vista de cima (PCA), apontando para longe dos ombros/braços
  let cxx = 0, czz = 0, cxz = 0;
  for (const p of pts) { const dx = p.x - gc.x, dz = p.z - gc.z; cxx += dx * dx; czz += dz * dz; cxz += dx * dz; }
  const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz), fwd = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
  const tras = sh || bracos(model) || new THREE.Vector3(); if (fwd.dot(gc.clone().sub(tras)) < 0) fwd.negate(); if (A.inverte) fwd.negate(); /* (sniper: o centro dos braços fica na frente do meio da arma) */
  if (A.frente === 'ombros' && sh) { const f2 = gc.clone().sub(sh).setY(0); if (f2.lengthSq() > 1e-10) fwd.copy(f2.normalize()); } /* [armas2] */
  if (!(fwd.lengthSq() > 0.5)) fwd.set(0, 0, 1);
  // comprimento ao longo da frente (sem 4% das pontas: cápsulas e peças soltas)
  const proj = pts.map(p => p.dot(fwd)).sort((a, b) => a - b), k = Math.floor(proj.length * 0.04);
  const len = Math.max(1e-4, proj[proj.length - 1 - k] - proj[k]); let esc = A.len / len;
  // regra do projeto da Unity: se os ombros ficarem fora de 25-60 cm nessa escala, a medida da arma estava errada — usa os ombros
  // ([armas2] A.escala: sempre pelos ombros, vezes esse número)
  const os = ossosOmbro(model); if (os) { const d = os[0].distanceTo(os[1]); if (d > 1e-5 && (A.escala || d * esc < 0.25 || d * esc > 0.6)) esc = 0.38 / d * (+A.escala || 1); }
  // gira a frente para -Z (para onde a câmera olha), escala e põe o meio da arma no alvo
  const q = new THREE.Quaternion().setFromUnitVectors(fwd, new THREE.Vector3(0, 0, -1));
  holder.quaternion.copy(q); holder.scale.setScalar(esc);
  const gcCam = gc.clone().applyQuaternion(q).multiplyScalar(esc);
  holder.position.set(A.alvo[0] - gcCam.x, A.alvo[1] - gcCam.y, A.alvo[2] - gcCam.z);
  // boca do cano: frente da arma, na altura do meio
  const muzzle = new THREE.Object3D(); muzzle.position.set(A.alvo[0], A.alvo[1] + 0.03, A.alvo[2] - A.len * 0.55); root.add(muzzle);
  for (const n of ['Fire', 'AimFire', 'Equip', 'Reload', 'ReloadFull']) if (acts[n]) { acts[n].setLoop(THREE.LoopOnce); acts[n].clampWhenFinished = true; }
  const R = { real: true, g: root, model, mixer, acts, atual: null, muzzle, id, A, P: {}, hip: [0, 0, 0], ads: 0, sightY: 0, melee: !!WEAPONS[id]?.melee, recarregando: false, ocupadoAte: 0 };
  tocar(R, acts.Equip ? 'Equip' : 'Idle', 0.05);
  return R;
}

function tocar(R, n, fade = 0.12, ts = 1) {
  const a = R.acts[n]; if (!a) return false;
  const de = R.acts[R.atual];
  a.reset(); a.timeScale = ts; a.setEffectiveWeight(1); a.play();
  if (de && de !== a) a.crossFadeFrom(de, fade, false);
  R.atual = n; R.ocupadoAte = (a.loop === THREE.LoopOnce) ? performance.now() + (a.getClip().duration / ts) * 1000 - fade * 1000 : 0;
  return true;
}

// chamado pelo viewmodel.js
G.fpReal = {
  ARMAS, recarregar() { rigs.clear(); if (window.__vm) window.__vm.id = undefined; }, /* (para ajustar o enquadramento no console) */
  tem: id => !!ARMAS[id] && estado[ARMAS[id].f] !== 'falhou',
  pronto: id => !!ARMAS[id] && estado[ARMAS[id].f] === 'pronto',
  pedir(id) { // baixa em segundo plano; quando chega, o viewmodel remonta
    const A = ARMAS[id]; if (!A || estado[A.f]) return;
    estado[A.f] = 'baixando';
    loadGLTF('fp_' + A.f, '/jogo/assets/unity/' + (A.dir || 'fps') + '/' + A.f + '.glb').then(g => { estado[A.f] = g ? 'pronto' : 'falhou'; if (g && window.__vm) window.__vm.id = undefined; });
  },
  montar(id) {
    // [desempenho] cada arma é montada UMA vez (antes: clonava modelo + materiais e medida de novo a cada troca de arma);
    // na troca, reaproveita e toca o saque (Equip) de novo. Nada é descartado (modelo/geometria do glTF são compartilhados)
    const c = rigs.get(id);
    if (c) { c.mixer.stopAllAction(); c.atual = null; c.recarregando = false; c.ocupadoAte = 0; tocar(c, c.acts.Equip ? 'Equip' : 'Idle', 0.05); return c; }
    try { const r = montar(id); if (r) { rigs.set(id, r); G.precompilar?.(r.g); } return r; } catch (e) { console.warn('[fpsreal]', id, e); estado[ARMAS[id].f] = 'falhou'; return null; }
  },
  tiro(R) { if (R.recarregando) return; if (!tocar(R, 'Fire', 0.03)) return; },
  atualizar(R, dt, P, moving, running, ads, VM) {
    const W = WEAPONS[R.id] || {}, agora = performance.now();
    // recarga: dura o mesmo que a do jogo
    if (P.reloading > 0 && !R.recarregando) {
      R.recarregando = true; const a = R.acts.Reload || R.acts.ReloadFull;
      if (a) tocar(R, R.acts.Reload ? 'Reload' : 'ReloadFull', 0.1, a.getClip().duration / Math.max(0.3, W.reload || 1.5));
    } else if (!(P.reloading > 0)) R.recarregando = false;
    // parado / andando / correndo (quando não está no meio de um tiro, recarga ou saque)
    if (!R.recarregando && agora > R.ocupadoAte) {
      const quer = moving && running && R.acts.Run ? 'Run' : moving && R.acts.Walk ? 'Walk' : 'Idle';
      if (R.atual !== quer) tocar(R, quer, 0.2);
    }
    R.mixer.update(dt);
    // mira (botão direito): traz a arma para o meio da tela; balanço e coice leves por cima da animação
    const g = R.g;
    VM.bobT += dt * (moving ? (running ? 13 : 8.5) : 1.4);
    const amp = (moving && !R.acts.Walk ? (running ? 0.012 : 0.006) : 0.0012) * (1 - VM.ads * 0.85);
    VM.swayX += ((G.mouse.swayX || 0) * -0.00045 - VM.swayX) * Math.min(1, dt * 7); G.mouse.swayX = 0;
    VM.swayY += ((G.mouse.swayY || 0) * 0.00045 - VM.swayY) * Math.min(1, dt * 7); G.mouse.swayY = 0;
    const sx = THREE.MathUtils.clamp(VM.swayX, -0.02, 0.02), sy = THREE.MathUtils.clamp(VM.swayY, -0.02, 0.02);
    g.position.set(-R.A.alvo[0] * VM.ads + Math.sin(VM.bobT) * amp + sx, (-R.A.alvo[1] - 0.05) * VM.ads - Math.abs(Math.cos(VM.bobT)) * amp + sy - VM.wall * 0.05, VM.kick * 0.02 + VM.wall * 0.1);
    g.rotation.set(VM.kick * 0.03 + sy * 2 + VM.wall * 0.5, sx * -2, 0);
    VM.root.visible = !(ads && (R.id === 'sniper' || R.A.luneta) && VM.ads > 0.85); // na luneta a arma some
  },
};
