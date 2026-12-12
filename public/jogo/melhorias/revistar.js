// [battle] REVISTAR CORPOS (do LootableBody.cs da Unity). Perto do corpo de um policial, gangue ou bandido do morro,
// aperte E (no celular o botão ✋ E acende): pega um trocado, às vezes munição e, de vez em quando, a arma dele.
// Cada corpo só pode ser revistado 1 vez e só enquanto está no chão (some ~18 s depois de morrer).
// É complemento do dinheiro que já cai do corpo (que continua igual): valores pequenos, de propósito.
// Console: G.revistar.perto() (corpo revistável mais perto) • G.revistar.contagem
import { G, rand, randInt, sfx } from '../engine.js';
import { WEAPONS } from '../weapons.js';
import { announce, addMoney } from '../hud.js';
import { onFrame } from './fx.js';

const TIPOS = new Set(['policia', 'gangue']); // bandidos do morro são 'gangue' com a.bandido
const RAIO = 1.9, TEMPO_CORPO = 17;
let contagem = 0;

function corpoPerto() {
  const P = G.player; if (!P || P.dead || P.inCar || P.ride || G.interior) return null;
  let best = null, bd = RAIO;
  for (const a of G.actors) {
    if (!a.dead || a.revistado || !TIPOS.has(a.kind) || a.deadT > TEMPO_CORPO || a.inside) continue;
    const d = Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z);
    if (d < bd && Math.abs((a.pos.y || 0) - P.pos.y) < 2.5) { bd = d; best = a; }
  }
  return best;
}

function revistar(a) {
  if (!a || a.revistado) return;
  a.revistado = true; contagem++;
  const P = G.player, partes = [];
  // dinheiro: um trocado (15% de chance de uma graninha a mais; bandido/gangue carregam mais que polícia)
  const rico = a.kind === 'gangue' ? 0.2 : 0.12;
  const cash = Math.random() < rico ? randInt(80, 220) : randInt(8, 60);
  addMoney(cash, 'revistou');
  partes.push(`R$ ${cash}`);
  // arma do morto: se você não tem, 22% de chance de levar (com pouca bala); se tem, vira munição
  const w = a.weapon && WEAPONS[a.weapon] && !WEAPONS[a.weapon].melee ? a.weapon : null;
  if (w && !P.has(w) && Math.random() < (a.bandido ? 0.3 : 0.22)) {
    const n = Math.max(6, Math.round((WEAPONS[w].mag || 12) * rand(0.6, 1.2)));
    P.give(w, n); partes.push(`🔫 ${WEAPONS[w].name}`);
  } else if (Math.random() < 0.55) {
    // munição: da arma dele (se você tem) ou da arma na mão
    const alvo = w && P.has(w) ? w : (!WEAPONS[P.weapon]?.melee && P.weapons[P.weapon] !== Infinity ? P.weapon : null);
    if (alvo && P.weapons[alvo] !== Infinity) {
      const n = Math.max(2, Math.round((WEAPONS[alvo].mag || 10) * rand(0.4, 0.9)));
      P.weapons[alvo] = (P.weapons[alvo] || 0) + n; partes.push(`📦 +${n} balas`);
    }
  }
  // policial às vezes leva curativo (como o kit da Unity, menor)
  if (Math.random() < (a.kind === 'policia' ? 0.15 : 0.08) && P.hp < 100) { P.hp = Math.min(100, P.hp + 25); partes.push('❤️ curativo'); }
  if (sfx.cash) sfx.cash(); else sfx.pickup?.();
  announce('🔍 CORPO REVISTADO', partes.join('  •  '), '#30d158');
}

function perto() {
  const a = corpoPerto(); if (!a) return null;
  const quem = a.bandido ? 'do bandido' : a.kind === 'policia' ? 'do policial' : 'do bandido';
  return { help: `🔍 Aperte <kbd>E</kbd> para <b>revistar o corpo</b> ${quem}.`, act: () => revistar(a) };
}

// entra na cadeia do E (portas, caixas eletrônicos...): as portas têm prioridade, o corpo vem depois
onFrame(() => {
  if (G.nearDoor && !G._revistarEmbrulhou) { G._revistarEmbrulhou = true; const prev = G.nearDoor; G.nearDoor = () => prev() || perto(); }
});

G.revistar = { perto: () => corpoPerto(), get contagem() { return contagem; } };
