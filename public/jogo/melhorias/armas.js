// =====================================================================================
// SUGESTÃO 4 — TIROTEIO TÁTICO (inspirado em Counter-Strike, com o peso do RDR2)
//
// Precisa dos patches patches/04-armas-weapons.patch e patches/04-armas-player.patch
// (3 linhas em cada arquivo). Sem eles, este módulo só não faz nada — não quebra o jogo.
//
//  • RECUO EM PADRÃO: segurar o gatilho do AK/SMG sobe a mira e depois "serpenteia" para os
//    lados, sempre do mesmo jeito → dá para aprender a controlar puxando o mouse (CS).
//    Soltar o gatilho por um instante recupera a precisão.
//  • PRECISÃO DEPENDE DO MOVIMENTO: parado e mirando (botão direito) = laser;
//    andando = normal; correndo = espalha muito; pulando = quase aleatório.
//    O 1º tiro da pistola/sniper parado é perfeito (o famoso "first shot accuracy").
//  • TIRO NA CABEÇA: ×3 pistola, ×4 sniper, ×2,5 rifles (no patch) — com aviso na mira
//    e o ícone 💀 no feed quando mata. Dano também cai com a distância.
//  • IMPACTO POR SUPERFÍCIE: concreto solta poeira clara e lascas + furo na parede;
//    asfalto solta poeira escura; grama solta terra; metal de carro solta faísca.
//    Os furos ficam marcados (até 260 na cidade).
// =====================================================================================
import { G, THREE } from '../engine.js';
import { WEAPONS } from '../weapons.js';
import { isRoad } from '../world.js';
import { FX, bus, rnd, boxNormal, camDist, onFrame } from './fx.js';

// ---------------------------------------------------------------- padrões de recuo
// cada passo: [subida, lado] em radianos, somados tiro a tiro
const PATTERNS = {
  metralhadora: { up: [0.010, 0.012, 0.014, 0.014, 0.013, 0.011, 0.009, 0.006, 0.004, 0.003], side: n => (n < 9 ? 0.0015 * n : Math.sin((n - 9) * 0.55) * 0.028) },
  smg: { up: [0.006, 0.007, 0.008, 0.008, 0.007, 0.005, 0.004, 0.003], side: n => (n < 7 ? -0.001 * n : Math.sin((n - 7) * 0.7) * 0.016) },
  minigun: { up: [0.002, 0.002, 0.002], side: () => rnd(-0.01, 0.01) },
  pistola: { up: [0.012, 0.016, 0.018], side: n => rnd(-0.004, 0.004) * n },
  escopeta: { up: [0.03], side: () => 0 },
  sniper: { up: [0.05], side: () => 0 },
};
// [combate] armas novas (antes atiravam sem recuo nenhum): cada uma parecida com a "prima"
PATTERNS.m4 = { up: [0.008, 0.01, 0.011, 0.011, 0.01, 0.008, 0.006, 0.004, 0.003], side: n => (n < 8 ? -0.0012 * n : Math.sin((n - 8) * 0.6) * 0.02) };
PATTERNS.scorpion = { up: [0.005, 0.006, 0.007, 0.007, 0.006, 0.004, 0.003], side: n => (n < 6 ? 0.001 * n : Math.sin((n - 6) * 0.8) * 0.014) };
PATTERNS.dual = { up: [0.004, 0.005, 0.005, 0.004, 0.003], side: () => rnd(-0.008, 0.008) };
PATTERNS.magnum = { up: [0.03, 0.034], side: () => rnd(-0.006, 0.006) };
PATTERNS.carabina = { up: [0.018, 0.02], side: () => rnd(-0.003, 0.003) };
PATTERNS.cal50 = { up: [0.07], side: () => 0 };
const PRECISAS = new Set(['pistola', 'sniper', 'magnum', 'carabina', 'cal50']); // 1º tiro parado = certeiro
const LUNETA = id => id === 'sniper' || !!WEAPONS[id]?.luneta;
const RECOVER_MS = 260; // tempo sem atirar para a mira "zerar" de novo
const S = { n: 0, last: 0, upAcc: 0, sideAcc: 0 };

// velocidade real do jogador (medida pela posição)
const mv = { last: null, speed: 0, air: false };
onFrame((dt, raw) => {
  const P = G.player; if (!P) return;
  if (mv.last && raw > 0) { const d = Math.hypot(P.pos.x - mv.last.x, P.pos.z - mv.last.z) / raw; mv.speed += (d - mv.speed) * Math.min(1, raw * 12); }
  mv.last = { x: P.pos.x, z: P.pos.z }; mv.air = Math.abs(P.vy || 0) > 0.5 && !P.inCar;
});

const _up = new THREE.Vector3(0, 1, 0), _r = new THREE.Vector3();
G.applySpray = (player, dir, W, id) => {
  if (!W || W.melee || W.rocket || player.inCar) return;
  const now = performance.now();
  if (now - S.last > (W.rate * 1000 + RECOVER_MS)) { S.n = 0; S.upAcc = 0; S.sideAcc = 0; }
  S.last = now;
  // precisão conforme o movimento: espalhamento SÓ deste disparo (W._tiro, lido e zerado pelo shoot()).
  // [combate] antes mudava o W.spread da arma para sempre: a polícia herdava o "no-scope" ×6 ou a corrida do jogador
  const base = W.spread || 0;
  const aiming = G.mouse.right, still = mv.speed < 0.8, run = mv.speed > 5;
  let k = mv.air ? 4 : run ? 2.2 : still ? (aiming ? 0.35 : 0.7) : 1.15;
  if (S.n === 0 && still && PRECISAS.has(id)) k = aiming ? 0 : 0.2; // primeiro tiro certeiro
  if (LUNETA(id) && !aiming) k = Math.max(k, 6); // luneta sem mirar ("no-scope") é loteria
  if (id === 'escopeta') k = Math.min(k, 1.3);      // escopeta é escopeta
  W._tiro = base * k + (run && id !== 'escopeta' ? 0.012 : 0);
  // recuo em padrão
  const P = PATTERNS[id];
  if (P && S.n > 0) { // [battle] 1º tiro exato na mira; o recuo começa no 2º
    const i = Math.min(S.n - 1, P.up.length - 1);
    S.upAcc += P.up[i]; S.sideAcc = P.side(S.n);
    const up = Math.min(S.upAcc, 0.12), side = S.sideAcc;
    _r.crossVectors(dir, _up).normalize();
    dir.addScaledVector(_up, up).addScaledVector(_r, side).normalize();
    // a câmera acompanha metade do recuo (como o "view punch" do CS)
    G.recoil = (G.recoil || 0) + P.up[i] * 0.35;
  }
  S.n++;
};

// ---------------------------------------------------------------- impacto das balas
bus.on('bulletImpact', e => {
  const W = WEAPONS[e.weaponId]; if (!W || W.melee || W.rocket) return;
  if (e.dist >= e.range || camDist(e.end) > 120) return;
  const h = e.hit;
  if (h?.peer || h?.K || h === G.player) return; // gente: o sangue.js cuida
  const p = e.end, back = e.dir.clone().negate();
  if (h?.T) { // carro: metal
    FX.sparks(p, back, 10, 0xffe0a0, 9);
    FX.smoke({ pos: p, vel: back.clone().multiplyScalar(1.5), color: 0x777777, size: 0.1, endSize: 0.5, life: 0.4, alpha: 0.4 });
    bus.emit('surfaceHit', { kind: 'metal', pos: p });
    return;
  }
  let normal, kind;
  if (e.block) { normal = boxNormal(e.block, p); kind = e.block.shop && p.y < 4 && p.y > 0.4 ? 'vidro' : 'concreto'; }
  else { normal = new THREE.Vector3(0, 1, 0); kind = isRoad(p.x, p.z) ? 'asfalto' : 'terra'; }
  const C = { concreto: [0xb9b1a3, 0xd8d0c2], asfalto: [0x3a3a3a, 0x6a6a6a], terra: [0x5a4630, 0x7a6448], vidro: [0xc8e6ff, 0xffffff] }[kind];
  // poeira que sai da superfície (na direção da normal, um pouco para trás da bala)
  const out = normal.clone().multiplyScalar(0.8).addScaledVector(back, 0.4).normalize();
  for (let i = 0; i < (kind === 'vidro' ? 1 : 4); i++) FX.smoke({ pos: p.clone().addScaledVector(normal, 0.05), vel: out.clone().multiplyScalar(rnd(1, 3)).add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(0, 0.5), rnd(-0.4, 0.4))), color: C[0], endColor: C[1], size: 0.08, endSize: rnd(0.5, 0.9), life: rnd(0.6, 1.1), alpha: 0.55, drag: 4, gravity: 0.3 });
  // lascas
  for (let i = 0; i < 5; i++) FX.drop({ pos: p.clone().addScaledVector(normal, 0.05), vel: out.clone().multiplyScalar(rnd(2, 6)).add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(0, 2), rnd(-1.5, 1.5))), color: C[0], size: rnd(0.015, 0.035), life: 1.2, gravity: 16 });
  if (kind === 'concreto' && Math.random() < 0.25) FX.sparks(p, out, 3, 0xffd890, 5); // ricochete
  if (kind !== 'vidro') FX.decal('hole', p, normal, kind === 'terra' ? rnd(0.1, 0.14) : rnd(0.12, 0.17), kind === 'concreto' ? 0x2a2622 : 0x151515);
  bus.emit('surfaceHit', { kind, pos: p });
});

// ---------------------------------------------------------------- aviso de tiro na cabeça
let hsEl;
function hsPop(kill) {
  if (!hsEl) {
    hsEl = document.createElement('div');
    hsEl.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);margin-top:34px;font:800 13px/1 Segoe UI,Arial;letter-spacing:2px;color:#fff;text-shadow:0 0 6px #000,0 0 2px #000;pointer-events:none;opacity:0;transition:opacity .15s;z-index:20';
    document.body.appendChild(hsEl);
  }
  hsEl.textContent = kill ? '💀 NA CABEÇA' : 'NA CABEÇA';
  hsEl.style.color = kill ? '#ff4d4d' : '#ffe08a';
  hsEl.style.opacity = 1; clearTimeout(hsEl._t); hsEl._t = setTimeout(() => (hsEl.style.opacity = 0), 650);
}
G.onHeadshot = a => { setTimeout(() => { hsPop(a.dead); if (a.dead) G.feed?.(`💀 Tiro na cabeça em <b>${a.labelText || a.kind}</b>`, 'legend'); }, 0); bus.emit('headshot', { actor: a }); };

export const Armas = { PATTERNS };
