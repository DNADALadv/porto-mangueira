// Carrega todas as sugestões de uma vez. Para testar uma de cada vez, apague as linhas que
// não quiser — cada módulo funciona sozinho (todos dependem apenas do fx.js).
// Instalação: no main.js, logo depois de `import './live.js';`, adicione:
//   import './melhorias/index.js';
import './fx.js';        // base: partículas macias, decalques e eventos (obrigatório)
import './ragdoll.js';   // 1. corpo voando no atropelamento/explosão, quedas realistas
import './sangue.js';    // 2. sangue: névoa, gotas, manchas, poças, rastro
import './carros.js';    // 3. fumaça, fogo, pneu, escapamento, faíscas, explosão de cinema
import './armas.js';     // 4. recuo em padrão, precisão, tiro na cabeça, impacto por superfície (+ patches)
import './deadeye.js';   // 5. Olho de Falcão (tecla V)
import './som.js';       // 6. acústica da cidade, bala passando, impactos, coração, zumbido
import './visual.js';    // 7. pós-processamento de cinema e feedback de dano
import './fluidez.js';   // 8. medidor (F9), pools, mouse cru, aquecimento de shaders (+ patches 08-*)
import './teclas.js';    // proteção dos atalhos do navegador (Ctrl+S, Ctrl+W...) durante a partida
import './radio.js';     // rádio do carro: 5 estações, tecla T
import './acrobacia.js'; // pouso de herói, mergulho (Shift no ar) e câmera dinâmica (+ player.js [acrobacia])
import './combate.js';   // combo corpo a corpo, esquiva perfeita (Z), foco, golpe final (+ player.js [combate])
import './colisao.js';   // jogador, pessoas, inimigos e carros não se atravessam (+ player.js [colisao])
import './fisica.js';     // Jolt Physics (preguiçoso, fora do modo leve)
import './destruicao.js'; // muros de tijolo destrutíveis + crateras
import './escape.js';    // fogo e estalos no escapamento + ronco esportivo com marchas (fastback, esportivo, cupê, viatura)
import './distancia.js';  // desempenho: não desenha carros e pessoas escondidos pela névoa
import './missoes.js';   // [missoes] campanha com 8 missões, nível/reputação e desafios do dia (F2 = diário)
import './velhooeste.js'; // Vila Rio Seco (velho oeste) + saloon e casas de madeira; usa plato.js
import './novayork.js';  // Nova York no leste (prédios CC BY + arranha-céus); usa plato.js
import './praiakit.js';  // guarda-sóis, cadeiras e caixas térmicas na orla
import './efeitos.js';    // Effekseer: explosões, faíscas, magias (preguiçoso; desligado no modo leve)
import './navegacao.js';  // Recast: malha de navegação por blocos, caminhos da IA e multidão (G.nav)
// terreno.js é carregado pelo main.js depois da semente (ele espera G.scene/G.world: import estático travaria o carregamento)
