// Battle Boys — HERÓIS, DRAGÕES e MONTARIAS
//  • U abre a escolha de skin de herói: TROVÃO (raio, teia, super soco/pulo/velocidade), NEMESIS (dragão infernal) e
//    DRAGÃO DE FOGO — os dragões voam, cospem fogo (clique) e têm super velocidade (Z/Shift).
//  • DRAGÃO DE MONTARIA: fica parado no parque do começo e na vila; F perto monta (voa, cospe fogo), F de novo desce.
//  • ANIMAIS: F perto de cavalo, burro, alce, corça ou vaca = DOMAR (ele pula para te derrubar) e depois MONTAR.
//    W anda, Shift galopa, A/D vira, Espaço pula, clique atira, F desce.
import { G, THREE, sfx, rand, clamp, angleDiff } from '../engine.js';
import { Player } from '../player.js';
import { Actor, spawnActor } from '../actors.js';
import { groundAt, collideCircle, WATER_Y, VILA } from '../world.js';
import { playClip, animateQA, QA_SIZE, buildQAnimal, hasQA } from '../models.js';
import { shoot, WEAPONS } from '../weapons.js';
import { encaixar, pronto } from './novos.js';
import { FX, onFrame } from './fx.js';

const V = THREE.Vector3;
let ac = null; const actx = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
const vol = () => (G.muted ? 0 : 1) * (G.settings?.volumeGeral ?? 0.8) * (G.settings?.volumeEfeitos ?? 1);
function ruido(dur, freq, v, type = 'lowpass') { try { const a = actx(), t = a.currentTime, n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = a.createGain(); g.gain.value = v * vol(); s.connect(f); f.connect(g); g.connect(a.destination); s.start(t); } catch {} }
function rugido() { try { const a = actx(), t = a.currentTime, o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'square'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + 1.2); o2.frequency.setValueAtTime(83, t); o2.frequency.exponentialRampToValueAtTime(41, t + 1.2); f.type = 'lowpass'; f.frequency.value = 700; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * vol(), t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 1.3); o.connect(f); o2.connect(f); f.connect(g); g.connect(a.destination); o.start(t); o2.start(t); o.stop(t + 1.35); o2.stop(t + 1.35); ruido(1.2, 300, 0.4); } catch {} }

// ---------------------------------------------------------------- MENU DA TECLA U
const SKINS = [
  { id: 'trovao', nome: 'TROVÃO', cor: '#18c6d8', emoji: '⚡', txt: 'Voa (Espaço 2x), raio dos olhos, teia (X), super soco, super pulo e super velocidade (Z).' },
  { id: 'nemesis', nome: 'NEMESIS', cor: '#ff4b1f', emoji: '🐉', txt: 'Guerreiro infernal alado: cospe fogo (mirar + clique), super soco, super pulo, super velocidade (Z), voa (Espaço 2x).' },
  { id: 'oscar', nome: 'DRAGÃO GUERREIRO', cor: '#ffb020', emoji: '🔥', txt: 'Guerreiro-dragão: cospe fogo (mirar + clique), super soco, super pulo, super velocidade (Z), voa (Espaço 2x).' },
];
let menu = null, prevShopKey = null;
function abrirMenu() {
  const P = G.player; if (!P || P.dead || P.inCar) return;
  if (!menu) {
    const st = document.createElement('style');
    st.textContent = `#menuHeroi{position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(10,14,30,.75),rgba(0,0,0,.9));font-family:"Segoe UI",Arial}#menuHeroi.show{display:flex}
#menuHeroi .box{text-align:center;color:#fff}#menuHeroi h1{font:900 34px/1 "Segoe UI";letter-spacing:.14em;margin:0 0 6px}#menuHeroi p.s{margin:0 0 22px;color:#aab;font-size:14px}
#menuHeroi .cards{display:flex;gap:18px;justify-content:center;flex-wrap:wrap}#menuHeroi .card{width:230px;padding:22px 18px;border-radius:16px;background:rgba(255,255,255,.06);border:2px solid rgba(255,255,255,.12);cursor:pointer;transition:transform .15s,border-color .15s,background .15s}
#menuHeroi .card:hover{transform:translateY(-6px) scale(1.03);background:rgba(255,255,255,.12)}#menuHeroi .card .e{font-size:64px;line-height:1}#menuHeroi .card b{display:block;font:900 22px "Segoe UI";letter-spacing:.08em;margin:10px 0 8px}#menuHeroi .card i{font-style:normal;font-size:13px;color:#ccd;line-height:1.4}
#menuHeroi .card kbd{display:inline-block;margin-top:12px;padding:2px 10px;border-radius:6px;background:rgba(255,255,255,.15);font:700 13px Consolas}#menuHeroi .bt{margin-top:22px;display:flex;gap:12px;justify-content:center}#menuHeroi button{padding:10px 20px;border-radius:10px;border:0;font:800 15px "Segoe UI";cursor:pointer;background:#333;color:#fff}#menuHeroi button.n{background:#8a1c1c}`;
    document.head.appendChild(st);
    menu = document.createElement('div'); menu.id = 'menuHeroi';
    menu.innerHTML = `<div class="box"><h1>ESCOLHA SEU HERÓI</h1><p class="s">clique na skin (ou aperte 1, 2 ou 3) — você se transforma na hora • U sozinho vira o Trovão • 0 invoca o seu dragão</p><div class="cards">${SKINS.map((s, i) => `<div class="card" data-id="${s.id}" style="border-color:${s.cor}55"><div class="e">${s.emoji}</div><b style="color:${s.cor}">${s.nome}</b><i>${s.txt}</i><br><kbd>${i + 1}</kbd></div>`).join('')}</div><div class="bt"><button class="n" data-id="normal">VOLTAR AO NORMAL (0)</button><button data-id="fechar">FECHAR (Esc)</button></div></div>`;
    document.body.appendChild(menu);
    menu.addEventListener('click', e => { const el = e.target.closest('[data-id]'); if (el) escolher(el.dataset.id); });
  }
  menu.classList.add('show'); G.shopOpen = true; G.menuHeroiAberto = true; document.exitPointerLock?.();
  prevShopKey = G.shopKey; G.shopKey = code => { if (code === 'Escape' || code === 'KeyU') escolher('fechar'); else if (/^Digit[0-3]$/.test(code)) { const n = +code.slice(5); escolher(n === 0 ? 'normal' : SKINS[n - 1].id); } };
}
function fecharMenu() { if (!menu) return; menu.classList.remove('show'); G.shopOpen = false; G.menuHeroiAberto = false; if (prevShopKey) G.shopKey = prevShopKey; document.querySelector('#game canvas')?.requestPointerLock?.(); }
function escolher(id) {
  fecharMenu();
  if (id === 'fechar') return;
  if (id === 'normal') { G.setHero?.(false); return; }
  if (id !== 'trovao' && !pronto[id]) { G.announce?.('⏳ CARREGANDO O DRAGÃO', 'tente de novo em alguns segundos', '#ffb020'); return; }
  G.setHero?.(true, id);
  if (id !== 'trovao') { const s = SKINS.find(x => x.id === id); G.announce?.(s.emoji + ' ' + s.nome, 'mirar + clique = FOGO • clique = SUPER SOCO • Z = super velocidade • Espaço 2x voa • U = próxima skin', s.cor); rugido(); }
}
G.menuHeroi = abrirMenu;

// ---------------------------------------------------------------- FORMA DE DRAGÃO (o corpo do jogador vira dragão)
const FORMAS = { nemesis: { m: 'nemesis', altura: 3.4, h: 0, humano: true }, oscar: { m: 'oscar', altura: 3.1, h: 0, humano: true }, fogo: { m: 'dragao_mont', len: 11, h: 0.4, tint: 0xff6a3a }, /* dragão vermelho-fogo */ montaria: { m: 'dragao_mont', len: 16, h: 0.3, rider: true } }; // dragão gigante de montaria
let forma = null; // { kind, group, mixer, cfg, seatY, size }
// a animação de voo do modelo leva o corpo do dragão vários metros para longe da origem: mede o corpo JÁ animado,
// centraliza (pés no chão do grupo) e acha as costas (banco) com um raio de cima para baixo na linha do meio
function ajustarPose(r, mixer) {
  mixer?.update(0.016); r.holder.updateMatrixWorld(true);
  // de frente pela CABEÇA de verdade: a linha quadril -> cabeça aponta para +Z (antes girava pelo eixo mais comprido = as asas, e o dragão voava de lado)
  const osso = re => { let o = null; r.inner.traverse(x => { if (!o && x.isBone && re.test(x.name)) o = x; }); return o; };
  const cab = osso(/^head/i), qua = osso(/^pelvis/i);
  if (cab && qua) { const v = cab.getWorldPosition(new V()).sub(qua.getWorldPosition(new V())); r.holder.rotation.y -= Math.atan2(v.x, v.z); r.holder.updateMatrixWorld(true); }
  const b = new THREE.Box3().setFromObject(r.holder, true), c = b.getCenter(new V());
  r.holder.position.x -= c.x; r.holder.position.z -= c.z; r.holder.position.y -= b.min.y;
  r.holder.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(r.holder, true), alto = b2.max.y, rc = new THREE.Raycaster();
  let seat = null;
  // banco: em cima da coluna, na base do pescoço (raio de cima para baixo nesse ponto)
  const base = osso(/^spine_0?7/i) || osso(/^neck_0?1/i);
  if (base) { const bp = base.getWorldPosition(new V()); rc.set(new V(bp.x, alto + 5, bp.z), new V(0, -1, 0)); const h = rc.intersectObject(r.holder, true).find(x => x.object.isMesh); seat = h ? h.point.clone() : bp.clone().add(new V(0, 0.4, 0)); }
  if (!seat) for (const z of [0.12, 0.05, 0.2, 0, 0.28].map(f => f * (b2.max.z - b2.min.z))) {
    rc.set(new V(0, alto + 5, z), new V(0, -1, 0));
    const h = rc.intersectObject(r.holder, true).find(x => x.object.isMesh);
    if (h && h.point.y < alto * 0.85) { seat = h.point.clone(); break; }
  }
  return { seat: seat || new V(0, (b2.max.y + b2.min.y) * 0.5, 0), size: b2.getSize(new V()) };
}
function montarForma(kind) {
  const cfg = FORMAS[kind], r = encaixar(cfg.m, cfg.len || 1, { clone: true, altura: cfg.altura || 0 }); if (!r) return null;
  const group = new THREE.Group(); group.add(r.holder); G.scene.add(group);
  if (cfg.tint) r.inner.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(cfg.tint)); o.material.emissive?.setHex(0x3a0800); } });
  let mixer = null; if (r.anims?.length) { mixer = new THREE.AnimationMixer(r.inner); mixer.clipAction(r.anims[0]).play(); }
  const aj = cfg.rider || cfg.len ? ajustarPose(r, mixer) : null; // dragões: corpo no lugar certo e banco nas costas
  return { kind, group, mixer, cfg, size: aj?.size || r.size, seatY: r.size.y * 0.62, seatLocal: aj?.seat };
}
G.formaDragao = kind => {
  const P = G.player;
  if (forma) { G.scene.remove(forma.group); forma = null; }
  G.camExtra = 0;
  if (P?.model) { P.model.root.visible = !G.fp; if (P.model._base != null) P.model.root.scale.setScalar(P.model._base); }
  if (!kind) return;
  forma = montarForma(kind);
  if (forma) G.camExtra = forma.cfg.rider ? 6 : forma.cfg.humano ? 1.5 : 8;
};
const _q = new THREE.Quaternion();
G.posFormaDragao = (P, dt) => {
  if (!forma) return;
  const fv = P.fv || new V(), sp = fv.length(), hor = Math.hypot(fv.x, fv.z), g = forma.group;
  g.position.copy(P.pos); g.position.y += forma.cfg.h;
  if (forma.cfg.humano && P.flying) { g.position.y += forma.size.y * 0.45; forma.group.children[0].position.y = -forma.size.y * 0.45; } else if (forma.cfg.humano) forma.group.children[0].position.y = 0; // gira pelo meio do corpo
  const pitch = forma.cfg.humano ? (P.flying ? (P.pitchF || 0) * 0.85 : 0) : P.flying ? clamp(-Math.atan2(fv.y, Math.max(hor, 1)) * 0.6, -0.6, 0.6) : 0; // guerreiro: deita para a frente como o Trovão
  g.rotation.order = 'YXZ'; g.rotation.set(pitch, P.yaw, P.flying ? (P.bankF || 0) * 0.8 : 0);
  const anda = Math.min(1, (P.hv?.length?.() || 0) / 6 + (P._zRun || 0));
  forma.mixer?.update(dt * (P.flying ? 0.8 + Math.min(1.6, sp / 25) : forma.cfg.humano ? 0.6 + anda : 0.35));
  if (forma.cfg.humano && !P.flying) { P._passo = (P._passo || 0) + dt * (4 + anda * 8); g.position.y += Math.abs(Math.sin(P._passo)) * 0.12 * anda; g.rotation.x = 0.12 * anda; g.rotation.z = Math.sin(P._passo) * 0.05 * anda; }
  if (!P.flying) { const fl = groundAt(P.pos.x, P.pos.z, P.pos.y + 1); g.position.y = Math.max(g.position.y, fl + forma.cfg.h); }
  const m = P.model;
  if (forma.cfg.rider) { // montado: o personagem sentado no pescoço do dragão
    g.updateMatrixWorld(true);
    const seat = (forma.seatLocal ? forma.seatLocal.clone() : new V(0, forma.seatY, forma.size.z * 0.12)).applyMatrix4(g.matrixWorld);
    m.root.visible = !G.fp; m.root.position.copy(seat); m.root.position.y -= 0.66; // quadril em cima das costas
    m.root.rotation.order = 'YXZ'; m.root.rotation.set(pitch, P.yaw, 0); m.body.position.y = 0;
    playClip(m, 'Drive', 0.3);
  } else m.root.visible = false;
};

// ---------------------------------------------------------------- SOPRO DE FOGO
let fogoOn = false, fogoT = 0, fogoLast = 0, fogoSnd = null;
function somFogo(on) {
  try {
    const a = actx();
    if (!fogoSnd) { const n = a.sampleRate * 2, b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = a.createBufferSource(); s.buffer = b; s.loop = true; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; const g = a.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(a.destination); s.start(); fogoSnd = { g }; }
    fogoSnd.g.gain.setTargetAtTime(on ? 0.4 * vol() : 0, a.currentTime, on ? 0.05 : 0.12);
  } catch {}
}
G.pararFogo = () => { if (!fogoOn) return; fogoOn = false; somFogo(false); };
setInterval(() => { if (fogoOn && performance.now() - fogoLast > 150) G.pararFogo(); }, 100); // nunca fica preso
G.fogoDragao = (P, dt) => {
  if (!forma) return;
  fogoLast = performance.now();
  if (!fogoOn) { fogoOn = true; rugido(); }
  somFogo(true);
  const g = forma.group; g.updateMatrixWorld(true);
  const boca = forma.cfg.humano ? new V(0, forma.size.y * 0.42, 0.4).applyMatrix4(g.matrixWorld) : new V(0, forma.size.y * 0.55, forma.size.z * 0.5).applyMatrix4(g.matrixWorld);
  const dir = P.aimDir(boca);
  // labareda: muitas partículas quentes saindo da boca
  for (let i = 0; i < 6; i++) {
    const v = dir.clone().multiplyScalar(rand(26, 38)).add(new V(rand(-2.5, 2.5), rand(-1.5, 2.5), rand(-2.5, 2.5)));
    FX.glow?.({ pos: boca.clone(), vel: v, color: Math.random() < 0.5 ? 0xffd36a : 0xff7a1a, endColor: 0xb01000, size: rand(0.5, 0.9), endSize: rand(2.5, 4), life: rand(0.55, 0.85), alpha: 0.95, drag: 1.2 });
  }
  if (Math.random() < dt * 25) FX.smoke({ pos: boca.clone().addScaledVector(dir, rand(10, 22)), vel: new V(rand(-1, 1), rand(1.5, 3), rand(-1, 1)), color: 0x2a2a2a, endColor: 0x555555, size: 1.2, endSize: 5, life: 2.2, alpha: 0.5 });
  if ((fogoT -= dt) > 0) return; fogoT = 0.1;
  const queima = (pos, r = 0) => { const d = pos.clone().sub(boca), dist = d.length(); return dist < 30 + r && d.normalize().dot(dir) > 0.93 - r * 0.01; };
  for (const a of G.actors) if (!a.dead && queima(a.pos.clone().setY(a.pos.y + 1), a.radius)) { a.damage(a.K.boss ? 30 : 26, G.player); if (a.kind === 'civil') { a.state = 'flee'; a.fleeFrom = P.pos.clone(); } }
  for (const c of G.cars || []) if (!c.wreck && c !== P.inCar && queima(c.pos.clone().setY(c.pos.y + 1), c.radius)) c.damage(45, G.player);
  for (const pr of G.mp?.list?.() || []) if (!pr.dead && queima(pr.pos.clone().setY(pr.pos.y + 1), 0.5)) G.mp.hit(pr, 9, 'fogo');
  // chão queimado onde a labareda encosta
  const fl = groundAt(boca.x + dir.x * 18, boca.z + dir.z * 18, boca.y);
  if (dir.y < -0.15 && Math.random() < 0.5) FX.decal?.('scorch', new V(boca.x + dir.x * 18, fl + 0.02, boca.z + dir.z * 18), undefined, rand(1.2, 2.4), 0x111111);
};

// ---------------------------------------------------------------- DRAGÕES DE MONTARIA PARADOS NO MUNDO
const parados = []; // { group, mixer, pos, yaw }
function colocarDragao(x, z, yaw, meu = false) {
  const r = encaixar('dragao_mont', 16, { clone: true }); if (!r) return null;
  const group = new THREE.Group(); group.add(r.holder);
  let mixer = null; if (r.anims?.length) { mixer = new THREE.AnimationMixer(r.inner); mixer.clipAction(r.anims[0]).play(); }
  ajustarPose(r, mixer);
  const y = groundAt(x, z, 999); group.position.set(x, y, z); group.rotation.y = yaw; G.scene.add(group);
  const d = { group, mixer, pos: new V(x, y, z), yaw, size: r.size, meu };
  parados.push(d); if (meu) meuDragao = d; return d;
}
// ---------------------------------------------------------------- TECLA 4: INVOCAR o seu dragão (desce do céu rugindo e pousa do seu lado); 4 de novo = MONTAR; montado, 4 = pousar e descer
let meuDragao = null, montarAoChegar = false;
function invocar(P) {
  if (!pronto.dragao_mont) { G.announce?.('⏳ O DRAGÃO ESTÁ A CAMINHO', 'carregando... tente de novo em instantes', '#ff7a1a'); return; }
  const side = new V(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), to = P.pos.clone().addScaledVector(side, 13); to.y = groundAt(to.x, to.z, P.pos.y + 50);
  let d = meuDragao;
  if (!d) { d = colocarDragao(to.x, to.z, P.yaw, true); if (!d) return; }
  const from = d.chegada ? d.group.position.clone() : to.clone().add(new V(rand(-60, 60), 90, rand(-60, 60)));
  if (!d.chegada && meuDragao && d.group.position.distanceTo(P.pos) < 30) { from.copy(d.group.position); }
  d.chegada = { from, to, t: 0, dur: Math.max(2.2, Math.min(5, from.distanceTo(to) / 35)) };
  d.group.position.copy(from); rugido(); G.shake = Math.max(G.shake || 0, 0.3);
  G.announce?.('🐉 DRAGÃO INVOCADO', 'ele está chegando... aperte 0 de novo para MONTAR', '#ff7a1a');
}
function montarMeu(P) {
  const d = meuDragao; if (!d) return false;
  if (d.chegada) { montarAoChegar = true; return true; }
  if (d.pos.distanceTo(P.pos) > 25) { montarAoChegar = true; invocar(P); return true; } // longe: ele vem até você e você monta
  G.scene.remove(d.group); parados.splice(parados.indexOf(d), 1); meuDragao = null;
  P.pos.copy(d.pos); P.yaw = d.yaw; P._dragaoMeu = true; G.setHero?.(true, 'montaria'); rugido();
  G.announce?.('🐉 MONTADO NO SEU DRAGÃO', 'W/A/S/D voa • Espaço sobe • Q desce • clique = FOGO • Shift/Z = rápido • 0 ou F pousa e desce', '#ff7a1a');
  return true;
}
function descerDragao(P) {
  const yaw = P.yaw, x = P.pos.x, z = P.pos.z, meu = !!P._dragaoMeu; P._dragaoMeu = false; P._pousando = false; G.keys.ControlLeft = false;
  G.setHero?.(false); colocarDragao(x, z, yaw, meu);
  P.pos.x += Math.cos(yaw) * 6; P.pos.z -= Math.sin(yaw) * 6; P.pos.y = groundAt(P.pos.x, P.pos.z, P.pos.y + 3);
}
addEventListener('keydown', e => {
  // dragão na tecla 0 (a tecla 4 voltou a ser o espaço de arma 4)
  if (e.code !== 'Digit0' || e.repeat || !G.started || G.paused || G.shopOpen || G.mapOpen) return;
  const P = G.player; if (!P || P.dead || P.inCar || P.ride || P.animal || G.interior) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (G.heroi?.skin === 'montaria') { // montado: pousa sozinho e desce
    const fl = groundAt(P.pos.x, P.pos.z, P.pos.y + 1);
    if (!P.flying || P.pos.y - fl < 3) return descerDragao(P);
    P._pousando = true; G.announce?.('🐉 POUSANDO...', '', '#ff7a1a'); return;
  }
  if (meuDragao) montarMeu(P); else invocar(P);
}, true);
let dragoesPostos = false;
onFrame(dt => {
  if (!dragoesPostos && pronto.dragao_mont && G.world) {
    dragoesPostos = true;
    const sp = G.world.spawn || { x: 0, z: 0 };
    colocarDragao(sp.x + 14, sp.z - 12, 0.6);
    colocarDragao(VILA.x - 20, VILA.z + 40, Math.PI);
  }
  for (const d of parados) {
    if (d.chegada) { // voando até o ponto de pouso, numa curva, batendo as asas forte
      const C = d.chegada; C.t += dt; const k = Math.min(1, C.t / C.dur), e2 = 1 - (1 - k) * (1 - k);
      const p = C.from.clone().lerp(C.to, e2); p.y += Math.sin(k * Math.PI) * 12 * (1 - k);
      const dir = C.to.clone().sub(C.from); d.group.rotation.y = Math.atan2(dir.x, dir.z); d.yaw = d.group.rotation.y;
      d.group.position.copy(p); d.mixer?.update(dt * 1.6);
      if (k >= 1) { d.chegada = null; d.pos.copy(C.to); G.shake = Math.max(G.shake || 0, 0.5); rugido();
        for (let i = 0; i < 30; i++) FX.smoke({ pos: C.to.clone().add(new V(rand(-5, 5), 0.3, rand(-5, 5))), vel: new V(rand(-8, 8), rand(0.5, 3), rand(-8, 8)), color: 0xa89f8e, size: 1, endSize: 4.5, life: 1.6, alpha: 0.45, drag: 1.5 });
        if (montarAoChegar) { montarAoChegar = false; montarMeu(G.player); } else G.announce?.('🐉 SEU DRAGÃO CHEGOU', 'aperte 0 para MONTAR', '#ff7a1a'); }
    } else d.mixer?.update(dt * 0.25); // respirando (asas mexendo devagar)
  }
  // montado e pediu para pousar: desce sozinho até o chão e desmonta
  const P = G.player;
  if (P?._pousando) { if (G.heroi?.skin !== 'montaria') P._pousando = false; else if (P.flying) G.keys.ControlLeft = true; else { G.keys.ControlLeft = false; descerDragao(P); } }
});
function dragaoPerto(p) { let best = null, bd = 14; for (const d of parados) { const dd = Math.hypot(d.pos.x - p.x, d.pos.z - p.z); if (dd < bd) { bd = dd; best = d; } } return best; }

// ---------------------------------------------------------------- PRÉ-AQUECIMENTO (evita a travada da 1ª vez que um modelo aparece)
let aquecido = false;
onFrame(() => {
  if (aquecido || !G.world || !G.started) return;
  const todos = ['ec135', 'lancha', 'jetski', 'onibus', 'dragao_mont', 'nemesis', 'oscar'];
  const qa = ['horse', 'cow', 'alce', 'urso', 'corca', 'burro', 'trex', 'wolf', 'fox', 'dog', 'cat', 'alpaca'];
  if (!todos.every(n => pronto[n]) || !qa.every(k => hasQA(k))) return;
  aquecido = true;
  const g = new THREE.Group(); g.name = 'aquecimento'; const P = G.player; g.position.set(P.pos.x, -400, P.pos.z); // bem embaixo do chão
  for (const n of todos) { const r = encaixar(n, 4, { clone: true }); if (r) g.add(r.holder); }
  for (const k of qa) { try { g.add(buildQAnimal(k).root); } catch {} }
  G.scene.add(g); G.recompilar?.();
  setTimeout(() => G.scene.remove(g), 4000);
});
// ---------------------------------------------------------------- MONTAR ANIMAIS
const DOMA = { cavalo: 0.85, burro: 0.9, vaca: 0.7, alce: 0.55, corca: 0.5 };
const ASSENTO = { cavalo: 0.6, burro: 0.62, vaca: 0.82, alce: 0.55, corca: 0.62 };
function animalPerto(p) { let best = null, bd = 3.4; for (const a of G.actors) { if (a.dead || !DOMA[a.kind] || a.ridden) continue; const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - a.radius; if (d < bd) { bd = d; best = a; } } return best; }
function montarAnimal(P, a) {
  P.animal = a; a.ridden = true; a.rideSpeed = 0; a.state = 'idle';
  P.domando = !a.domado ? { t: 0, ok: Math.random() < DOMA[a.kind] } : null;
  if (P.domando) G.announce?.('🤠 DOMANDO O ' + a.kind.toUpperCase() + '...', 'segure firme!', '#ffb020'); else G.announce?.('🐴 MONTADO', 'W anda • Shift galopa • A/D vira • Espaço pula • F desce', '#30d158');
}
function descerAnimal(P, jogado) {
  const a = P.animal; if (!a) return; P.animal = null; P.domando = null; a.ridden = false;
  const m = P.model; m.root.rotation.set(0, P.yaw, 0); if (m._base != null) m.root.scale.setScalar(m._base);
  const side = new V(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
  P.pos.copy(a.pos).addScaledVector(side, 1.6); P.pos.y = groundAt(P.pos.x, P.pos.z, a.pos.y + 3);
  if (jogado) { P.vy = 7; P.hv?.copy(side).multiplyScalar(6); P.damage?.(8, a); a.state = 'flee'; a.fleeFrom = P.pos.clone(); } else { P.vy = 0; P.hv?.set(0, 0, 0); }
}
// F: dragão de montaria / animal (antes de entrar em carro)
const _toggle = Player.prototype.tryCarToggle;
Player.prototype.tryCarToggle = function () {
  if (this.animal) return descerAnimal(this, false);
  if (G.heroi?.skin === 'montaria') { // descer do dragão (perto do chão)
    const fl = groundAt(this.pos.x, this.pos.z, this.pos.y + 1);
    if (this.pos.y - fl > 4) { G.announce?.('🐉 DESÇA PERTO DO CHÃO', 'Q desce', '#ffb020'); return; }
    return descerDragao(this);
  }
  if (!this.inCar && !this.ride && !this.carona) {
    const d = dragaoPerto(this.pos);
    if (d && !this.flying && !d.chegada) { if (d === meuDragao) { montarMeu(this); return; } G.scene.remove(d.group); parados.splice(parados.indexOf(d), 1); this.pos.copy(d.pos); this.yaw = d.yaw; G.setHero?.(true, 'montaria'); rugido(); G.announce?.('🐉 MONTADO NO DRAGÃO', 'W/A/S/D voa • Espaço sobe • Q desce • clique = FOGO • Shift/Z = rápido • F desce', '#ff7a1a'); return; }
    const a = animalPerto(this.pos);
    if (a) return montarAnimal(this, a);
  }
  return _toggle.call(this);
};
// dica na tela
const _near = () => G.nearDoor;
onFrame(() => {
  if (G.nearDoor && !G._heroisEmbrulhou) { // [battle] embrulha UMA vez só (antes crescia a cada quadro)
    G._heroisEmbrulhou = true; const prev = G.nearDoor; const fn = () => { const P = G.player; if (P && !P.inCar && !P.animal && !G.interior && !P.flying) { if (dragaoPerto(P.pos)) return { help: '🐉 Aperte <kbd>F</kbd> para <b>montar no dragão</b>', act: null }; const a = animalPerto(P.pos); if (a) return { help: `Aperte <kbd>F</kbd> para ${a.domado ? 'montar no' : '<b>domar</b> o'} <b>${a.kind}</b>`, act: null }; } return prev(); }; fn._herois = true; G.nearDoor = fn;
  }
  void _near;
});
// animal montado: o jogador controla; a IA dele fica parada
const _aupd = Actor.prototype.update;
Actor.prototype.update = function (dt) {
  if (!this.ridden) return _aupd.call(this, dt);
  const m = this.model; m.root.position.copy(this.pos); m.root.rotation.y = this.yaw;
  if (m.qa) animateQA(m, Math.abs(this.rideSpeed || 0), this.K.run, false, false, false, dt);
};
const _pupd = Player.prototype.update;
Player.prototype.update = function (dt) {
  const a = this.animal; if (!a) return _pupd.call(this, dt);
  if (a.dead || this.dead || this.inCar) { descerAnimal(this, false); return _pupd.call(this, dt); }
  const M = G.mouse, k = G.keys, sens = G.settings?.sensibilidade || 1;
  G.camYaw -= M.dx * 0.0025 * sens; G.camPitch = clamp(G.camPitch + M.dy * 0.002 * sens * (G.settings?.inverterY ? -1 : 1), -0.35, 1.1); M.dx = M.dy = 0; // respeita "inverter mouse"
  // doma: o bicho pula e gira tentando te derrubar
  if (this.domando) {
    const D = this.domando; D.t += dt; a.rideSpeed = 6; a.yaw += Math.sin(D.t * 9) * dt * 4; G.shake = Math.max(G.shake || 0, 0.25);
    if (D.t > 2) { if (D.ok) { a.domado = true; this.domando = null; G.announce?.('🎉 DOMADO!', `o ${a.kind} agora é seu • W anda • Shift galopa • F desce`, '#30d158'); sfx.click?.(); } else { G.announce?.('💥 DERRUBADO!', 'tente de novo', '#ff453a'); descerAnimal(this, true); return; } }
  } else {
    const run = k.ShiftLeft || k.ShiftRight, want = k.KeyW ? (run ? a.K.run * 1.15 : 3.8) : k.KeyS ? -1.6 : 0;
    a.rideSpeed += (want - a.rideSpeed) * (1 - Math.exp(-dt * 2.5));
    const turn = (k.KeyA ? 1 : 0) - (k.KeyD ? 1 : 0); a.yaw += turn * dt * (1.9 - Math.min(0.9, Math.abs(a.rideSpeed) / 14));
    a.pos.x += Math.sin(a.yaw) * a.rideSpeed * dt; a.pos.z += Math.cos(a.yaw) * a.rideSpeed * dt;
    const hit = collideCircle(a.pos, a.radius, a.pos.y + 0.3, true); if (hit) a.rideSpeed *= 0.5;
    // pulo
    a.vy = (a.vy || 0); if (k.Space && a.noChao) { a.vy = 6.5; a.noChao = false; }
    const fl = Math.max(groundAt(a.pos.x, a.pos.z, a.pos.y + 0.5), WATER_Y - 1.2);
    a.vy -= 20 * dt; a.pos.y += a.vy * dt; if (a.pos.y <= fl) { a.pos.y = fl; a.vy = 0; a.noChao = true; }
    // atropela quem estiver na frente galopando
    if (Math.abs(a.rideSpeed) > 6) for (const o of G.actors) if (o !== a && !o.dead && Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < a.radius + o.radius + 0.4) o.damage(a.rideSpeed * 4, G.player);
  }
  // jogador sentado no lombo
  const m = this.model, f = new V(Math.sin(a.yaw), 0, Math.cos(a.yaw)), seat = (QA_SIZE[a.model?.qa] || 1.6) * (ASSENTO[a.kind] || 0.6);
  this.pos.copy(a.pos); this.yaw = a.yaw;
  m.root.visible = !G.fp; m.root.position.copy(a.pos).addScaledVector(f, -0.1); m.root.position.y = a.pos.y + seat - 0.5; // sentado em cima da sela
  m.root.rotation.order = 'YXZ'; m.root.rotation.set(0, a.yaw, 0); playClip(m, 'Drive', 0.25);
  // atirar montado
  this.fireCd = (this.fireCd || 0) - dt; const W = WEAPONS[this.weapon];
  if (M.down && W && !W.melee && !W.rocket && this.fireCd <= 0 && (this.mag[this.weapon] || 0) > 0) { this.fireCd = W.rate * 1.1; const o = m.root.position.clone().setY(m.root.position.y + 1.4); shoot(this, o, this.aimDir(o), this.weapon); this.mag[this.weapon]--; }
  // câmera de montaria
  const fake = { pos: a.pos, T: { l: 3 }, camY: a.pos.y + seat + 1.2, speed: a.rideSpeed, yaw: a.yaw }, was = this.ride; this.ride = fake; this.updateCamera(dt); this.ride = was;
};
void spawnActor; void angleDiff;
