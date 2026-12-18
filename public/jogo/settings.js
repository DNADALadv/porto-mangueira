// Configurações do jogo (menu dentro do jogo) + predefinições de qualidade para não travar.
import { G } from './engine.js';

// predefinições de qualidade: o que mais pesa no PC
export const PRESETS = {
  // [qualidade] baixo: agora com pós-processamento leve (antisserrilhado, cor e nitidez), sem brilho nem oclusão
  baixo: { pixel: 0.75, shadowSize: 1024, shadowEvery: 3, post: true, semBloom: true, fxaa: true, nitidezExtra: 0.25, propsLeves: true, distLonge: 110, ao: false, reflexoAgua: false, lampLights: 0, pessoas: 12, transito: 8, props: 0.45, sombraPessoas: 0 },
  // [desempenho] médio medido no Intel Iris: sem oclusão (15 ms), bloom em meia resolução, FXAA (1 passada) e sombra a cada 3 quadros
  medio: { pixel: 1, shadowSize: 2048, shadowEvery: 3, post: true, ao: false, n8ao: false, fxaa: true, bloomMeio: true, propsLeves: true, distLonge: 150, reflexoAgua: false, lampLights: 2, pessoas: 18, transito: 12, props: 0.75, sombraPessoas: 25 },
  alto:  { pixel: 1.25, shadowSize: 2048, shadowEvery: 2, post: true, ao: false, n8ao: false, fxaa: true, bloomMeio: true, /* [desempenho] medido no Iris Xe: a oclusão (N8AO) + SMAA pesavam ~5 ms; ficam só no ultra */ distLonge: 220, aoSamples: 8, reflexoAgua: true, lampLights: 4, pessoas: 24, transito: 16, props: 1, sombraPessoas: 40 },
  // [qualidade] ultra: filtro anisotrópico máximo nas texturas e distância de desenho maior
  ultra: { pixel: 1.5, shadowSize: 4096, shadowEvery: 1, post: true, ao: true, n8ao: 'full', anisoMax: true, distLonge: 450, aoSamples: 16, reflexoAgua: true, lampLights: 6, pessoas: 30, transito: 20, props: 1, sombraPessoas: 60 },
};
// [celular] no celular cada qualidade usa os MESMOS nomes (baixo/medio/alto/ultra: os módulos que olham o nome continuam certos),
// com estes ajustes por cima: resolução de no máximo 1x a 2x (a tela do celular tem 2-3 pixels por ponto), sem pós-processamento
// no baixo/médio (o antisserrilhado é o do próprio aparelho), sombra pequena, menos gente/carros, névoa e distância de desenho
// menores (far), filtro anisotrópico baixo e resolução automática podendo descer até 60%.
export const PRESETS_CELULAR = {
  baixo: { pixel: 1, post: false, shadowSize: 512, shadowEvery: 4, aniso: 1, distLonge: 80, lampLights: 0, pessoas: 7, transito: 5, props: 0.3, sombraPessoas: 0, reflexoAgua: false, neblina: 2.4, far: 900, dynMin: 0.6 },
  medio: { pixel: 1.25, post: false, shadowSize: 1024, shadowEvery: 3, aniso: 2, distLonge: 110, lampLights: 0, pessoas: 10, transito: 7, props: 0.45, sombraPessoas: 0, reflexoAgua: false, neblina: 1.9, far: 1300, dynMin: 0.6 },
  alto: { pixel: 1.5, post: true, semBloom: true, fxaa: true, shadowSize: 1024, shadowEvery: 2, aniso: 4, distLonge: 150, lampLights: 2, pessoas: 14, transito: 10, props: 0.7, sombraPessoas: 20, reflexoAgua: false, neblina: 1.45, far: 1800, dynMin: 0.6 },
  ultra: { pixel: 2, shadowSize: 2048, n8ao: true, fxaa: true, bloomMeio: true, anisoMax: false, aniso: 8, distLonge: 220, lampLights: 4, pessoas: 20, transito: 14, sombraPessoas: 30, far: 2400, dynMin: 0.7 }, // (sombra 4096 = 64 MB só dela: derruba o iPhone)
};
let presetsCel = null;
export const DEFAULTS = {
  qualidade: 'medio', resolucaoAuto: true, brilho: 1, contraste: 1, saturacao: 1.05, sombras: true, distancia: 1, fov: 68, fpsMax: '0',
  volumeGeral: 0.8, volumeEfeitos: 1, volumeAmbiente: 0.7, volumeMotor: 0.8,
  sensibilidade: 1, inverterY: false, hora: 'ciclo', noite: 'clara', volRadio: 0.7, velocidadeDia: 1, clima: 'auto',
  densidadePessoas: 1, densidadeTransito: 1, mostrarPresentes: true, mostrarMinimapa: true, mostrarFps: false, tremerTela: true, personagem: 'heroi', monstrosNoite: true, monstrosHorario: 'noite', prediosReais: true,
  sangue: 'realista', efeitosTela: true, // [melhorias]
  radioAoVivo: false, // [hud] rádios de verdade tocam música com direitos autorais: na live isso pode silenciar/derrubar a transmissão
};
// [celular] padrões do celular: qualidade baixa, sem sombra, 30 FPS (menos calor e bateria). O menu continua podendo mudar tudo.
const DEFAULTS_CELULAR = { qualidade: 'baixo', sombras: false, fpsMax: '30', saturacao: 1 };
export const padroes = () => (G.celular ? { ...DEFAULTS, ...DEFAULTS_CELULAR } : { ...DEFAULTS });
// [celular] configurações guardadas separadas: testar ?celular=1 no PC não estraga as do PC (e vice-versa)
export const chaveSettings = () => (G.celular ? 'pm_settings_cel' : 'pm_settings');
export function loadSettings() {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(chaveSettings()) || '{}'); } catch {}
  G.settings = { ...padroes(), ...saved };
  if (!G.settings._heroi1) { G.settings._heroi1 = true; G.settings.personagem = 'heroi'; } // [personagem] passa a usar o homem de roupa preta uma vez
  if (!PRESETS[G.settings.qualidade]) G.settings.qualidade = G.celular ? 'baixo' : 'medio';
  // [celular] o aparelho perdeu a placa de vídeo nesta sessão (memória cheia): volta para o mais leve, sem sombra
  if (G.celular && G.memoriaCritica) { try { if (+sessionStorage.getItem('bb_perdas') > 0) Object.assign(G.settings, { qualidade: 'baixo', sombras: false }); } catch {} }
  return G.settings;
}
export function saveSettings() { try { localStorage.setItem(chaveSettings(), JSON.stringify(G.settings)); } catch {} }
export const preset = () => {
  const q = G.settings?.qualidade;
  if (G.celular) { presetsCel ||= Object.fromEntries(Object.keys(PRESETS).map(k => [k, { ...PRESETS[k], ...PRESETS_CELULAR[k] }])); return presetsCel[q] || presetsCel.baixo; }
  return PRESETS[q] || PRESETS.medio;
};

// ---------- menu ----------
const FIELDS = [
  ['Gráficos', [
    ['qualidade', 'Qualidade', 'select', { baixo: 'Baixa (PC fraco)', medio: 'Média', alto: 'Alta', ultra: 'Ultra (placa forte)' }],
    ['brilho', 'Brilho', 'range', [0.4, 2, 0.05]],
    ['contraste', 'Contraste', 'range', [0.7, 1.5, 0.05]],
    ['saturacao', 'Cores (saturação)', 'range', [0, 1.8, 0.05]],
    ['sombras', 'Sombras', 'check'],
    ['resolucaoAuto', 'Resolução automática (evita travar)', 'check'],
    ['prediosReais', 'Prédios realistas (desligue se travar • recarrega)', 'check'],
    ['distancia', 'Distância de visão (névoa)', 'range', [0.4, 2.5, 0.1]],
    ['fov', 'Campo de visão', 'range', [50, 95, 1]],
    ['tremerTela', 'Tremer a tela em explosões', 'check'],
    ['sangue', 'Sangue', 'select', { realista: 'Realista', leve: 'Leve (bom para a live)', desligado: 'Desligado' }], // [melhorias]
    ['efeitosTela', 'Efeitos de cinema e de dano na tela', 'check'], // [melhorias]
    ['mostrarFps', 'Mostrar FPS', 'check'],
    ['fpsMax', 'Limite de FPS (economiza bateria)', 'select', { 0: 'Sem limite', 30: '30 FPS (celular)', 60: '60 FPS' }], // [celular]
  ]],
  ['Áudio', [
    ['volumeGeral', 'Volume geral', 'range', [0, 1, 0.01]],
    ['volumeEfeitos', 'Tiros e explosões', 'range', [0, 1.5, 0.01]],
    ['volumeAmbiente', 'Ambiente da cidade', 'range', [0, 1.5, 0.01]],
    ['volumeMotor', 'Motor dos carros', 'range', [0, 1.5, 0.01]],
    ['radioAoVivo', 'Rádios reais da internet no carro (música com direitos autorais: pode derrubar a live)', 'check'], // [hud] desligado = só músicas livres e batidas geradas
  ]],
  ['Controles', [
    ['sensibilidade', 'Sensibilidade do mouse', 'range', [0.2, 3, 0.05]],
    ['inverterY', 'Inverter mouse (cima/baixo)', 'check'],
  ]],
  ['Mundo', [
    ['personagem', 'Personagem (recarrega o jogo)', 'select', { heroi: 'Homem de preto', robo: 'Robô', soldado: 'Soldado' }],
    ['monstrosHorario', 'Quando os monstros aparecem', 'select', { noite: 'Só à noite', dia: 'Só de dia', tarde: 'Só no fim da tarde', sempre: 'Sempre', nunca: 'Nunca' }],
    ['volRadio', 'Volume do rádio do carro', 'range', [0, 1, 0.05]],
    ['noite', 'Brilho da noite', 'select', { clara: 'Clara (recomendado)', media: 'Média', original: 'Escura (original)' }],
    ['hora', 'Hora do dia', 'select', { ciclo: 'Ciclo normal', manha: 'Manhã', meiodia: 'Meio-dia', tarde: 'Pôr do sol', noite: 'Noite' }],
    ['velocidadeDia', 'Velocidade do dia', 'range', [0.2, 5, 0.1]],
    ['clima', 'Clima', 'select', { auto: 'Automático (o chat decide)', sol: 'Sempre sol', chuva: 'Sempre chuva' }],
    ['densidadePessoas', 'Quantidade de pedestres', 'range', [0.2, 2, 0.1]],
    ['densidadeTransito', 'Quantidade de trânsito', 'range', [0.2, 2, 0.1]],
    ['mostrarPresentes', 'Mostrar tabela de presentes', 'check'],
    ['mostrarMinimapa', 'Mostrar minimapa', 'check'],
  ]],
];
export function buildSettingsMenu(onChange) {
  const box = document.getElementById('settings');
  const tabs = FIELDS.map(([t], i) => `<button class="tab ${i ? '' : 'on'}" data-tab="${i}">${t}</button>`).join('');
  const pages = FIELDS.map(([, list], i) => `<div class="page ${i ? '' : 'on'}" data-page="${i}">${list.map(([k, label, type, opt]) => {
    const v = type === 'select' ? String(G.settings[k]) : G.settings[k]; // (fpsMax pode ter sido salvo como número)
    if (k === 'qualidade' && G.celular) opt = { baixo: 'Baixa (recomendada no celular)', medio: 'Média', alto: 'Alta (esquenta)', ultra: 'Ultra (pode fechar o jogo)' }; // [celular]
    if (type === 'select') return `<label class="row"><span>${label}</span><select data-k="${k}">${Object.entries(opt).map(([o, l]) => `<option value="${o}" ${v === o ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (type === 'check') return `<label class="row"><span>${label}</span><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}></label>`;
    return `<label class="row"><span>${label}</span><input type="range" data-k="${k}" min="${opt[0]}" max="${opt[1]}" step="${opt[2]}" value="${v}"><b data-v="${k}">${fmt(k, v)}</b></label>`;
  }).join('')}</div>`).join('');
  box.innerHTML = `<div class="panel"><div class="ttl">⚙️ CONFIGURAÇÕES</div><div class="tabs">${tabs}</div>${pages}
    <div class="btns"><button id="setReset">Restaurar padrão</button><button id="setClose" class="primary">${G.started ? 'Voltar ao jogo' : 'Fechar'}</button></div></div>`;
  box.querySelectorAll('.tab').forEach(b => b.onclick = () => { box.querySelectorAll('.tab,.page').forEach(e => e.classList.remove('on')); b.classList.add('on'); box.querySelector(`[data-page="${b.dataset.tab}"]`).classList.add('on'); });
  box.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
    const k = el.dataset.k; const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
    G.settings[k] = v; const out = box.querySelector(`[data-v="${k}"]`); if (out) out.textContent = fmt(k, v);
    saveSettings(); onChange?.(k);
  }));
  document.getElementById('setReset').onclick = () => { G.settings = padroes(); saveSettings(); buildSettingsMenu(onChange); onChange?.('*'); };
  document.getElementById('setClose').onclick = () => G.closeSettings?.();
}
function fmt(k, v) { if (k === 'fov') return v + '°'; if (k.startsWith('volume')) return Math.round(v * 100) + '%'; if (typeof v === 'number') return (Math.round(v * 100) / 100).toString(); return v; }
