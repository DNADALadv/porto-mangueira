// Battle Boys — ONLINE 2:
//  • o carro do amigo ATROPELA você (e bate no seu carro) — antes ele passava por dentro;
//  • CARONA: perto do veículo do amigo, aperte G para ir de passageiro (G de novo desce). Os dois veem você sentado;
//    dá para atirar pela janela da carona;
//  • MESMO CÉU: horário do dia e chuva seguem o anfitrião da sala (o primeiro que entrou);
//  • CHAMADA DE VOZ: tecla I liga/desliga o microfone. A voz do amigo sai em 3D (mais alta perto, do lado certo).
import { G, THREE, angleDiff, sfx } from '../engine.js';
import { Player } from '../player.js';
import { playClip } from '../models.js';
import { shoot, WEAPONS } from '../weapons.js';
import { onFrame } from './fx.js';

const V = THREE.Vector3, peers = () => G.mp?.peers || new Map(), myId = () => G.mp?.me?.() || null;
const num = id => parseInt(String(id).replace(/\D/g, ''), 10) || 0;

// ---------------------------------------------------------------- assento de passageiro (lado direito)
function seatOf(veh) {
  const T = veh.T || {};
  if (veh.heli) return { x: -0.7, y: 0.9, z: 0.3 };
  if (veh.boat) return { x: -0.45, y: 0.3, z: -0.6 };
  if (T.bike) return { x: 0, y: 0.05, z: -0.75 };
  if (veh._mh == null && veh.model) { // altura real do modelo (mesma conta do motorista local)
    const mo = veh.model, r = mo.rotation.clone(), p0 = mo.position.clone(); mo.rotation.set(0, 0, 0); mo.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(mo); veh._mh = bb.max.y - mo.position.y; mo.rotation.copy(r); mo.position.copy(p0); mo.updateMatrixWorld(true);
  }
  const top = veh._mh ?? T.h ?? 1.4, k = Math.min(1, Math.max(0.72, (top - 0.28) / 1.21));
  const Pv = Math.min(Math.max(0.2 + 0.41 * k, top * 0.42), top - 0.1 - 0.8 * k);
  return { x: -(T.w || 2) * 0.2, y: Pv - 0.95 * k, z: (T.l || 4) * 0.02, k };
}
function placeSeated(m, veh, pos, yaw, extraYaw = 0) {
  const s = seatOf(veh), f = new V(Math.sin(yaw), 0, Math.cos(yaw)), side = new V(f.z, 0, -f.x);
  m.root.visible = true; m.root.position.copy(pos).addScaledVector(side, s.x).addScaledVector(f, s.z); m.root.position.y = pos.y + s.y;
  m.root.rotation.order = 'YXZ'; m.root.rotation.set(0, yaw + extraYaw, 0);
  if (s.k) { m._base ??= m.root.scale.x; m.root.scale.setScalar(m._base * s.k); }
  if (!playClip(m, 'Drive', 0.3)) { m.body.rotation.x = 0; }
}

// ---------------------------------------------------------------- CARONA (G)
addEventListener('keydown', e => {
  if (e.code !== 'KeyG' || e.repeat || !G.started || G.paused || G.shopOpen || /^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) return; // [online3] digitando no chat não pega carona
  const P = G.player; if (!P || P.dead || P.inCar || P.ride) return;
  if (P.carona) { descer(P); e.stopImmediatePropagation(); return; } // [online3] descer não aciona também o ônibus (G do main.js)
  let best = null, bd = 4.2;
  for (const p of peers().values()) { if (!p.veh || !p.tgt?.v) continue; const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd) { bd = d; best = p; } }
  if (best) { P.carona = best.id; G.announce?.('🚗 DE CARONA COM ' + best.name.toUpperCase(), 'G desce • segure o clique para atirar pela janela', best.color); sfx.click?.(); e.stopImmediatePropagation(); }
}, true);
function descer(P) {
  const p = peers().get(P.carona); P.carona = null;
  const m = P.model; m.root.rotation.set(0, P.yaw, 0); if (m._base != null) m.root.scale.setScalar(m._base);
  if (p) { const f = new V(Math.sin(p.vyaw || 0), 0, Math.cos(p.vyaw || 0)); P.pos.copy(p.pos).addScaledVector(new V(-f.z, 0, f.x), 2.2); P.pos.y = Math.max(0, p.pos.y); }
  P.vy = 0; P.hv?.set(0, 0, 0);
}
const _upd = Player.prototype.update;
Player.prototype.update = function (dt) {
  if (!this.carona) return _upd.call(this, dt);
  const p = peers().get(this.carona);
  if (!p || !p.veh || !p.tgt?.v || this.dead || this.inCar) { descer(this); return _upd.call(this, dt); }
  // mouse da câmera
  const M = G.mouse, sens = G.settings?.sensibilidade || 1; G.camYaw -= M.dx * 0.0025 * sens; G.camPitch = Math.max(-0.35, Math.min(1.1, G.camPitch + M.dy * 0.002 * sens * (G.settings?.inverterY ? -1 : 1))); M.dx = M.dy = 0; // respeita "inverter mouse"
  this.pos.copy(p.pos); this.yaw = p.vyaw || 0;
  placeSeated(this.model, p.veh, p.pos, p.vyaw || 0);
  this.model.root.visible = !G.fp;
  // atirar pela janela da carona
  this.fireCd = (this.fireCd || 0) - dt;
  const W = WEAPONS[this.weapon];
  if (M.down && W && !W.melee && !W.rocket && this.fireCd <= 0 && (this.mag[this.weapon] || 0) > 0) {
    this.fireCd = W.rate * 1.15; const dir = this.aimDir(), o = this.model.root.position.clone().setY(this.model.root.position.y + 1.3).addScaledVector(dir, 0.8);
    shoot(this, o, dir, this.weapon); this.mag[this.weapon]--; G.recoil = (G.recoil || 0) + (W.recoil ?? 0.012);
  }
  // a câmera segue o veículo do amigo
  p.veh.pos ||= new V(); p.veh.pos.copy(p.pos); p.veh.yaw = p.vyaw; p.veh.speed = p.tgt.sp || 0;
  const was = this.ride; this.ride = p.veh; this.updateCamera(dt); this.ride = was;
};

// ---------------------------------------------------------------- estado extra que vai para a rede
G.mpExtra = () => {
  const P = G.player, out = { fl: !!P?.flying, hero: !!G.heroi?.on, sk: G.heroi?.on ? String(G.heroi.skin || '') : null };
  if (P?.carona) out.cr = P.carona;
  if (souAnfitriao()) { out.dt = +(G.dayTime || 0).toFixed(4); out.rn = G.raining ? 1 : 0; }
  return out;
};
function souAnfitriao() { const me = myId(); if (!me) return false; for (const p of peers().values()) if (num(p.id) < num(me)) return false; return true; }

// ---------------------------------------------------------------- jogador remoto de carona (no meu carro ou no de outro)
G.mpPeerHook = (p, dt) => {
  const st = p.tgt; if (!st?.cr) { if (p._riding) { p._riding = false; p.model.root.rotation.set(0, p.yaw, 0); if (p.model._base != null) p.model.root.scale.setScalar(p.model._base); } return false; }
  let veh = null, pos = null, yaw = 0;
  if (st.cr === myId()) { const c = G.player.inCar; if (c) { veh = c; pos = c.pos; yaw = c.yaw; } }
  else { const d = peers().get(st.cr); if (d?.veh) { veh = d.veh; pos = d.pos; yaw = d.vyaw || 0; } }
  if (!veh) return false;
  p._riding = true; p.pos.copy(pos); placeSeated(p.model, veh, pos, yaw); p.label.position.y = 2.35;
  return true;
};

// amigo dirigindo: sentado no banco do motorista do carro dele
G.mpSeatDriver = p => {
  const v = p.veh; if (!v || v.heli || v.boat) return;
  const s = seatOf(v); s.x = -s.x; // motorista do lado esquerdo
  const yaw = p.vyaw || 0, f = new V(Math.sin(yaw), 0, Math.cos(yaw)), side = new V(f.z, 0, -f.x), m = p.model;
  m.root.position.copy(p.pos).addScaledVector(side, s.x).addScaledVector(f, s.z); m.root.position.y = p.pos.y + s.y;
  m.root.rotation.order = 'YXZ'; m.root.rotation.set(0, yaw, 0);
  if (s.k) { m._base ??= m.root.scale.x; m.root.scale.setScalar(m._base * s.k); }
  if (m.parts?.gun) m.parts.gun.visible = false;
  playClip(m, 'Drive', 0.3);
};
// ---------------------------------------------------------------- atropelamento e batida com o carro do amigo
let hitCd = 0;
onFrame(dt => {
  if (!G.mp) return;
  hitCd -= dt;
  const P = G.player; if (!P || P.dead) return;
  // mesmo céu: segue o anfitrião
  if (!souAnfitriao()) for (const p of peers().values()) { const st = p.tgt; if (st?.dt != null && num(p.id) < num(myId())) { if (!['manha', 'meiodia', 'tarde', 'noite'].includes(G.settings?.hora) && Math.abs(st.dt - G.dayTime) > 0.004) G.dayTime = st.dt; if (G.settings?.clima !== 'sol' && G.settings?.clima !== 'chuva') G.raining = !!st.rn; break; } }
  for (const p of peers().values()) {
    const v = p.veh, st = p.tgt; if (!v || !st?.v || v.heli || v.boat) continue;
    const sp = Math.abs(st.sp || 0), T = v.T || {}, f = new V(Math.sin(p.vyaw || 0), 0, Math.cos(p.vyaw || 0));
    if (!P.inCar && !P.carona && sp > 6 && hitCd <= 0) {
      const rx = P.pos.x - p.pos.x, rz = P.pos.z - p.pos.z, along = rx * f.x + rz * f.z, side = rx * f.z - rz * f.x;
      if (Math.abs(along) < (T.l || 4) / 2 + 0.4 && Math.abs(side) < (T.w || 2) / 2 + 0.35 && Math.abs(P.pos.y - p.pos.y) < 2) {
        hitCd = 1.2; const src = { mpName: p.name, labelText: p.name, pos: p.pos.clone() };
        P.damage(sp * 1.7, src); sfx.crash?.(P.pos); G.shake = Math.max(G.shake || 0, 0.7);
        P.vy = 4 + sp * 0.18; P.hv?.copy(f).multiplyScalar(sp * 0.7 * Math.sign(st.sp || 1)); // voa para a frente do carro
      }
    }
    const c = P.inCar;
    if (c && !c.heli && !c.boat) { // carro com carro
      const dx = c.pos.x - p.pos.x, dz = c.pos.z - p.pos.z, d = Math.hypot(dx, dz), min = ((c.T.w + (T.w || 2)) / 2 + (c.T.l + (T.l || 4)) / 2) / 2;
      if (d < min && d > 0.01) {
        const nx = dx / d, nz = dz / d, push = min - d; c.pos.x += nx * push; c.pos.z += nz * push;
        const rel = Math.abs((c.speed || 0) - (st.sp || 0) * (f.x * Math.sin(c.yaw) + f.z * Math.cos(c.yaw)));
        if (rel > 6 && hitCd <= 0) { hitCd = 0.8; c.damage(rel * 3, { mpName: p.name, labelText: p.name }); c.speed *= 0.4; sfx.crash?.(c.pos); G.shake = Math.max(G.shake || 0, 0.6); }
      }
    }
  }
});

// ---------------------------------------------------------------- CHAMADA DE VOZ (WebRTC, tecla I)
const pcs = new Map(); let mic = null, micOn = false, actx = null, badge = null;
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const sig = (to, d) => G.mp?.send?.({ t: 'rtc', to, d });
function ctx() { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; }
function conn(id, initiator) {
  let o = pcs.get(id); if (o) return o;
  const pc = new RTCPeerConnection(ICE); o = { pc, tr: null, pending: [], id }; pcs.set(id, o);
  if (initiator) { o.tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); if (mic) o.tr.sender.replaceTrack(mic.getAudioTracks()[0]); }
  pc.onicecandidate = e => { if (e.candidate) sig(id, { c: e.candidate.toJSON() }); };
  pc.ontrack = e => ouvir(o, e.streams[0] || new MediaStream([e.track]));
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) fechar(id); };
  if (initiator) (async () => { try { await pc.setLocalDescription(await pc.createOffer()); sig(id, { sdp: pc.localDescription.toJSON() }); } catch (e) { console.warn('[voz]', e); } })();
  return o;
}
function fechar(id) { const o = pcs.get(id); if (!o) return; try { o.pc.close(); } catch {} o.el?.remove?.(); try { o.src?.disconnect(); o.pan?.disconnect(); } catch {} pcs.delete(id); }
function ouvir(o, stream) {
  if (o.stream === stream) return; o.stream = stream;
  const el = new Audio(); el.srcObject = stream; el.muted = true; el.play().catch(() => {}); o.el = el; // o Chrome só libera o áudio da chamada com um <audio> tocando
  const a = ctx(); o.src = a.createMediaStreamSource(stream);
  o.pan = a.createPanner(); o.pan.panningModel = 'HRTF'; o.pan.distanceModel = 'inverse'; o.pan.refDistance = 8; o.pan.maxDistance = 400; o.pan.rolloffFactor = 0.9;
  o.gain = a.createGain(); o.gain.gain.value = 1.6; o.src.connect(o.pan); o.pan.connect(o.gain); o.gain.connect(a.destination);
  o.an = a.createAnalyser(); o.an.fftSize = 256; o.src.connect(o.an); o.buf = new Uint8Array(o.an.fftSize);
}
G.onMpMsg = async m => {
  if (m.t !== 'rtc' || !m.from) return;
  const initiator = num(myId()) < num(m.from), o = conn(m.from, initiator), d = m.d || {};
  try {
    if (d.sdp) {
      await o.pc.setRemoteDescription(d.sdp);
      if (d.sdp.type === 'offer') {
        o.tr = o.pc.getTransceivers()[0]; if (o.tr) { o.tr.direction = 'sendrecv'; if (mic) await o.tr.sender.replaceTrack(mic.getAudioTracks()[0]); }
        await o.pc.setLocalDescription(await o.pc.createAnswer()); sig(m.from, { sdp: o.pc.localDescription.toJSON() });
      }
      for (const c of o.pending.splice(0)) await o.pc.addIceCandidate(c);
    } else if (d.c) { if (o.pc.remoteDescription) await o.pc.addIceCandidate(d.c); else o.pending.push(d.c); }
  } catch (e) { console.warn('[voz] sinal', e); }
};
async function alternarMic() {
  if (!G.mp?.net?.connected) { G.announce?.('🎙️ VOZ', 'só funciona jogando online com amigos', '#aaa'); return; }
  try {
    if (!mic) { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); for (const o of pcs.values()) o.tr?.sender.replaceTrack(mic.getAudioTracks()[0]); }
    micOn = !micOn; mic.getAudioTracks()[0].enabled = micOn;
    if (!badge) { badge = document.createElement('div'); badge.style.cssText = 'position:fixed;right:18px;bottom:150px;z-index:15;padding:6px 12px;border-radius:20px;background:rgba(0,0,0,.6);color:#fff;font:700 14px "Segoe UI",Arial;pointer-events:none'; document.body.appendChild(badge); }
    badge.textContent = micOn ? '🎙️ MICROFONE LIGADO (I desliga)' : '🔇 microfone desligado'; badge.style.opacity = micOn ? 1 : 0.6;
    G.announce?.(micOn ? '🎙️ MICROFONE LIGADO' : '🔇 MICROFONE DESLIGADO', micOn ? 'seus amigos ouvem você (mais alto perto)' : 'aperte I para falar de novo', micOn ? '#30d158' : '#aaa');
  } catch (e) { G.announce?.('🎙️ SEM MICROFONE', 'o navegador não deixou usar o microfone', '#ff6b6b'); console.warn('[voz]', e); }
}
addEventListener('keydown', e => { if (e.code === 'KeyI' && !e.repeat && G.started && !G.paused && !G.shopOpen && !G.chatOpen && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) alternarMic(); });
// liga/desliga conexões conforme os amigos entram e saem; posiciona as vozes no espaço
let vozT = 0;
onFrame(dt => {
  if (!G.mp?.net?.connected || !myId()) return;
  if ((vozT -= dt) <= 0) {
    vozT = 1;
    for (const id of peers().keys()) if (!pcs.has(id) && num(myId()) < num(id)) conn(id, true);
    for (const id of [...pcs.keys()]) if (!peers().has(id)) fechar(id);
  }
  if (!actx) return;
  const cam = G.camera, L = actx.listener, f = new V(); cam.getWorldDirection(f); const t = actx.currentTime;
  if (L.positionX) { L.positionX.setValueAtTime(cam.position.x, t); L.positionY.setValueAtTime(cam.position.y, t); L.positionZ.setValueAtTime(cam.position.z, t); L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
  for (const [id, o] of pcs) {
    const p = peers().get(id); if (!p || !o.pan) continue;
    if (o.pan.positionX) { o.pan.positionX.setValueAtTime(p.pos.x, t); o.pan.positionY.setValueAtTime(p.pos.y + 1.7, t); o.pan.positionZ.setValueAtTime(p.pos.z, t); }
    if (o.gain) o.gain.gain.value = G.muted ? 0 : 1.6 * (G.settings?.volumeGeral ?? 0.8) / 0.8; // voz respeita o mudo (K) e o volume geral
    // falando: o nome dele ganha um 🔊
    o.an.getByteTimeDomainData(o.buf); let s = 0; for (const v of o.buf) s = Math.max(s, Math.abs(v - 128));
    const talk = s > 10; if (talk !== o.talk) { o.talk = talk; p.falando = talk; /* [online3] não mexe mais na opacidade do rótulo: o material é compartilhado entre rótulos iguais */ if (talk && !o.warned) { o.warned = true; G.feed?.(`🔊 <b>${String(p.name ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')}</b> está falando (aperte I para responder)`, 'chat'); } }
  }
});
