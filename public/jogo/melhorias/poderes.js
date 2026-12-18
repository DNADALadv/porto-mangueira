// Battle Boys — TROVÃO: herói ORIGINAL do jogo (traje grafite com azul-elétrico, capa e raio dourado no peito).
// Tecla U liga/desliga o modo herói.
//  • VOO: Espaço duas vezes decola (e pousa). W/S/A/D voam para onde a câmera olha, Espaço sobe, Ctrl desce,
//    Shift = supervelocidade (estrondo sônico, vento, câmera abre). Pouso de herói no chão.
//  • RAIO DOS OLHOS: segurar botão direito (mirar) + clique = dois feixes azul-elétricos que queimam e explodem carros.
//  • TEIA DE BALANÇO: segurar X prende a teia no prédio à frente e balança (Espaço encurta); soltar X = sai voando com o embalo.
import { G, THREE, sfx, spawnParticle, rand, clamp, angleDiff } from '../engine.js';
import { Player } from '../player.js';
import { groundAt, collideCircle, rayBlock, WATER_Y } from '../world.js';
import { playClip } from '../models.js';
import { FX, onFrame } from './fx.js';

const H = { on: false };
G.heroi = H;
const V = THREE.Vector3;

// ---------------------------------------------------------------- som sintetizado (sem arquivo)
let ac = null; const actx = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
const vol = () => (G.muted ? 0 : 1) * (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
function noiseBuf(a, sec) { const n = Math.floor(a.sampleRate * sec), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
function burst(dur, freq, v, type = 'bandpass', sweep = 0) {
  try { const a = actx(), t = a.currentTime, s = a.createBufferSource(); s.buffer = noiseBuf(a, dur); const f = a.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur); const g = a.createGain(); g.gain.setValueAtTime(v * vol(), t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(a.destination); s.start(t); } catch {}
}
// vento do voo (laço contínuo, volume pela velocidade) e zumbido do raio
let wind = null, beamSnd = null;
function windLoop(k) {
  try {
    const a = actx();
    if (!wind) { const s = a.createBufferSource(); s.buffer = noiseBuf(a, 2); s.loop = true; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.7; const g = a.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(a.destination); s.start(); wind = { f, g }; }
    wind.g.gain.setTargetAtTime(k * 0.35 * vol(), a.currentTime, 0.15); wind.f.frequency.setTargetAtTime(300 + k * 1400, a.currentTime, 0.2);
  } catch {}
}
function beamLoop(on) { if (on && beamSnd) beamSnd._calado = false;
  try {
    const a = actx();
    if (!beamSnd) { const o1 = a.createOscillator(), o2 = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), g = a.createGain(), f = a.createBiquadFilter();
      o1.type = 'sawtooth'; o1.frequency.value = 96; o2.type = 'square'; o2.frequency.value = 193; lfo.frequency.value = 28; lg.gain.value = 0.35; f.type = 'lowpass'; f.frequency.value = 1800;
      // [battle] o tremido (LFO) mexe num volume SEPARADO (trem); o volume final (g) liga/desliga de verdade — antes o LFO somava ±0,35 no volume final e o zumbido nunca parava
      const trem = a.createGain(); trem.gain.value = 0.65; lfo.connect(lg); lg.connect(trem.gain);
      o1.connect(f); o2.connect(f); f.connect(trem); trem.connect(g); g.connect(a.destination); g.gain.value = 0; o1.start(); o2.start(); lfo.start(); beamSnd = { g }; }
    beamSnd.g.gain.cancelScheduledValues(a.currentTime);
    beamSnd.g.gain.setTargetAtTime(on ? 0.12 * vol() : 0, a.currentTime, on ? 0.03 : 0.05);
    if (!on) beamSnd.g.gain.setValueAtTime(0, a.currentTime + 0.3); // garante silêncio total
  } catch {}
}

// ---------------------------------------------------------------- visual: traje, capa, emblema, olhos
const SUIT = 0x2c323c, ACCENT = 0x18c6d8, GOLD = 0xc9a227;
function bone(m, n) { return m.root.getObjectByName(n); }
function costume(m, on) {
  const mesh = m._suitMesh ||= (() => { let s = null; m.root.traverse(o => { if (o.isSkinnedMesh && o.material?.name?.startsWith?.('MI_Superhero')) s = o; }); return s; })();
  if (mesh?.geometry.attributes.color) {
    const col = mesh.geometry.attributes.color;
    if (!m._blackCol) m._blackCol = col.array.slice();
    if (!m._heroCol) { // azul-elétrico no tronco/braços, grafite nas pernas, luvas e botas douradas — pele continua pele
      const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = mesh.skeleton.bones, arr = m._blackCol.slice();
      const c = new THREE.Color();
      for (let i = 0; i < si.count; i++) {
        if (arr[i * 3] > 0.5) continue; // pele
        let best = '', bw = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = bones[si.getComponent(i, k)]?.name || ''; } }
        if (/hand|index|middle|ring|pinky|thumb|foot|ball|calf/.test(best)) c.setHex(GOLD);
        else if (/spine_0[23]|clavicle|upperarm/.test(best)) c.setHex(ACCENT).multiplyScalar(0.85);
        else c.setHex(SUIT);
        c.convertSRGBToLinear(); arr[i * 3] = c.r * 1.25; arr[i * 3 + 1] = c.g * 1.25; arr[i * 3 + 2] = c.b * 1.25;
      }
      m._heroCol = arr;
    }
    col.array.set(on ? m._heroCol : m._blackCol); col.needsUpdate = true;
  }
  // capa presa nas costas
  if (on && !m._cape) {
    const geo = new THREE.PlaneGeometry(0.95, 1.3, 10, 14); geo.translate(0, -0.65, 0);
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x07434f, roughness: 0.55, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color(0x3fe0f0), sheenRoughness: 0.4 });
    const cape = new THREE.Mesh(geo, mat); cape.castShadow = true; cape.userData.base = geo.attributes.position.array.slice();
    const sp = bone(m, 'spine_03') || m.body;
    const rot = m.root.rotation.clone(), bodyR = m.body.rotation.clone(); m.root.rotation.set(0, 0, 0); m.body.rotation.set(0, 0, 0); m.root.updateMatrixWorld(true);
    cape.position.copy(m.root.localToWorld(new V(0, 1.47 * m.root.scale.y, -0.14))); cape.quaternion.copy(m.root.getWorldQuaternion(new THREE.Quaternion()));
    G.scene.add(cape); sp.attach(cape);
    // emblema: raio dourado no peito
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = '#0b5f6e'; x.beginPath(); x.moveTo(64, 4); x.lineTo(124, 40); x.lineTo(104, 116); x.lineTo(24, 116); x.lineTo(4, 40); x.closePath(); x.fill(); x.strokeStyle = '#f2c200'; x.lineWidth = 6; x.stroke();
    x.fillStyle = '#f2c200'; x.beginPath(); x.moveTo(74, 14); x.lineTo(40, 70); x.lineTo(62, 70); x.lineTo(50, 112); x.lineTo(90, 52); x.lineTo(68, 52); x.closePath(); x.fill();
    const em = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, roughness: 0.4, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -4 }));
    em.position.copy(m.root.localToWorld(new V(0, 1.4 * m.root.scale.y, 0.155))); em.quaternion.copy(cape.quaternion); G.scene.add(em); sp.attach(em);
    // olhos que brilham ao soltar o raio
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x9ff6ff, toneMapped: false, transparent: true, opacity: 0 });
    const hd = bone(m, 'Head') || sp; m._eyes = [];
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeM); e.position.copy(m.root.localToWorld(new V(s * 0.034, 1.665 * m.root.scale.y, 0.105))); G.scene.add(e); hd.attach(e); m._eyes.push(e); }
    m._eyeMat = eyeM;
    m.root.rotation.copy(rot); m.body.rotation.copy(bodyR);
    m._cape = cape; m._emblem = em;
  }
  if (m._cape) { m._cape.visible = on; m._emblem.visible = on; for (const e of m._eyes) e.visible = on; }
}
// capa balançando: esvoaça com a velocidade e com o vento
function capeStep(m, speed, flyingK) {
  const cape = m._cape; if (!cape?.visible) return;
  const p = cape.geometry.attributes.position, b = cape.userData.base, t = G.t || 0;
  const k = clamp(speed / 18, 0, 1), lift = k * 1.25 * (1 - flyingK * 0.75) + 0.08;
  for (let i = 0; i < p.count; i++) {
    const x = b[i * 3], y0 = b[i * 3 + 1], d = -y0; // d = distância do ombro (0 a 1,4)
    const flap = Math.sin(t * (5 + k * 9) + d * 4.2 + x * 3) * (0.04 + k * 0.1) * d;
    const ang = lift * (d / 1.4) + flap;
    const fold = Math.sin(x * 22 + d * 1.5) * 0.025 * (0.4 + d) * (1 - k * 0.5); // dobras do tecido
    p.setXYZ(i, x * (0.5 + 0.5 * Math.min(1, d / 0.9)), -Math.cos(ang) * d, -Math.sin(ang) * d - 0.035 * d + fold);
  }
  p.needsUpdate = true; cape.geometry.computeVertexNormals();
}

// ---------------------------------------------------------------- liga/desliga
function setHero(on, skin = 'trovao') {
  const P = G.player; if (!P) return;
  if (on && H.on && H.skin !== skin) setHero(false, H.skin); // troca de skin: desliga a anterior antes
  if (on) G.efk?.tocar?.('aura', P.pos.clone(), 1, { seguir: P.model?.root?.isObject3D ? P.model.root : P.model?.isObject3D ? P.model : undefined }); // [chefe] virar herói com aura
  H.on = on; H.skin = on ? skin : null; costume(P.model, on && skin === 'trovao');
  G.formaDragao?.(on && skin !== 'trovao' ? skin : null); // nemesis / fogo / montaria: o corpo vira dragão (herois.js)
  if (!on) { stopFly(P); endSwing(P); stopBeam(P); G.pararFogo?.(); }
  if (on && skin === 'montaria') startFly(P);
  if (on && skin !== 'trovao' && skin !== 'montaria') G.announce?.(skin === 'nemesis' ? '🐉 NEMESIS' : '🔥 DRAGÃO GUERREIRO', 'U = próxima skin • mirar + clique = FOGO • clique = SUPER SOCO • Z = super velocidade • Espaço 2x voa', skin === 'nemesis' ? '#ff4b1f' : '#ffb020');
  if (skin === 'trovao' || !on) G.announce?.(on ? '⚡ TROVÃO — MODO HERÓI' : 'MODO HERÓI DESLIGADO', on ? 'U = próxima skin (Nemesis, Dragão Guerreiro) • Espaço 2x voa • Z supervelocidade • clique = SUPER SOCO • Espaço = SUPER PULO • mirar + clique = raio • X = teia' : 'U vira herói de novo • 0 invoca o dragão', on ? '#18c6d8' : '#aaa');
  burst(0.6, 1800, 0.25, 'highpass', 6000);
}
G.setHero = setHero;
addEventListener('keydown', e => {
  if (!G.started || G.paused || G.shopOpen || G.mapOpen || e.repeat) return;
  const P = G.player; if (!P || P.dead) return;
  if (e.code === 'KeyU' && !P.inCar && H.skin !== 'montaria') { if (e.shiftKey && G.menuHeroi) G.menuHeroi(); else { const ordem = ['trovao', 'nemesis', 'oscar'], i = H.on ? ordem.indexOf(H.skin) : -1; if (i + 1 < ordem.length) setHero(true, ordem[i + 1]); else setHero(false); } } // [battle] U = vira o herói TROVÃO na hora • Shift+U = escolher outra skin
  if (e.code === 'Space' && H.on && !P.inCar && !G.interior) {
    const now = performance.now();
    if (now - (H.lastSpace || 0) < 320) { H.lastSpace = 0; if (P.flying) stopFly(P, true); else startFly(P); }
    else H.lastSpace = now;
  }
});

// ---------------------------------------------------------------- VOO
function startFly(P) {
  endSwing(P);
  P.flying = true; P.fv = new V(P.hv?.x || 0, Math.max(8, P.vy || 0), P.hv?.z || 0);
  burst(0.5, 600, 0.35, 'lowpass', 2400);
  for (let i = 0; i < 14; i++) FX.smoke({ pos: P.pos.clone().add(new V(rand(-1, 1), 0.2, rand(-1, 1))), vel: new V(rand(-4, 4), rand(0, 1), rand(-4, 4)), color: 0xbdb6a8, size: 0.6, endSize: 2.4, life: 1.1, alpha: 0.45 });
}
function stopFly(P, keepMomentum) {
  if (!P.flying) return; P.flying = false; windLoop(0);
  const m = P.model; m.root.rotation.x = 0; m.root.rotation.z = 0; m.body.position.y = 0;
  if (keepMomentum && P.fv) { P.vy = P.fv.y; P.hv?.set(P.fv.x * 0.6, 0, P.fv.z * 0.6); }
}
const _f = new V(), _r = new V(), _w = new V();
function camInput(P) { // mouse da câmera (igual ao normal, com mais liberdade para olhar para cima/baixo)
  const M = G.mouse, sens = G.settings?.sensibilidade || 1, inv = G.settings?.inverterY ? -1 : 1;
  G.camYaw -= M.dx * 0.0025 * sens; G.camPitch = clamp(G.camPitch + M.dy * 0.002 * sens * inv, -1.2, 1.25); M.dx = M.dy = 0; M.wheel = 0;
}
function flyUpdate(P, dt) {
  camInput(P);
  const k = G.keys, m = P.model, turbo = k.ShiftLeft || k.ShiftRight || k.KeyZ;
  G.camera.getWorldDirection(_f); _f.y += 0.22; _f.normalize(); _r.set(-_f.z, 0, _f.x).normalize(); // a câmera fica acima olhando para baixo: W voa reto
  const top = turbo ? 78 : 24;
  _w.set(0, 0, 0).addScaledVector(_f, (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0)).addScaledVector(_r, (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0));
  _w.y += (k.Space ? 0.9 : 0) - (k.ControlLeft || k.ControlRight ? 0.9 : 0);
  if (_w.lengthSq() > 0.01) _w.normalize().multiplyScalar(top); else _w.set(0, Math.sin(G.t * 1.6) * 0.4, 0); // parado no ar: flutua de leve
  P.fv.lerp(_w, 1 - Math.exp(-dt * (turbo ? 1.5 : 2.6)));
  const sp = P.fv.length();
  // estrondo sônico ao passar de ~200 km/h
  if (sp > 55 && !P.sonic) { P.sonic = true; G.efk?.tocar?.('onda', P.pos.clone(), 1.2); G.shake = Math.max(G.shake || 0, 0.7); sfx.boom?.(0.6, P.pos.clone()); burst(1.2, 120, 0.6, 'lowpass', 40); const back = P.fv.clone().normalize().multiplyScalar(-1); for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, rv = new V(Math.cos(a), Math.sin(a), 0); rv.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 0, 1), back)); FX.smoke({ pos: P.pos.clone().add(new V(0, 1, 0)), vel: rv.multiplyScalar(14).addScaledVector(back, 3), color: 0xffffff, size: 0.9, endSize: 3, life: 0.7, alpha: 0.5, drag: 2.5 }); } }
  if (sp < 40) P.sonic = false;
  P.pos.addScaledVector(P.fv, dt);
  P.pos.y = Math.min(P.pos.y, 950);
  // prédio no caminho: escorrega pela parede (batida forte sacode a tela)
  const hit = collideCircle(P.pos, 0.6, P.pos.y + 0.4, true);
  if (hit) { const into = -(P.fv.x * hit.nx + P.fv.z * hit.nz); if (into > 0) { P.fv.x += hit.nx * into; P.fv.z += hit.nz * into; if (into > 25) { G.shake = Math.max(G.shake || 0, 0.6); burst(0.4, 300, 0.5); } } }
  // chão: pouso de herói
  const floor = Math.max(groundAt(P.pos.x, P.pos.z, P.pos.y + 1), WATER_Y - 0.3);
  if (P.pos.y <= floor) {
    P.pos.y = floor;
    if (P.fv.y < -10 || (P.fv.y < -2 && !k.Space && sp < 30)) { const impact = -P.fv.y; stopFly(P); P.vy = 0; P.hv?.set(0, 0, 0); if (impact > 10) { P.land?.(impact, false); G.shake = Math.max(G.shake || 0, Math.min(1, impact / 40)); for (let i = 0; i < 24; i++) FX.smoke({ pos: P.pos.clone().add(new V(rand(-0.5, 0.5), 0.1, rand(-0.5, 0.5))), vel: new V(rand(-9, 9), rand(0.5, 2.5), rand(-9, 9)), color: 0xa89f8e, size: 0.5, endSize: 2.8, life: 1.3, alpha: 0.5, drag: 2 }); FX.decal?.('scorch', P.pos.clone(), undefined, 2.2, 0x222222); } return P.updateCamera(dt); }
    P.fv.y = Math.max(0, P.fv.y);
  }
  // corpo: deitado para a frente voando rápido, em pé flutuando; inclina nas curvas
  const hor = Math.hypot(P.fv.x, P.fv.z), el = Math.atan2(P.fv.y, hor), s = clamp((sp - 5) / 12, 0, 1);
  const wantYaw = hor > 2 ? Math.atan2(P.fv.x, P.fv.z) : G.camYaw + Math.PI;
  const dyaw = angleDiff(P.yaw, wantYaw); P.yaw += dyaw * (1 - Math.exp(-dt * 6));
  P.pitchF = (P.pitchF || 0) + (clamp(s * (Math.PI / 2 - el), 0, 2.6) - (P.pitchF || 0)) * (1 - Math.exp(-dt * 5));
  P.bankF = (P.bankF || 0) + (clamp(-dyaw * 1.5 * s, -0.8, 0.8) - (P.bankF || 0)) * (1 - Math.exp(-dt * 4));
  m.root.visible = !G.fp; m.root.rotation.order = 'YXZ';
  m.root.position.copy(P.pos); m.root.position.y += 1.0; m.body.position.y = -1.0;
  m.root.rotation.set(P.pitchF, P.yaw, P.bankF);
  if (m.parts?.gun) m.parts.gun.visible = false;
  if (H.skin !== 'montaria' && !(sp > 7 && playClip(m, 'Fly', 0.35)) && !playClip(m, 'Hover', 0.35)) playClip(m, 'Jump', 0.35); // montado: a pose é a de sentado (herois.js)
  capeStep(m, sp, s);
  // rastro de vento na supervelocidade
  windLoop(clamp(sp / 70, 0, 1));
  if (sp > 35 && Math.random() < dt * 40) { const o = P.pos.clone().add(new V(rand(-2, 2), 1 + rand(-1.5, 1.5), rand(-2, 2))).addScaledVector(P.fv, 0.12); spawnParticle({ pos: o, vel: P.fv.clone().multiplyScalar(-0.15), color: 0xe8f7ff, size: 0.05, life: 0.25, emissive: false }); }
  // poeira levantando quando voa baixo e rápido
  if (sp > 20 && P.pos.y - floor < 4 && Math.random() < dt * 25) FX.smoke({ pos: new V(P.pos.x, floor + 0.2, P.pos.z), vel: new V(rand(-3, 3), rand(0.5, 2), rand(-3, 3)), color: 0xb5ab98, size: 0.6, endSize: 2.6, life: 1.2, alpha: 0.35 });
  P.vy = 0; P.hv?.set(0, 0, 0);
  G.cameraFovKick = clamp((sp - 25) / 60, 0, 1);
  P.updateCamera(dt);
}

// ---------------------------------------------------------------- RAIO DOS OLHOS
let beams = null;
function beamMeshes() {
  if (beams) return beams;
  const core = new THREE.MeshBasicMaterial({ color: 0xeaffff, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false });
  const glow = new THREE.MeshBasicMaterial({ color: 0x18c6d8, toneMapped: false, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
  const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); g.translate(0, 0.5, 0);
  beams = [0, 1].map(() => { const grp = new THREE.Group(); const c = new THREE.Mesh(g, core), w = new THREE.Mesh(g, glow); c.scale.set(0.008, 1, 0.008); w.scale.set(0.03, 1, 0.03); grp.add(c, w); grp.visible = false; grp.frustumCulled = false; c.frustumCulled = w.frustumCulled = false; G.scene.add(grp); return { grp, c, w }; });
  return beams;
}
function raySphere(o, d, c, r) { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t > 0 ? t : Infinity; }
let beamTick = 0, beamOn = false;
let beamLast = 0;
setInterval(() => { if (beamOn && performance.now() - beamLast > 150) stopBeam(G.player); else if (!beamOn && beamSnd && !beamSnd._calado) { beamLoop(false); beamSnd._calado = true; } }, 100); /* [battle] só uma vez */ // [battle] trava: o zumbido nunca fica preso
function stopBeam(P) { if (!beamOn) return; beamOn = false; beamLoop(false); for (const b of beams || []) b.grp.visible = false; if (P?.model?._eyeMat) P.model._eyeMat.opacity = 0; }
const _eye = new V(), _tg = new V(), _d = new V(), _q = new THREE.Quaternion(), UP = new V(0, 1, 0);
function beamUpdate(P, dt) {
  const m = P.model, B = beamMeshes();
  beamLast = performance.now();
  if (!beamOn) { beamOn = true; burst(0.25, 3000, 0.3, 'highpass'); }
  beamLoop(true);
  if (m._eyeMat) m._eyeMat.opacity = 1;
  // alvo: onde a mira da câmera encosta (prédio, chão, pessoa ou carro)
  const cam = G.camera; cam.getWorldDirection(_d);
  let t = rayBlock(cam.position, _d, 320); if (!isFinite(t)) t = 320;
  if (_d.y < 0) { const tg = (cam.position.y - groundAt(cam.position.x + _d.x * t, cam.position.z + _d.z * t, 9999)) / -_d.y; if (tg > 0 && tg < t) t = tg; }
  let who = null;
  for (const a of G.actors) { if (a.dead) continue; const tt = raySphere(cam.position, _d, _tg.set(a.pos.x, a.pos.y + (a.model?.height || 1.6) * 0.55 * (a.K.scale || 1), a.pos.z), Math.max(0.5, a.radius * 1.2)); if (tt < t) { t = tt; who = a; } }
  for (const c of G.cars) { if (c.wreck || c === P.inCar) continue; const tt = raySphere(cam.position, _d, _tg.set(c.pos.x, c.pos.y + 0.9, c.pos.z), c.radius * 0.8); if (tt < t) { t = tt; who = c; } }
  for (const pr of G.mp?.list?.() || []) { if (pr.dead) continue; const tt = raySphere(cam.position, _d, _tg.set(pr.pos.x, pr.pos.y + 1, pr.pos.z), 0.7); if (tt < t) { t = tt; who = { peer: pr }; } }
  _tg.copy(cam.position).addScaledVector(_d, t);
  // dois feixes, um de cada olho
  m.root.updateMatrixWorld(true);
  (m._eyes || []).forEach((e, i) => {
    e.getWorldPosition(_eye); const b = B[i]; const dir = _tg.clone().sub(_eye), L = dir.length(); dir.divideScalar(L || 1);
    b.grp.visible = true; b.grp.position.copy(_eye); b.grp.quaternion.copy(_q.setFromUnitVectors(UP, dir));
    const jit = 1 + Math.sin(G.t * 60 + i) * 0.25; b.c.scale.set(0.008 * jit, L, 0.008 * jit); b.w.scale.set(0.03 * jit, L, 0.03 * jit);
  });
  if (!m._eyes?.length) { _eye.copy(P.pos).setY(P.pos.y + 1.65); const b = B[0], dir = _tg.clone().sub(_eye), L = dir.length(); b.grp.visible = true; b.grp.position.copy(_eye); b.grp.quaternion.copy(_q.setFromUnitVectors(UP, dir.normalize())); b.c.scale.set(0.015, L, 0.015); b.w.scale.set(0.06, L, 0.06); }
  // impacto: faíscas, brilho, marca queimada; dano contínuo
  if (Math.random() < dt * 40) FX.sparks(_tg.clone(), null, 3, 0x9ff6ff, 6);
  if (Math.random() < dt * 20) FX.glow?.({ pos: _tg.clone(), vel: new V(rand(-1, 1), rand(0.5, 2), rand(-1, 1)), color: 0xbff8ff, endColor: 0x1060ff, size: 0.6, endSize: 0.1, life: 0.25, alpha: 0.9 });
  if (Math.random() < dt * 14) FX.smoke({ pos: _tg.clone(), vel: new V(rand(-0.4, 0.4), rand(0.8, 1.6), rand(-0.4, 0.4)), color: 0x333333, endColor: 0x777777, size: 0.3, endSize: 1.6, life: 1.5, alpha: 0.4 });
  if ((beamTick -= dt) <= 0) {
    beamTick = 0.08;
    if (!who && Math.random() < 0.35) FX.decal?.('scorch', _tg.clone(), undefined, rand(0.4, 0.7), 0x111111);
    if (who?.peer) G.mp.hit(who.peer, 6, 'laser');
    else if (who) { who.damage(who.T ? 18 : 9, G.player); if (who.K) { G.onHitMarker?.(); who._hitDir = { d: _d.clone(), p: _tg.clone(), t: G.t }; } }
  }
}

// ---------------------------------------------------------------- TEIA DE BALANÇO (X)
let webLine = null;
function webMesh() {
  if (webLine) return webLine;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  webLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xf2f2f2 })); webLine.frustumCulled = false; webLine.visible = false; G.scene.add(webLine);
  return webLine;
}
function startSwing(P) {
  const cam = G.camera; cam.getWorldDirection(_d);
  const dir = _d.clone(); if (dir.y < 0.45) { dir.y = 0.45; } dir.normalize();
  const o = P.pos.clone().setY(P.pos.y + 1.6);
  const t = rayBlock(o, dir, 150);
  if (!isFinite(t) || t >= 150) { G.announce?.('🕸️ NADA PARA PRENDER A TEIA', 'mire num prédio mais perto', '#ddd'); burst(0.15, 900, 0.15); return; }
  stopFly(P);
  const anchor = o.addScaledVector(dir, t);
  const dist = P.pos.distanceTo(anchor), toA = anchor.clone().sub(P.pos).normalize();
  P.swing = { anchor, L: Math.max(4, dist * 0.8) };
  P.sv = new V(P.hv?.x || 0, Math.max(P.vy || 0, 0), P.hv?.z || 0).addScaledVector(toA, 16 + Math.min(14, dist * 0.2)); // arranco: a teia puxa na direção do prédio
  burst(0.18, 2600, 0.35, 'bandpass', 900); // "fiuu"
  for (let i = 0; i < 6; i++) FX.drop?.({ pos: anchor.clone(), vel: new V(rand(-2, 2), rand(-1, 2), rand(-2, 2)), color: 0xffffff, size: 0.05, life: 0.6, gravity: 8 });
}
function endSwing(P) {
  if (!P.swing) return; P.swing = null; if (webLine) webLine.visible = false;
  if (P.sv) { P.vy = P.sv.y + 3; P.hv?.set(P.sv.x, 0, P.sv.z); } // sai com o embalo (e um impulso para cima)
  const m = P.model; m.root.rotation.x = 0; m.root.rotation.z = 0; m.body.position.y = 0;
}
function swingUpdate(P, dt) {
  camInput(P);
  const k = G.keys, S = P.swing, m = P.model;
  G.camera.getWorldDirection(_f); _f.y = 0; _f.normalize();
  P.sv.y -= 24 * dt;
  P.sv.addScaledVector(_f, ((k.KeyW ? 1 : 0) - (k.KeyS ? 0.6 : 0)) * 14 * dt);
  _r.set(-_f.z, 0, _f.x); P.sv.addScaledVector(_r, ((k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0)) * 8 * dt);
  if (k.Space) S.L = Math.max(4, S.L - 14 * dt); // encurta a teia (sobe)
  P.pos.addScaledVector(P.sv, dt);
  const rv = P.pos.clone().sub(S.anchor), dist = rv.length();
  if (dist > S.L) { rv.divideScalar(dist); P.pos.copy(S.anchor).addScaledVector(rv, S.L); const out = P.sv.dot(rv); if (out > 0) P.sv.addScaledVector(rv, -out); }
  const hit = collideCircle(P.pos, 0.5, P.pos.y + 0.3, true); if (hit) { const into = -(P.sv.x * hit.nx + P.sv.z * hit.nz); if (into > 0) { P.sv.x += hit.nx * into * 1.3; P.sv.z += hit.nz * into * 1.3; } }
  const floor = groundAt(P.pos.x, P.pos.z, P.pos.y + 0.5);
  if (P.pos.y < floor) { P.pos.y = floor; P.sv.y = Math.max(0, P.sv.y); P.sv.x *= 0.92; P.sv.z *= 0.92; }
  const hor = Math.hypot(P.sv.x, P.sv.z);
  if (hor > 1) P.yaw += angleDiff(P.yaw, Math.atan2(P.sv.x, P.sv.z)) * (1 - Math.exp(-dt * 8));
  // corpo inclinado na direção da teia
  const sw = clamp(Math.atan2(hor, Math.max(0.1, S.anchor.y - P.pos.y)) * 0.7, 0, 1.1);
  m.root.visible = !G.fp; m.root.rotation.order = 'YXZ'; m.root.position.copy(P.pos); m.root.position.y += 1; m.body.position.y = -1;
  m.root.rotation.set(sw * 0.6, P.yaw, 0);
  if (m.parts?.gun) m.parts.gun.visible = false;
  if (!playClip(m, 'Jump', 0.25)) playClip(m, 'Idle');
  capeStep(m, P.sv.length(), 0);
  windLoop(clamp(P.sv.length() / 40, 0, 0.7));
  // linha da teia: mão direita -> ponto preso
  const L = webMesh(); L.visible = true; const hand = bone(m, 'hand_r'); const a = L.geometry.attributes.position;
  if (hand) hand.getWorldPosition(_eye); else _eye.copy(P.pos).setY(P.pos.y + 1.8);
  a.setXYZ(0, _eye.x, _eye.y, _eye.z); a.setXYZ(1, S.anchor.x, S.anchor.y, S.anchor.z); a.needsUpdate = true;
  P.vy = 0; P.hv?.set(0, 0, 0);
  P.updateCamera(dt);
}
const _hook = Player.prototype.fireHook;
Player.prototype.fireHook = function () { if (H.on && !this.inCar) { if (this.swing) endSwing(this); else startSwing(this); return; } return _hook.call(this); };
addEventListener('keyup', e => { if (e.code === 'KeyX' && G.player?.swing) endSwing(G.player); });

// ---------------------------------------------------------------- SUPER SOCO, SUPER PULO, SUPERVELOCIDADE
let socoCd = 0;
function superSoco(P) {
  if (G.t < socoCd) return; socoCd = G.t + 0.55;
  const m = P.model, f = new V(Math.sin(G.camYaw + Math.PI), 0, Math.cos(G.camYaw + Math.PI));
  P.yaw = Math.atan2(f.x, f.z); playClip(m, Math.random() < 0.5 ? 'Cross' : 'Jab', 0.08, 1.4);
  const c = P.pos.clone().addScaledVector(f, 1.6).setY(P.pos.y + 1.2);
  burst(0.35, 160, 0.9, 'lowpass'); burst(0.12, 1800, 0.4);
  G.shake = Math.max(G.shake || 0, 0.45); G.efk?.tocar?.('golpe', c, 1); // [chefe] efeito Effekseer
  for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; FX.smoke({ pos: c.clone(), vel: new V(Math.cos(a) * 9, rand(-0.5, 1), Math.sin(a) * 9).addScaledVector(f, 6), color: 0xcfefff, size: 0.4, endSize: 1.6, life: 0.45, alpha: 0.55, drag: 3 }); }
  let acertou = false;
  for (const a of G.actors) {
    if (a.dead) continue; const d = a.pos.clone().sub(P.pos); d.y = 0; const dist = d.length(); if (dist > 4.5) continue;
    if (dist > 0.5 && d.normalize().dot(f) < 0.35) continue;
    a.damage(a.K.boss ? 260 : 140, G.player); a._kb = { x: f.x * 34, z: f.z * 34, t: 0.35 }; acertou = true;
  }
  for (const c2 of G.cars || []) {
    if (c2.wreck || c2 === P.inCar || c2.heli) continue; const d = c2.pos.clone().sub(P.pos); d.y = 0; const dist = d.length(); if (dist > c2.radius + 2.6 || d.normalize().dot(f) < 0.3) continue;
    c2.damage(220, G.player); c2.speed = 0; c2.yaw += rand(-0.8, 0.8); c2.pos.addScaledVector(f, 6); acertou = true; // carro voa para trás
    for (let i = 0; i < 14; i++) G.spawnSpark?.(c2.pos.clone().setY(1));
  }
  for (const pr of G.mp?.list?.() || []) { const d = Math.hypot(pr.pos.x - c.x, pr.pos.z - c.z); if (!pr.dead && d < 3.5) G.mp.hit(pr, 60, 'superSoco'); }
  if (acertou) { G.onHitMarker?.(); G.slowmo = 0.35; setTimeout(() => { if (G.slowmo === 0.35) G.slowmo = 1; }, 140); }
}
function superPulo(P) {
  P.vy = 24; burst(0.5, 220, 0.6, 'lowpass', 90); // pulo normal (7,5) vira pulo de 13 m
  for (let i = 0; i < 16; i++) FX.smoke({ pos: P.pos.clone().add(new V(rand(-0.6, 0.6), 0.1, rand(-0.6, 0.6))), vel: new V(rand(-6, 6), rand(0.5, 2), rand(-6, 6)), color: 0xa89f8e, size: 0.5, endSize: 2.2, life: 0.9, alpha: 0.45, drag: 2 });
}
function superVelocidade(P, dt) {
  P._zRun = Math.min(1, (P._zRun || 0) + dt * 4);
  const k = G.keys, cf = new V(Math.sin(G.camYaw + Math.PI), 0, Math.cos(G.camYaw + Math.PI)), cr = new V(-cf.z, 0, cf.x);
  const mv = cf.multiplyScalar((k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0)).add(cr.multiplyScalar((k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0)));
  if (mv.lengthSq() < 0.01) return; mv.normalize();
  P.pos.addScaledVector(mv, 30 * P._zRun * dt); collideCircle(P.pos, 0.4, P.pos.y + 0.05, true);
  P.yaw = Math.atan2(mv.x, mv.z);
  // rastro: cópias azuladas e vento
  if (Math.random() < dt * 40) spawnParticle({ pos: P.pos.clone().add(new V(rand(-0.3, 0.3), rand(0.3, 1.8), rand(-0.3, 0.3))), vel: mv.clone().multiplyScalar(-4), color: 0x9fe8ff, size: 0.12, life: 0.3 });
  if (Math.random() < dt * 12) FX.smoke({ pos: P.pos.clone().setY(P.pos.y + 0.1), vel: mv.clone().multiplyScalar(-3).add(new V(0, 1, 0)), color: 0xb5ab98, size: 0.4, endSize: 1.8, life: 0.8, alpha: 0.35 });
  windLoop(0.6 * P._zRun); G.cameraFovKick = 0.7 * P._zRun;
  // atropela quem estiver no caminho
  for (const a of G.actors) if (!a.dead && Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) < 1.2) { a.damage(90, G.player); a._kb = { x: mv.x * 25, z: mv.z * 25, t: 0.3 }; }
}
// ---------------------------------------------------------------- liga no jogador
const _upd = Player.prototype.update;
Player.prototype.update = function (dt) {
  const off = !H.on || this.inCar || this.dead || this.ride || G.shopOpen || G.interior;
  if (off) { if (this.flying) stopFly(this); if (this.swing) endSwing(this); stopBeam(this); if (this.model?._cape) capeStep(this.model, (this.hv?.length?.() || 0), 0); return _upd.call(this, dt); }
  const dragao = H.skin && H.skin !== 'trovao';
  const ataque = (M0, dt0) => { if (dragao) { stopBeam(this); G.fogoDragao?.(this, dt0); } else { G.pararFogo?.(); beamUpdate(this, dt0); } };
  if (this.flying) { const M = G.mouse; if (M.right && M.down || (dragao && M.down)) ataque(M, dt); else { stopBeam(this); G.pararFogo?.(); } const r = flyUpdate(this, dt); G.posFormaDragao?.(this, dt); return r; }
  if (this.swing) { stopBeam(this); return swingUpdate(this, dt); }
  const M = G.mouse, k = G.keys;
  const noChao = this.pos.y <= groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3) + 0.05;
  if (M.right && M.down) { M.down = false; _upd.call(this, dt); M.down = true; ataque(M, dt); } // mirando + clique = raio/fogo (não atira com a arma)
  else if (M.down && !G.fp) { M.down = false; stopBeam(this); G.pararFogo?.(); _upd.call(this, dt); M.down = true; superSoco(this); } // [battle] clique sem mirar = SUPER SOCO
  else { stopBeam(this); G.pararFogo?.(); const vy0 = this.vy; _upd.call(this, dt); if (noChao && vy0 <= 0 && this.vy > 6 && this.vy < 9) superPulo(this); }
  // [battle] Z segurado = SUPERVELOCIDADE correndo
  if (k.KeyZ && !this.swim) superVelocidade(this, dt); else this._zRun = Math.max(0, (this._zRun || 0) - dt * 3);
  capeStep(this.model, (this.hv?.length?.() || 0) + (this._zRun || 0) * 30, 0);
  G.posFormaDragao?.(this, dt);
};
// quando volta para o normal, garante a pose em pé
onFrame(() => { const P = G.player; if (P && !P.flying && !P.swing && P.model && (P.model.root.rotation.x || P.model.root.rotation.z) && !P.inCar) { P.model.root.rotation.x = 0; P.model.root.rotation.z = 0; P.model.body.position.y = 0; } });
// FOV abre na supervelocidade
let fovAdd = 0; // só mexe no FOV o tanto que ele mesmo somou (não atrapalha a luneta do sniper)
onFrame(dt => { const cam = G.camera; if (!cam) return; const want = G.player?.flying || (G.player?._zRun > 0.05) ? (G.cameraFovKick || 0) * 22 : 0; const nv = fovAdd + (want - fovAdd) * Math.min(1, dt * 3); if (Math.abs(nv - fovAdd) > 0.01) { cam.fov += nv - fovAdd; fovAdd = nv; cam.updateProjectionMatrix(); } });
