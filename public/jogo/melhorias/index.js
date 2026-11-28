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
import './escape.js';    // fogo e estalos no escapamento + ronco esportivo com marchas (fastback, esportivo, cupê, viatura)
import './distancia.js';  // desempenho: não desenha carros e pessoas escondidos pela névoa
