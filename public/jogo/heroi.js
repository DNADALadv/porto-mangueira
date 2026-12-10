// Personagem do jogador: homem de pele clara com roupa preta (Quaternius "Universal Base Characters", CC0)
// + animações reais da "Universal Animation Library" (Quaternius, CC0), convertidas para o esqueleto dele.
import { G, THREE, ASSETS } from './engine.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const HEROI_ARQ = {
  heroi: '/jogo/assets/personagens/heroi/Superhero_Male.gltf',
  heroi_cabelo: '/jogo/assets/personagens/heroi/Hair_SimpleParted.gltf',
  heroi_anim: '/jogo/assets/personagens/heroi/animacoes.glb',
};
export const temHeroi = () => !!(ASSETS.gltf.heroi && ASSETS.gltf.heroi_anim);

// esqueleto do personagem (estilo Unreal) <- esqueleto das animações (estilo Rigify)
// (o carregador tira os pontos dos nomes: 'DEF-upper_arm.L' vira 'DEF-upper_armL')
const MAP = {
  pelvis: 'DEF-hips', spine_01: 'DEF-spine001', spine_02: 'DEF-spine002', spine_03: 'DEF-spine003', neck_01: 'DEF-neck', Head: 'DEF-head',
};
for (const [s, S] of [['l', 'L'], ['r', 'R']]) {
  Object.assign(MAP, {
    ['clavicle_' + s]: 'DEF-shoulder' + S, ['upperarm_' + s]: 'DEF-upper_arm' + S, ['lowerarm_' + s]: 'DEF-forearm' + S, ['hand_' + s]: 'DEF-hand' + S,
    ['thigh_' + s]: 'DEF-thigh' + S, ['calf_' + s]: 'DEF-shin' + S, ['foot_' + s]: 'DEF-foot' + S, ['ball_' + s]: 'DEF-toe' + S,
  });
  for (const f of ['index', 'middle', 'ring', 'pinky']) for (let i = 1; i <= 3; i++) MAP[`${f}_0${i}_${s}`] = `DEF-f_${f}0${i}${S}`;
  for (let i = 1; i <= 3; i++) MAP[`thumb_0${i}_${s}`] = `DEF-thumb0${i}${S}`;
}
// nome no jogo -> animação da biblioteca
const CLIPES = { Idle: 'Idle_Loop', Walk: 'Walk_Loop', Run: 'Jog_Fwd_Loop', Sprint: 'Sprint_Loop', Jab: 'Punch_Jab', Cross: 'Punch_Cross', Roll: 'Roll', Jump: 'Jump_Loop', Hit: 'Hit_Chest', Drive: 'Driving_Loop', Swim: 'Swim_Fwd_Loop', Fly: 'Spell_Simple_Idle_Loop', Hover: 'Swim_Idle_Loop', Interact: 'Interact' }; // [battle] Fly = braço esticado (voo do herói), Hover = flutuando

let clipsProntos = null; const cacheClipes = {};
function skinned(o) { let s = null; o.traverse(x => { if (!s && x.isSkinnedMesh) s = x; }); return s; }
// conversão de animação entre esqueletos diferentes: cada osso do personagem gira, no mundo, o mesmo tanto
// que o osso correspondente gira a partir da pose em T (assim não importa como cada esqueleto foi montado)
export function retargetarPara(chave, cena, nomes, alinhar) { /* [pedestres] mesma conversão para outro personagem com ossos de mesmo nome */
  if (cacheClipes[chave]) return cacheClipes[chave];
  // [desempenho] personagens MakeHuman com o mesmo esqueleto (nomes + giros de repouso iguais) dão a MESMA conversão:
  // calcula uma vez e reaproveita (antes cada pedestre novo refazia tudo = engasgo de centenas de ms)
  const ass = assinatura(cena, nomes, alinhar);
  if (ass && cacheAssin.has(ass)) return (cacheClipes[chave] = cacheAssin.get(ass));
  const salvo = clipsProntos; clipsProntos = null;
  try { cacheClipes[chave] = retargetar(cena, nomes, alinhar); } finally { clipsProntos = salvo; }
  if (ass) cacheAssin.set(ass, cacheClipes[chave]);
  return cacheClipes[chave];
}
const cacheAssin = new Map(), _qa0 = new THREE.Quaternion(), _pa0 = new THREE.Vector3();
function assinatura(cena, nomes, alinhar) {
  if (!cena) return null;
  const ossos = []; cena.updateMatrixWorld(true);
  cena.traverse(o => { if (o.isBone) ossos.push(o); });
  if (!ossos.length) return null;
  const r = v => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const partes = ossos.map(b => {
    const q = b.quaternion, raiz = !b.parent?.isBone; // osso raiz: giro no mundo do pai também conta
    if (raiz && b.parent) b.parent.getWorldQuaternion(_qa0); else _qa0.identity();
    const d = _pa0.copy(b.position).normalize(); // direção do osso no pai (o "alinhar" usa as direções dos braços)
    return b.name + ':' + [q.x, q.y, q.z, q.w, d.x, d.y, d.z, ...(raiz ? [_qa0.x, _qa0.y, _qa0.z, _qa0.w] : [])].map(r).join(',');
  }).sort();
  return (alinhar ? 'A|' : 'T|') + (nomes || []).join(',') + '|' + partes.join(';');
}
function retargetar(cena, nomes, alinhar) {
  if (clipsProntos) return clipsProntos;
  const src = ASSETS.gltf.heroi_anim, S = SkeletonUtils.clone(src.scene), T = SkeletonUtils.clone(cena || ASSETS.gltf.heroi.scene);
  const mixer = new THREE.AnimationMixer(S);
  const qWorld = o => o.getWorldQuaternion(new THREE.Quaternion());
  const pose = (clip, t) => { mixer.stopAllAction(); const a = mixer.clipAction(clip); a.play(); mixer.setTime(t); S.updateMatrixWorld(true); };
  // pose de referência (T) dos dois lados
  const tpose = src.animations.find(a => a.name === 'A_TPose');
  if (tpose) pose(tpose, 0); else S.updateMatrixWorld(true);
  T.updateMatrixWorld(true);
  // [amarrados] personagem com braços abaixados (pose em A, ex.: MakeHuman): abre os braços até a mesma pose em T das
  // animações antes de converter; sem isso cada giro levava o braço para dentro do corpo (braços "amarrados")
  if (alinhar) for (const [osso, filho] of [['clavicle_', 'upperarm_'], ['upperarm_', 'lowerarm_'], ['lowerarm_', 'hand_'], ['hand_', 'middle_01_']]) for (const s of ['l', 'r']) {
    const tb = T.getObjectByName(osso + s), tc = T.getObjectByName(filho + s), sb = S.getObjectByName(MAP[osso + s]), sc = S.getObjectByName(MAP[filho + s]);
    if (!tb || !tc || !sb || !sc || !tb.parent) continue;
    const wp = o => o.getWorldPosition(new THREE.Vector3());
    const dT = wp(tc).sub(wp(tb)).normalize(), dS = wp(sc).sub(wp(sb)).normalize();
    const nova = new THREE.Quaternion().setFromUnitVectors(dT, dS).multiply(qWorld(tb));
    tb.quaternion.copy(qWorld(tb.parent).invert().multiply(nova)); T.updateMatrixWorld(true);
  }
  const ossosT = []; T.traverse(o => { if (o.isBone) ossosT.push(o); });
  const par = ossosT.filter(b => MAP[b.name] && S.getObjectByName(MAP[b.name])).map(b => ({ b, s: S.getObjectByName(MAP[b.name]), restS: null, restT: qWorld(b), local0: b.quaternion.clone() }));
  for (const p of par) p.restS = qWorld(p.s).invert();
  const _q = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _vp = new THREE.Vector3(), _vs = new THREE.Vector3();
  // [desempenho] em vez de atualizar a matriz de cada osso (e de todos os filhos dele) a cada quadro de cada animação,
  // acompanha só os giros no mundo, osso por osso, na ordem pai → filho (mesmo resultado, muito menos conta)
  const idxT = new Map(ossosT.map((b, i) => [b, i])), alvoI = new Map(par.map((p, i) => [p.b, i]));
  const paiFixo = ossosT.map(b => (b.parent && !idxT.has(b.parent) ? b.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()));
  const localT = ossosT.map(b => b.quaternion.clone()), mundoT = ossosT.map(() => new THREE.Quaternion()), alvoW = par.map(() => new THREE.Quaternion());
  clipsProntos = {};
  for (const [nome, clipNome] of Object.entries(CLIPES)) {
    if (nomes && !nomes.includes(nome)) continue;
    const clip = src.animations.find(a => a.name === clipNome); if (!clip) continue;
    const fps = 30, n = Math.max(2, Math.round(clip.duration * fps) + 1), times = new Float32Array(n);
    const vals = par.map(() => new Float32Array(n * 4));
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / fps); times[f] = t;
      pose(clip, t);
      // giro no mundo aplicado à pose de referência do personagem (S já foi atualizado no pose())
      for (let i = 0; i < par.length; i++) { const p = par[i]; p.s.matrixWorld.decompose(_vp, _qs, _vs); alvoW[i].copy(_qs).multiply(p.restS).multiply(p.restT); }
      for (let j = 0; j < ossosT.length; j++) {
        const b = ossosT[j], pi = idxT.get(b.parent), pw = pi !== undefined ? mundoT[pi] : paiFixo[j], k = alvoI.get(b);
        if (k !== undefined) { mundoT[j].copy(alvoW[k]); _q.copy(pw).invert().multiply(alvoW[k]); _q.toArray(vals[k], f * 4); } // volta para o espaço do pai
        else mundoT[j].copy(pw).multiply(localT[j]);
      }
    }
    par.forEach(p => { p.b.quaternion.copy(p.local0); }); T.updateMatrixWorld(true);
    clipsProntos[nome] = new THREE.AnimationClip(nome, clip.duration, par.map((p, i) => new THREE.QuaternionKeyframeTrack(p.b.name + '.quaternion', times, vals[i])));
  }
  return clipsProntos;
}

// roupa preta: pinta de preto tudo que não for cabeça, pescoço e mãos (pelos pesos do esqueleto)
const PELE = /^(Head|neck_01|hand_[lr]|(index|middle|ring|pinky|thumb)_0\d_[lr])$/;
function vestirDePreto(mesh) {
  const g = mesh.geometry = mesh.geometry.clone(), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = mesh.skeleton.bones;
  const cor = new Float32Array(si.count * 3);
  for (let i = 0; i < si.count; i++) {
    let pele = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > 0 && PELE.test(bones[si.getComponent(i, k)]?.name || '')) pele += w; }
    const c = pele > 0.5 ? 1 : 0.075; // roupa: quase preta, mantendo um pouco do relevo da textura
    cor[i * 3] = c; cor[i * 3 + 1] = c; cor[i * 3 + 2] = pele > 0.5 ? 1 : 0.085;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  mesh.material = mesh.material.clone(); mesh.material.vertexColors = true;
}

function escurecerCab(o) { o.material = o.material.clone(); o.material.color.setHex(0x2b1d14); }
export function buildHeroi(HAND_ROLL, HAND_OFF) {
  const g = ASSETS.gltf.heroi;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const model = SkeletonUtils.clone(g.scene);
  const corpo = [];
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; corpo.push(o); } });
  for (const o of corpo) if (o.material?.name === 'MI_Superhero_Male') { vestirDePreto(o); o.userData.corpoHeroi = true; } // [aparencia] corpo que recebe roupas/tatuagens
  const escurecer = o => { if (o.material?.name === 'MI_Hair_1') { o.material = o.material.clone(); o.material.color.setHex(0x2b1d14); } }; // cabelo e sobrancelha castanho-escuros
  corpo.forEach(escurecer);
  // cabelo: malha presa aos mesmos ossos (mesmos nomes)
  const cab = ASSETS.gltf.heroi_cabelo;
  if (cab) {
    const hs = skinned(SkeletonUtils.clone(cab.scene));
    if (hs) {
      const bones = hs.skeleton.bones.map(b => model.getObjectByName(b.name));
      if (bones.every(Boolean)) { escurecerCab(hs); hs.userData.cabeloHeroi = true; /* [aparencia] o salão acha o cabelo por esta marca */ hs.bind(new THREE.Skeleton(bones, hs.skeleton.boneInverses), hs.bindMatrix); hs.castShadow = true; hs.frustumCulled = false; model.add(hs); }
    }
  }
  body.add(model);
  model.updateMatrixWorld(true);
  const mesh = corpo.find(o => o.isSkinnedMesh && o.material?.name?.startsWith('MI_Superhero')) || corpo.find(o => o.isSkinnedMesh);
  const clips = retargetar();
  const mixer = new THREE.AnimationMixer(model), actions = {};
  for (const [n, c] of Object.entries(clips)) actions[n] = mixer.clipAction(c);
  for (const n of ['Jab', 'Cross', 'Roll', 'Hit']) if (actions[n]) { actions[n].setLoop(THREE.LoopOnce); actions[n].clampWhenFinished = false; }
  actions.Idle?.play();
  const bone = n => model.getObjectByName(n);
  const hand = bone('hand_r');
  const gun = new THREE.Group(); gun.visible = false;
  if (hand) {
    const ws = new THREE.Vector3(); hand.getWorldScale(ws);
    gun.scale.setScalar(1 / (ws.x || 1));
    gun.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HAND_ROLL));
    const k = 0.01 / (ws.x || 1); // os deslocamentos do jogo são para ossos em centímetros (Mixamo); este esqueleto está em metros
    gun.position.set(HAND_OFF[0] * k, HAND_OFF[1] * k, HAND_OFF[2] * k);
    hand.add(gun);
  }
  const bones = { rArm: bone('upperarm_r'), rFore: bone('lowerarm_r'), rHand: hand, lArm: bone('upperarm_l'), lFore: bone('lowerarm_l') };
  return { root, body, parts: { gun }, bones, mixer, actions, current: 'Idle', height: 1.82, biped: true, gltf: true, heroi: true };
}

// ---------- postura mais natural, por cima da animação (a cada quadro) ----------
// As animações da biblioteca deixam os braços bem abertos (feitas para um manequim largo): aqui o braço vem
// para perto do corpo (só a abertura lateral; o balanço para frente e para trás continua igual), o tronco
// inclina para frente com a velocidade e o corpo deita um pouco para dentro das curvas.
const _u = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3(), _d2 = new THREE.Vector3();
const _p = new THREE.Vector3(), _c = new THREE.Vector3(), _qw = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qa = new THREE.Quaternion();
function girarNoMundo(bone, q) { bone.getWorldQuaternion(_qw); bone.parent.getWorldQuaternion(_qp); bone.quaternion.copy(_qp.invert().multiply(q.multiply(_qw))); bone.updateMatrixWorld(true); }
export function posturaHeroi(m, P, vel, dt) {
  if (!m.heroi) return;
  const o = m._ossosPost ||= { ua: { l: m.root.getObjectByName('upperarm_l'), r: m.root.getObjectByName('upperarm_r') }, la: { l: m.root.getObjectByName('lowerarm_l'), r: m.root.getObjectByName('lowerarm_r') }, sp: m.root.getObjectByName('spine_01'), sp2: m.root.getObjectByName('spine_02') };
  m.root.updateMatrixWorld(true);
  const yaw = m.root.rotation.y; _f.set(Math.sin(yaw), 0, Math.cos(yaw)); _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
  // giro e aceleração suavizados (inclinação nas curvas e ao arrancar)
  const dy = ((yaw - (m._yawAnt ?? yaw) + Math.PI * 3) % (Math.PI * 2)) - Math.PI; m._yawAnt = yaw;
  const giro = dt > 0 ? dy / dt : 0; m._giro = (m._giro || 0) + (giro - (m._giro || 0)) * Math.min(1, dt * 6);
  const acel = dt > 0 ? (vel - (m._velAnt ?? vel)) / dt : 0; m._velAnt = vel; m._acel = (m._acel || 0) + (acel - (m._acel || 0)) * Math.min(1, dt * 4);
  const k = Math.min(1, vel / 8);
  // tronco: inclina para frente correndo (mais ao arrancar) e para dentro da curva
  if (o.sp && !m._semPostura) {
    const frente = 0.1 * k + Math.max(-0.06, Math.min(0.1, m._acel * 0.012));
    const lado = Math.max(-0.16, Math.min(0.16, -m._giro * 0.05 * k));
    _qa.setFromAxisAngle(_r, -frente); _qd.setFromAxisAngle(_f, lado); _qa.multiply(_qd);
    girarNoMundo(o.sp, _qa);
  }
  // braços: fecha ~45% da abertura lateral (parado e andando um pouco menos, correndo um pouco mais)
  const fecha = 0.5 + 0.15 * k;
  for (const lado of ['l', 'r']) {
    const ua = o.ua[lado], la = o.la[lado]; if (!ua || !la) continue;
    ua.getWorldPosition(_p); la.getWorldPosition(_c); _d.subVectors(_c, _p).normalize();
    // "para fora" deste braço = direção do ombro em relação ao centro do corpo
    const fora = Math.sign(_p.clone().sub(m.root.position).dot(_r)) || (lado === 'l' ? -1 : 1);
    const a = _d.dot(_r) * fora; if (a <= 0.02) continue;
    _d2.copy(_d).addScaledVector(_r, -a * fecha * fora).normalize();
    _qa.setFromUnitVectors(_d, _d2); girarNoMundo(ua, _qa);
  }
}
