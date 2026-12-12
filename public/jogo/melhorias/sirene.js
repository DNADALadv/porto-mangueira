// =====================================================================================
// SIRENE DO JOGADOR NAS VIATURAS (PlayerSiren.cs do jogo da Unity)
//  • Dirigindo uma viatura (qualquer veículo com T.police: viatura, Viatura Raptor...), aperte H DUAS VEZES
//    rápido (o H sozinho continua sendo a buzina): desligada → sirene longa → sirene rápida → desligada.
//    No celular: dois toques no botão BUZINA (ele manda o H). Pelo console: G.sirene.alternar().
//  • Com a sirene ligada: som contínuo (assets/sons/unity/sirene_loop), brilho vermelho/azul piscando no teto
//    e o trânsito da frente encosta na beira da pista e quase para (vehicles.js chama G.sireneEncosta).
//  • Desliga sozinha ao sair, ao explodir a viatura ou ao pausar.
// =====================================================================================
import { G, THREE, setLoop, hasSound, sfx } from '../engine.js';
import { onFrame } from './fx.js';

const NOMES = ['🔕 SIRENE DESLIGADA', '🚨 SIRENE 1 (longa)', '🚨 SIRENE 2 (rápida)'];
const S = { modo: 0, carro: null, ultH: 0, brilho: null, tSom: 0 };
const LOOP = 'unity/sirene_loop';

function viatura() { const c = G.player?.inCar; return c && c.driver === 'player' && c.T?.police && !c.wreck ? c : null; }
function mudar(m, aviso = true) {
  S.modo = m; S.carro = m ? viatura() : null;
  if (!m) { setLoop(LOOP, 0); if (S.brilho) S.brilho.visible = false; }
  if (aviso) G.announce?.(NOMES[m], m ? 'H duas vezes troca • os carros encostam' : 'H duas vezes liga', m ? '#4a8bff' : '#bbbbbb');
}
// H duas vezes (o main.js já toca a buzina em cada H; aqui só conta o intervalo)
addEventListener('keydown', e => {
  if (e.code !== 'KeyH' || e.repeat || !G.started || G.paused || G.shopOpen || document.activeElement?.tagName === 'INPUT') return;
  if (!viatura()) { S.ultH = 0; return; }
  const t = performance.now();
  if (t - S.ultH < 380) { S.ultH = 0; mudar((S.modo + 1) % 3); } else S.ultH = t;
});

// brilho no teto (sprites somados; luz de verdade recompilaria todos os materiais da cena)
function textura() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function brilho(c) {
  if (!S.brilho) {
    const t = textura(), mk = cor => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: cor, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(1.6); return s; };
    S.brilho = new THREE.Group(); S.brilho.add(mk(0xff2020), mk(0x2050ff)); S.brilho.userData.own = true;
  }
  if (S.brilho.parent !== c.model) {
    S.brilho.removeFromParent(); S.brilho.visible = false;
    // teto: topo da caixa do modelo, no espaço do próprio carro
    const r = c.model.rotation.clone(), p = c.model.position.clone(); c.model.rotation.set(0, 0, 0); c.model.position.set(0, 0, 0); c.model.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(c.model); c.model.rotation.copy(r); c.model.position.copy(p); c.model.updateMatrixWorld(true);
    c.model.add(S.brilho);
    S.brilho.position.set(0, (isFinite(b.max.y) ? b.max.y : c.T.h + 0.6) + 0.15, 0);
    S.brilho.children[0].position.set(-0.4, 0, 0); S.brilho.children[1].position.set(0.4, 0, 0);
  }
  return S.brilho;
}

// trânsito: o carro da frente, indo para o mesmo lado e com a viatura atrás dele, encosta (fica encostado 3 s)
G.sireneEncosta = car => {
  if (car._encAte && G.t < car._encAte) return 1;
  const pc = S.modo ? S.carro : null; if (!pc || car === pc || car.chase) return 0;
  const dx = car.pos.x - pc.pos.x, dz = car.pos.z - pc.pos.z, d = Math.hypot(dx, dz); if (d > 45 || d < 0.5) return 0;
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  if ((dx * fx + dz * fz) / d < 0.5) return 0; // a viatura não está atrás dele
  if (fx * Math.sin(pc.yaw) + fz * Math.cos(pc.yaw) < 0.3) return 0; // contramão / cruzando
  car._encAte = G.t + 3; return 1;
};

onFrame(dt => {
  if (!S.modo) return;
  const c = viatura();
  if (!c || c !== S.carro || G.player.dead) { mudar(0, !!c); return; }
  const rapida = S.modo === 2;
  if (hasSound(LOOP)) setLoop(LOOP, 0.5, rapida ? 1.55 : 1, 'fx');
  else if ((S.tSom -= dt) <= 0) { S.tSom = rapida ? 0.5 : 0.8; sfx.siren(c.pos); }
  const b = brilho(c), on = Math.floor(G.t * (rapida ? 9 : 5)) % 2; b.visible = true; b.children[0].visible = !!on; b.children[1].visible = !on;
});
// pausa/menu: o loop para junto (o onFrame não roda com o jogo pausado)
setInterval(() => { if (S.modo && (G.paused || G.mapOpen || !G.started)) setLoop(LOOP, 0); }, 250);

G.sirene = { alternar: () => viatura() && mudar((S.modo + 1) % 3), get modo() { return S.modo; } };
