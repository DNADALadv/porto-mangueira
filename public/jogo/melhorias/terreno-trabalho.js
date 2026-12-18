// Worker do terreno infinito: calcula pedaços da malha, vegetação e estradas fora da linha principal (sem travadas).
import { criarCampo } from './terreno-campo.js';
let C = null;
onmessage = e => {
  const m = e.data;
  try {
    if (m.tipo === 'init') { C = criarCampo(m.seed, m.HALF); const est = C.gerarEstradas(); C.definirEstradas(est); postMessage({ tipo: 'estradas', est }); return; }
    if (!C) return;
    if (m.tipo === 'no') {
      const r = C.gerarNo(m.L, m.i, m.j), tr = [r.pos.buffer, r.nor.buffer, r.cor.buffer, r.pes.buffer, r.aux.buffer, r.idx.buffer];
      if (r.hs) tr.push(r.hs.buffer);
      postMessage({ tipo: 'no', chave: m.chave, ...r }, tr);
    } else if (m.tipo === 'veg') {
      const v = C.gerarVeg(m.i, m.j);
      postMessage({ tipo: 'veg', chave: m.chave, v }, Object.values(v).map(a => a.buffer));
    }
  } catch (err) { postMessage({ tipo: 'erro', veg: m.tipo === 'veg', chave: m.chave, msg: String(err && err.stack || err) }); }
};
