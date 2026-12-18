// [battle] ASSALTO AO BANCO (portado do jogo da Unity: World/BankVault.cs + Editor/OpenWorldSetup.Bank.cs)
// Um prédio comercial do Centro vira o "Banco da Cidade" (placa, colunas e marcador dourado no alto).
// Dentro: saguão, balcão dos caixas com vidro, cofre no fundo à direita.
// Tecla E no cofre: alarme (luz vermelha + sirene), 3 estrelas, furadeira por 18 s (fique a até 9 m),
// a porta redonda do cofre abre, R$ 30-60 mil caem no chão do cofre, 4 estrelas e reforço policial.
// O cofre reabastece 8 minutos depois.
import { G, THREE, rand, randInt, pick, sfx, makeLabel } from '../engine.js';
import { removeCollider, pbr } from '../world.js';
import { spawnActor } from '../actors.js';
import { feed, announce, addMoney } from '../hud.js';
import { INTERIOR } from '../interiors.js';
import { aoIniciar, fachada } from './lojas.js';

const { IX, IZ, BUILD, PROPS, PROP_URL, DEPTH, HOOKS, TICKS, prop, col, room, lights, canvasTex } = INTERIOR;
const W = 20, D = 16, H = 4;
const FURO = 18, RAIO = 9, RECARGA = 8 * 60;
const COFRE = { x: 6.5, z: -2.4 }; // ponto em frente à porta do cofre (relativo a IX/IZ)
DEPTH.banco = D;
PROP_URL.security_camera_01 = '/jogo/assets/unity/lojas/security_camera_01.glb';
PROPS.banco = ['potted_plant_01', 'modern_ceiling_lamp_01', 'security_camera_01', 'CashRegister_01'];
const fmt = n => 'R$ ' + Math.floor(n).toLocaleString('pt-BR');
const vazio = d => d.cofre?.abertoEm != null && G.t - d.cofre.abertoEm < RECARGA;

// ---------------------------------------------------------------- texturas
const marmore = (x, w, h) => {
  const n = 4; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? '#e9e4da' : '#d8d1c4'; x.fillRect(i * w / n, j * h / n, w / n, h / n); }
  for (let k = 0; k < 60; k++) { x.strokeStyle = `rgba(120,110,100,${rand(0.05, 0.2)})`; x.lineWidth = rand(0.5, 2); x.beginPath(); let px = rand(0, w), py = rand(0, h); x.moveTo(px, py); for (let s = 0; s < 6; s++) { px += rand(-40, 40); py += rand(-40, 40); x.lineTo(px, py); } x.stroke(); }
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2; for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * w / n, 0); x.lineTo(i * w / n, h); x.stroke(); x.beginPath(); x.moveTo(0, i * h / n); x.lineTo(w, i * h / n); x.stroke(); }
};
const gavetas = (x, w, h) => { x.fillStyle = '#9aa1a8'; x.fillRect(0, 0, w, h); const c = 8, r = 6; for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) { const px = i * w / c, py = j * h / r; x.fillStyle = '#b8bec4'; x.fillRect(px + 4, py + 4, w / c - 8, h / r - 8); x.fillStyle = '#4a4f55'; x.beginPath(); x.arc(px + w / c / 2, py + h / r / 2, 5, 0, 7); x.fill(); } };
const logo = (x, w, h) => { x.fillStyle = '#0d2a6b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffd60a'; x.lineWidth = 10; x.strokeRect(10, 10, w - 20, h - 20); x.fillStyle = '#ffd60a'; x.font = 'italic 900 62px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🏦 BANCO DA CIDADE', w / 2, h / 2 + 4); };
function quadro(root, x, y, z, ry, w, h, desenho, chave, brilho = 0.25) {
  const t = canvasTex(chave, 512, Math.round(512 * h / w), desenho, [1, 1]);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: brilho, roughness: 0.6 }));
  m.position.set(IX + x, y, IZ + z); m.rotation.y = ry; root.add(m); return m;
}
function inst(root, geo, mat, lista) {
  const im = new THREE.InstancedMesh(geo, mat, lista.length), m4 = new THREE.Matrix4();
  lista.forEach((p, i) => { m4.makeRotationY(p[3] || 0); m4.setPosition(p[0], p[1], p[2]); im.setMatrixAt(i, m4); });
  im.castShadow = im.receiveShadow = true; root.add(im); return im;
}
function caixa(root, w, h, d, x, y, z, mat, solido = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(IX + x, y, IZ + z); m.castShadow = m.receiveShadow = true; root.add(m);
  if (solido) col(root, IX + x - w / 2, IZ + z - d / 2, IX + x + w / 2, IZ + z + d / 2, y + h / 2);
  return m;
}

// ---------------------------------------------------------------- interior
BUILD.banco = (root, d) => {
  const parede = pbr('reboco', 2, { color: 0xefe6d2 }); parede.map?.repeat.set(5, 1.4);
  room(root, W, D, H, parede, new THREE.MeshStandardMaterial({ map: canvasTex('marmore', 512, 512, marmore, [5, 4]), roughness: 0.18, metalness: 0.05 }));
  const aco = new THREE.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.85, roughness: 0.35 });
  const concreto = new THREE.MeshStandardMaterial({ color: 0x6d7278, roughness: 0.8 });
  const madeira = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.45 });
  const ouro = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.25, emissive: 0x2a1a00 });
  // ---- cofre: sala blindada no fundo à direita (x 3..10, z -8..-3), abertura de 2 m em x 5.5..7.5
  caixa(root, 2.5, H, 0.5, 4.25, H / 2, -3, concreto); caixa(root, 2.5, H, 0.5, 8.75, H / 2, -3, concreto);
  caixa(root, 2, H - 2.3, 0.5, 6.5, 2.3 + (H - 2.3) / 2, -3, concreto, false);
  caixa(root, 0.5, H, 5, 3, H / 2, -5.5, concreto);
  quadro(root, 6.5, 2, -7.97, 0, 6.8, 3.6, gavetas, 'gavetas', 0.05); quadro(root, 9.97, 2, -5.5, -Math.PI / 2, 4.8, 3.6, gavetas, 'gavetas', 0.05);
  // barras de ouro empilhadas e pallets de dinheiro dentro do cofre
  const barras = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3 - j; k++) barras.push([IX + 4.3 + i * 0.32 + j * 0.16, 0.86 + j * 0.09, IZ - 7.2 + k * 0.2]);
  const mesaCofre = caixa(root, 1.8, 0.8, 1.1, 4.8, 0.4, -7, aco);
  inst(root, new THREE.BoxGeometry(0.28, 0.09, 0.14), ouro, barras);
  const notas = new THREE.MeshStandardMaterial({ color: 0x5f9e57, roughness: 0.8, emissive: 0x0c2a0c });
  const pallets = []; for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) pallets.push([IX + 8.2 + i * 0.55, 0.2 + j * 0.3, IZ - 7]);
  inst(root, new THREE.BoxGeometry(0.5, 0.28, 0.9), notas, pallets); col(root, IX + 7.9, IZ - 7.5, IX + 9.1, IZ - 6.5, 1);
  root.userData.mesaCofre = mesaCofre;
  // porta redonda do cofre (gira na dobradiça do lado esquerdo)
  const piv = new THREE.Group(); piv.position.set(IX + 5.45, 0, IZ - 2.62); root.add(piv);
  const disco = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.32, 40), aco); disco.rotation.x = Math.PI / 2; disco.position.set(1.05, 1.15, 0); disco.castShadow = true; piv.add(disco);
  const aro = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.05, 8, 40), new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 1, roughness: 0.2 })); aro.position.set(1.05, 1.15, 0.17); piv.add(aro);
  const volante = new THREE.Group(); volante.position.set(1.05, 1.15, 0.22); piv.add(volante);
  for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), ouro); r.rotation.z = i * Math.PI / 3; volante.add(r); }
  const cubo = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), ouro); cubo.rotation.x = Math.PI / 2; volante.add(cubo);
  // furadeira presa na porta (só aparece no assalto)
  const fura = new THREE.Group(); fura.position.set(1.55, 1.45, 0.3); fura.visible = false; piv.add(fura);
  const corpo = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.45), new THREE.MeshStandardMaterial({ color: 0xf0a000, roughness: 0.5 })); corpo.position.z = 0.25; fura.add(corpo);
  const broca = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.3, 8), aco); broca.rotation.x = Math.PI / 2; broca.position.z = -0.05; fura.add(broca);
  const tripe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x222222 })); tripe.position.set(0, -0.75, 0.3); fura.add(tripe);
  root.userData.cofre = { piv, volante, fura, broca };
  // colisão da porta fechada
  if (vazio(d)) piv.rotation.y = -1.75;
  else { col(root, IX + 5.5, IZ - 3.25, IX + 7.5, IZ - 2.45, 2.3); root.userData.colPorta = root.userData.cols[root.userData.cols.length - 1]; }
  // ---- balcão dos caixas com vidro (x -9..1, z -1.5)
  caixa(root, 10, 1.1, 0.9, -4, 0.55, -1.5, madeira);
  caixa(root, 10.1, 0.06, 1, -4, 1.13, -1.5, new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.25 }), false);
  const vidro = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.1), new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false }));
  vidro.position.set(IX - 4, 1.72, IZ - 1.62); root.add(vidro);
  for (let i = 0; i < 3; i++) prop(root, 'CashRegister_01', IX - 7.5 + i * 3, IZ - 1.6, 0, 1, 1.16, false);
  // mesas dos gerentes atrás
  for (const x of [-7.5, -2.5]) { caixa(root, 2.2, 0.76, 1, x, 0.38, -6.2, madeira); }
  // logotipo e relógio na parede
  quadro(root, -4, 3.05, -7.96, 0, 6, 1.1, logo, 'logobanco', 0.45);
  // ---- saguão: bancos de espera, postes com corda, plantas, câmeras
  const assentos = [[-7, 3.5], [-7, 5.5], [-3.5, 3.5], [-3.5, 5.5]];
  inst(root, new THREE.BoxGeometry(2, 0.12, 0.6), madeira, assentos.map(([x, z]) => [IX + x, 0.46, IZ + z]));
  inst(root, new THREE.BoxGeometry(1.9, 0.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x222831, metalness: 0.6, roughness: 0.4 }), assentos.map(([x, z]) => [IX + x, 0.2, IZ + z]));
  for (const [x, z] of assentos) col(root, IX + x - 1, IZ + z - 0.3, IX + x + 1, IZ + z + 0.3, 0.52);
  const postes = [-8, -6, -4, -2, 0].map(x => [IX + x, 0.5, IZ + 0.6]);
  inst(root, new THREE.CylinderGeometry(0.05, 0.12, 1, 10), ouro, postes);
  const corda = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 8, 6), new THREE.MeshStandardMaterial({ color: 0xa01020, roughness: 0.8 })); corda.rotation.z = Math.PI / 2; corda.position.set(IX - 4, 0.9, IZ + 0.6); root.add(corda);
  prop(root, 'potted_plant_01', IX - 9.3, IZ + 7.2); prop(root, 'potted_plant_01', IX + 9.3, IZ + 7.2); prop(root, 'potted_plant_01', IX + 2.2, IZ - 2.4);
  prop(root, 'security_camera_01', IX - 9.6, IZ + 7.6, Math.PI * 0.75, 1, 3.6, false); prop(root, 'security_camera_01', IX + 9.6, IZ + 1, -Math.PI * 0.6, 1, 3.6, false);
  for (const [x, z] of [[-5, 0], [5, 3], [-5, -5]]) prop(root, 'modern_ceiling_lamp_01', IX + x, IZ + z, 0, 1, H - 0.65, false);
  lights(root, [[-4, 2, 3.6], [5, 3, 3.6], [-4, -5, 3.6]], 0xfff0d6, 13);
  const luzCofre = new THREE.PointLight(0xfff2c0, 6, 9, 1.6); luzCofre.position.set(IX + 6.5, 3.4, IZ - 5.5); root.add(luzCofre);
  // ---- alarme: luz vermelha e giroflex (apagados até o assalto)
  const verm = new THREE.PointLight(0xff1010, 0, 30, 1.2); verm.position.set(IX, 3.5, IZ); root.add(verm);
  const giro = new THREE.MeshBasicMaterial({ color: 0x400000 });
  for (const [x, z] of [[0, 7.9], [6.5, -2.74], [-9.9, 0]]) { const g = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), giro); g.position.set(IX + x, 3.6, IZ + z); root.add(g); }
  root.userData.alarme = { verm, giro };
  // ---- pessoas: dois caixas, um gerente e o segurança
  const npc = (kind, x, z, yaw) => { const a = spawnActor(kind, IX + x, IZ + z); a.stay = true; a.yaw = yaw; a.inside = true; root.userData.npc.push(a); return a; };
  root.userData.caixas = [npc('civil', -7.5, -2.5, 0), npc('civil', -1.5, -2.5, 0), npc('civil', -7.5, -7, 0)];
  root.userData.seguranca = npc('policia', 8.5, 6.5, Math.PI * 1.25);
};

// ---------------------------------------------------------------- som: furadeira e alarme (Web Audio próprio)
let ac = null, furaSom = null;
function somFuradeira(on) {
  try {
    if (on && !furaSom) {
      ac ||= new AudioContext();
      const o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = 150; lfo.frequency.value = 9; lg.gain.value = 25; lfo.connect(lg).connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.8; g.gain.value = G.muted ? 0 : 0.05;
      o.connect(f).connect(g).connect(ac.destination); o.start(); lfo.start();
      furaSom = { o, lfo, g };
    } else if (!on && furaSom) { furaSom.o.stop(); furaSom.lfo.stop(); furaSom = null; }
  } catch { furaSom = null; }
}
// pausa, mapa aberto ou aba escondida: o update do interior para de rodar e a furadeira ficava tocando sem parar
// (o próprio update liga de novo quando o jogo volta)
setInterval(() => { if (furaSom && (G.paused || G.mapOpen || document.hidden)) somFuradeira(false); }, 250);

// ---------------------------------------------------------------- barra de progresso + vinheta vermelha
let hud = null;
function barra(p, txt, alerta) {
  if (!hud) {
    hud = document.createElement('div');
    hud.innerHTML = `<div id="bcVinheta" style="position:fixed;inset:0;pointer-events:none;z-index:28;box-shadow:inset 0 0 160px 40px rgba(255,0,0,.55);opacity:0;transition:opacity .25s"></div>
      <div id="bcBarra" style="position:fixed;left:50%;top:13%;transform:translateX(-50%);width:440px;pointer-events:none;z-index:29;display:none;font-family:'Arial Black',Arial;text-align:center;color:#fff;text-shadow:0 2px 4px #000">
        <div id="bcTxt" style="font-size:20px;margin-bottom:6px">🔩 FURANDO O COFRE</div>
        <div style="height:22px;background:rgba(0,0,0,.7);border:2px solid #ffd60a;border-radius:4px;overflow:hidden"><div id="bcFill" style="height:100%;width:0;background:linear-gradient(90deg,#ffd60a,#ff3b30)"></div></div></div>`;
    document.body.appendChild(hud);
  }
  const b = document.getElementById('bcBarra');
  if (p == null) { b.style.display = 'none'; document.getElementById('bcVinheta').style.opacity = 0; return; }
  b.style.display = ''; document.getElementById('bcFill').style.width = Math.round(p * 100) + '%';
  document.getElementById('bcTxt').innerHTML = txt; document.getElementById('bcTxt').style.color = alerta ? '#ff5c5c' : '#fff';
}

// ---------------------------------------------------------------- assalto
function policiais(I, n) {
  for (let i = 0; i < n; i++) {
    const a = spawnActor('policia', IX + rand(-2, 2), IZ + D / 2 - 1.5 - rand(0, 1)); a.inside = true; I.root.userData.npc.push(a);
  }
  feed(`🚓 ${n} policiais invadiram o banco!`, 'sab');
}
function estrelasAte(n) { const s = Math.ceil((G.wanted || 0) - 0.001); if (s < n) G.addWanted(n - s); G.wantedTimer = 0; }
function iniciar(I) {
  const d = I.door; if (I.assalto || vazio(d)) return;
  I.assalto = { prog: 0, t: 0, onda: 0, avisoT: 0, faiscaT: 0, somT: 0 };
  I.root.userData.cofre.fura.visible = true;
  estrelasAte(3);
  const seg = I.root.userData.seguranca; if (seg && !seg.dead) { seg.stay = false; seg.say?.('PARADO! É UM ASSALTO!', 3); }
  for (const c of I.root.userData.caixas || []) if (!c.dead) c.say?.(pick(['Socorro!', 'Não atira!', 'Alguém chama a polícia!', 'Meu Deus!']), 4);
  announce('🚨 ASSALTO AO BANCO!', `fique perto do cofre por ${FURO} s`, '#ff3b30');
  feed('🚨 <b>ASSALTO AO BANCO DA CIDADE!</b> O streamer está arrombando o cofre! Alarme disparado!', 'sab');
  sfx.alarm?.(); sfx.siren?.();
}
function abrirCofre(I) {
  const A = I.assalto, d = I.door, U = I.root.userData;
  A.fase = 'abrindo'; A.t = 0;
  U.cofre.fura.visible = false; somFuradeira(false);
  if (U.colPorta) { removeCollider(U.colPorta); const k = U.cols.indexOf(U.colPorta); if (k >= 0) U.cols.splice(k, 1); U.colPorta = null; }
  sfx.crash?.(); sfx.reload?.('escopeta'); G.shake = Math.max(G.shake || 0, 0.35);
  // o dinheiro cai no chão do cofre em maços
  const total = randInt(30, 60) * 1000, n = 12; let resto = total, perdido = 0;
  for (let i = 0; i < n; i++) {
    const v = i === n - 1 ? resto : Math.round(total / n * rand(0.7, 1.3) / 10) * 10; resto -= v;
    const antes = G.cash.length;
    G.dropCash(IX + rand(4, 9.2), IZ + rand(-6.6, -3.6), v);
    if (G.cash.length === antes) perdido += v; // limite de maços no chão: vai direto para a carteira
  }
  if (perdido > 0) addMoney(perdido, 'cofre');
  d.cofre = { abertoEm: G.t };
  estrelasAte(4);
  announce('💰 COFRE ABERTO!', `${fmt(total)} no chão — pegue e FUJA!`, '#30d158');
  feed(`💰 O streamer abriu o cofre do banco: <b>${fmt(total)}</b>! A polícia está chegando com tudo!`, 'legend');
  policiais(I, 3);
}
HOOKS.banco = {
  onEnter(I) {
    const d = I.door;
    if (vazio(d)) announce('🏦 BANCO DA CIDADE', `cofre vazio — reabastece em ${Math.ceil((RECARGA - (G.t - d.cofre.abertoEm)) / 60)} min`, '#ffd60a');
    else announce('🏦 BANCO DA CIDADE', 'o cofre fica no fundo, à direita — aperte E nele', '#ffd60a');
  },
  onLeave(I) {
    somFuradeira(false); barra(null);
    if (I.assalto && !I.assalto.fase) feed('🏃 O streamer fugiu do banco sem abrir o cofre!', 'sab');
    I.assalto = null;
  },
  near(I, P) {
    if (Math.hypot(P.pos.x - (IX + COFRE.x), P.pos.z - (IZ + COFRE.z)) > 2.6) return null;
    const d = I.door;
    if (I.assalto && !I.assalto.fase) return { help: `🔩 Furando o cofre… <b>${Math.round(I.assalto.prog * 100)}%</b><br><small>fique a até ${RAIO} m do cofre</small>` };
    if (vazio(d)) { const s = Math.max(0, Math.ceil(RECARGA - (G.t - d.cofre.abertoEm))); return { help: `Cofre vazio. Reabastece em <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>.` }; }
    return { help: 'Aperte <kbd>E</kbd> para <b>ARROMBAR O COFRE</b> 💰<br><small>alarme, 3 estrelas e 18 s de furadeira</small>', act: () => iniciar(I) };
  },
  update(dt, I) {
    const U = I.root.userData, A = I.assalto, P = G.player;
    // luzes do alarme
    const ligado = !!A || (vazio(I.door) && G.t - I.door.cofre.abertoEm < 60);
    if (ligado) {
      const pisca = Math.sin(G.t * 9) > 0;
      U.alarme.verm.intensity = 10 + Math.sin(G.t * 9) * 8; U.alarme.giro.color.setHex(pisca ? 0xff2020 : 0x400000);
      if ((U.alarmeT = (U.alarmeT || 0) - dt) <= 0) { U.alarmeT = 1.2; sfx.alarm?.(); }
    } else if (U.alarme.verm.intensity) { U.alarme.verm.intensity = 0; U.alarme.giro.color.setHex(0x400000); }
    if (!A) return;
    if (A.fase === 'abrindo') {
      A.t += dt; const k = Math.min(1, A.t / 2.2), e = 1 - Math.pow(1 - k, 3);
      U.cofre.piv.rotation.y = -1.75 * e; U.cofre.volante.rotation.z = -e * 6;
      barra(null);
      if (k >= 1) I.assalto = null;
      return;
    }
    G.wantedTimer = 0;
    const dist = Math.hypot(P.pos.x - (IX + COFRE.x), P.pos.z - (IZ + COFRE.z));
    const perto = dist < RAIO && !P.dead;
    if (perto) A.prog = Math.min(1, A.prog + dt / FURO);
    somFuradeira(perto);
    if (furaSom) furaSom.g.gain.value = G.muted ? 0 : 0.05 * ((G.settings?.volumeGeral ?? 0.8) / 0.8) * (G.settings?.volumeEfeitos ?? 1); // [hud] segue o volume do menu
    U.cofre.broca.rotation.y += dt * 40;
    if (perto && (A.faiscaT -= dt) <= 0) { A.faiscaT = 0.06; const p = new THREE.Vector3(); U.cofre.broca.getWorldPosition(p); for (let i = 0; i < 2; i++) G.spawnSpark?.(p.clone()); G.shake = Math.max(G.shake || 0, 0.04); }
    barra(A.prog, perto ? `🔩 FURANDO O COFRE ${Math.round(A.prog * 100)}%` : '⚠️ VOLTE PARA O COFRE!', !perto);
    document.getElementById('bcVinheta').style.opacity = Math.sin(G.t * 9) > 0 ? 1 : 0.3;
    if (!perto && (A.avisoT -= dt) <= 0) { A.avisoT = 4; announce('⚠️ VOLTE PARA O COFRE!', `a furadeira só funciona a até ${RAIO} m`, '#ff9f0a'); }
    // reforços durante a furação
    if (A.onda === 0 && A.prog > 0.3) { A.onda = 1; policiais(I, 2); }
    if (A.onda === 1 && A.prog > 0.7) { A.onda = 2; policiais(I, 2); announce('🚔 REFORÇO POLICIAL!', 'aguenta firme!', '#4a8bff'); }
    if (A.prog >= 1) abrirCofre(I);
  },
};
// cofre reabastece depois de 8 minutos
TICKS.push(() => {
  const d = banco; if (!d?.cofre || d.cofre.abertoEm == null) return;
  if (G.t - d.cofre.abertoEm >= RECARGA && G.interior?.door !== d) { d.cofre = null; feed('🏦 O cofre do <b>Banco da Cidade</b> foi reabastecido. Quem vai arriscar?', 'help'); }
});

// ---------------------------------------------------------------- prédio do banco na cidade
let banco = null;
aoIniciar(() => {
  const Wd = G.world, ini = Wd.spawn || { x: 0, z: 0 };
  const dist = d => Math.hypot(d.x - ini.x, d.z - ini.z);
  const lojas = Wd.doors.filter(d => d.type === 'loja');
  // prédio comercial do Centro, de frente para a rua, não colado no ponto de início
  const cand = lojas.filter(d => d.district === 'centro' && dist(d) > 50).sort((a, b) => dist(a) - dist(b));
  const d = cand[0] || lojas.filter(d => d.district === 'comercial').sort((a, b) => dist(a) - dist(b))[0] || lojas.sort((a, b) => dist(a) - dist(b))[0];
  if (!d) return;
  d.type = 'banco'; d.name = 'Banco da Cidade'; d.cor = 0xffd60a; banco = d;
  fachada(d, 'BANCO DA CIDADE', '#0d2a6b', '#ffd60a', 7, 1.6, 3.9);
  // colunas brancas dos lados da porta + marcador dourado no alto do prédio
  const wx = d.x - d.nx * 1.3, wz = d.z - d.nz * 1.3, tx = d.nz, tz = -d.nx;
  const colGeo = new THREE.CylinderGeometry(0.32, 0.38, 4.6, 14), colMat = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.6 });
  const colunas = new THREE.InstancedMesh(colGeo, colMat, 4), m4 = new THREE.Matrix4();
  [-2.6, -1.6, 1.6, 2.6].forEach((o, i) => { m4.makeTranslation(wx + d.nx * 0.5 + tx * o, 2.3, wz + d.nz * 0.5 + tz * o); colunas.setMatrixAt(i, m4); });
  colunas.castShadow = true; G.scene.add(colunas);
  const topo = (d.b?.h || 12) + 5, cx = d.b ? (d.b.x0 + d.b.x1) / 2 : wx, cz = d.b ? (d.b.z0 + d.b.z1) / 2 : wz;
  const lbl = makeLabel('🏦 BANCO', '#ffd60a', 'rgba(13,42,107,.85)', 4); lbl.position.set(cx, topo, cz); G.scene.add(lbl);
  feed('🏦 O <b>Banco da Cidade</b> abriu no Centro (placa dourada no alto). O cofre tem até <b>R$ 60 mil</b>…', 'legend');
}, 0);
G.banco = { porta: () => banco, marcar: () => { if (banco) G.waypoint = { x: banco.x, z: banco.z, name: banco.name }; } };
