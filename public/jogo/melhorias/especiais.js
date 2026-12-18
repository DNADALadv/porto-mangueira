// Battle Boys — CARROS ESPECIAIS vindos do projeto da Unity (Sketchfab, CC BY 4.0 — créditos em assets/unity/LICENCAS.txt).
// Os modelos originais tinham 100-700 mil triângulos e até 48 MB: foram simplificados (40-85 mil), texturas 512 px webp
// e compressão meshopt (otimizar.mjs). Cada autor monta o carro de um jeito, então a ficha abaixo (copiada do jogo da Unity)
// diz o comprimento real, qual peça marca a FRENTE e qual material é a lataria (para a pintura da oficina).
import { G, THREE, ASSETS, loadGLTF } from '../engine.js';
import { CAR_TYPES, spawnCar } from '../vehicles.js';
import { freePointNear } from '../world.js';
import { onFrame } from './fx.js';

const FICHA = {
  uno:        { nome: 'Uno Mille', len: 3.69, front: /RODA DIANTEIRA/i, paint: /^LATARIA$/i },
  golf:       { nome: 'Golf GTI', len: 4.29, front: /_FL_/i, paint: /^Rojo_Kings/i },
  jetta:      { nome: 'Jetta GLI', len: 4.76, front: /_FL_/i, paint: /^Gris_Franela/i },
  tiguan:     { nome: 'Tiguan', len: 4.69, front: /_FL_/i, paint: /^Gris_Ascot/i },
  mercedes:   { nome: 'Mercedes Classe E', len: 4.87, front: /WheelFL/i, paint: /^mat_body$/i },
  slk:        { nome: 'SLK 55 AMG', len: 4.13, front: /tyre_.F/i, paint: /carpaint/i },
  lambo:      { nome: 'Centenario', len: 4.92, front: /Wheel\.003/i, paint: /^Material\.020$/i, tirar: /Wheel\.001/i },
  raptor:     { nome: 'F-150 Raptor', len: 5.9, front: /bumper_f/i, paint: /^PANT_HUH$/i },
  caveirao:   { nome: 'Caveirão', len: 7.3, frontLow: true, pca: true, opaco: true },
  viatura:    { nome: 'Viatura Força Tática', len: 4.34, frontLow: true },
  vtr_raptor: { nome: 'Viatura F-150 Raptor', len: 5.9, front: /bumper_f/i },
};
// física/tamanho de cada um (largura, altura, velocidade, aceleração, resistência)
Object.assign(CAR_TYPES, {
  esp_uno:        { w: 1.62, l: 3.69, h: 1.45, max: 32, accel: 13, hp: 300, colors: [0], esp: 'uno', name: 'Uno Mille' },
  esp_golf:       { w: 1.80, l: 4.29, h: 1.45, max: 50, accel: 26, hp: 340, colors: [0], esp: 'golf', name: 'Golf GTI' },
  esp_jetta:      { w: 1.80, l: 4.76, h: 1.45, max: 48, accel: 24, hp: 340, colors: [0], esp: 'jetta', name: 'Jetta GLI' },
  esp_tiguan:     { w: 1.86, l: 4.69, h: 1.67, max: 42, accel: 20, hp: 420, colors: [0], esp: 'tiguan', name: 'Tiguan' },
  esp_mercedes:   { w: 1.85, l: 4.87, h: 1.47, max: 52, accel: 24, hp: 380, colors: [0], esp: 'mercedes', name: 'Mercedes Classe E' },
  esp_slk:        { w: 1.82, l: 4.13, h: 1.30, max: 58, accel: 30, hp: 320, colors: [0], esp: 'slk', name: 'SLK 55 AMG' },
  esp_lambo:      { w: 2.06, l: 4.92, h: 1.14, max: 70, accel: 40, hp: 300, colors: [0], esp: 'lambo', name: 'Lamborghini Centenario' },
  esp_raptor:     { w: 2.20, l: 5.90, h: 2.00, max: 44, accel: 22, hp: 650, colors: [0], esp: 'raptor', name: 'F-150 Raptor' },
  esp_caveirao:   { w: 2.60, l: 7.30, h: 3.00, max: 26, accel: 10, hp: 5000, colors: [0], esp: 'caveirao', name: 'Caveirão' },
  esp_viatura:    { w: 1.75, l: 4.34, h: 1.60, max: 48, accel: 22, hp: 500, colors: [0], esp: 'viatura', police: true, name: 'Viatura' },
  esp_vtr_raptor: { w: 2.20, l: 5.90, h: 2.00, max: 46, accel: 22, hp: 700, colors: [0], esp: 'vtr_raptor', police: true, name: 'Viatura Raptor' },
});
// a polícia do jogo passa a usar as viaturas brasileiras (quando já carregaram; antes disso, a viatura antiga)
CAR_TYPES.policia.esp = ['viatura', 'viatura', 'vtr_raptor'];

const pronto = {};
const RODA = /wheel|roda|pneu|tire|tyre|rim/i, VOLANTE = /steer|volante/i;
const _b = new THREE.Box3(), _v = new THREE.Vector3();

// orientação e escala calculadas uma vez por modelo (no original), depois só copiadas
const prep = {};
// modelos "rigged" (Uno, SLK...): a lataria é presa a ossos. Copiar o carro não leva os ossos e a lataria sumia.
// Aqui a pose é "assada" uma vez: cada peça com ossos vira malha comum (como o jogo da Unity fazia).
function assar(sc) {
  sc.updateMatrixWorld(true); const lista = []; sc.traverse(o => { if (o.isSkinnedMesh) lista.push(o); });
  const v = new THREE.Vector3();
  for (const sk of lista) {
    sk.skeleton?.update?.(); const g = sk.geometry.clone(), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); sk.applyBoneTransform(i, v); pos.setXYZ(i, v.x, v.y, v.z); }
    g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, sk.material); m.name = sk.name; m.position.copy(sk.position); m.quaternion.copy(sk.quaternion); m.scale.copy(sk.scale);
    m.castShadow = true; m.receiveShadow = true; sk.parent.add(m); sk.parent.remove(sk);
  }
  sc.updateMatrixWorld(true);
}
function preparar(key) {
  if (prep[key]) return prep[key];
  const sc = ASSETS.gltf['esp_' + key].scene; assar(sc);
  const F0 = FICHA[key];
  if (F0.tirar) { const fora = []; sc.traverse(o => { if (o !== sc && F0.tirar.test(o.name)) fora.push(o); }); for (const o of fora) o.parent?.remove(o); sc.updateMatrixWorld(true); } // peça solta que deixava o carro flutuando
  if (F0.opaco) sc.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.transparent && !/glass|vidro/i.test(m.name || '')) { m.transparent = false; m.opacity = 1; m.depthWrite = true; m.needsUpdate = true; } }); // materiais vieram "transparentes" sem motivo
  if (F0.pca) { // modelo girado na diagonal: alinha pelo eixo principal dos vértices (como no jogo da Unity)
    let n = 0, mx = 0, mz = 0, xx = 0, zz = 0, xz = 0;
    sc.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position, passo = Math.max(1, Math.floor(pos.count / 2000));
      for (let i = 0; i < pos.count; i += passo) { _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); n++; mx += _v.x; mz += _v.z; xx += _v.x * _v.x; zz += _v.z * _v.z; xz += _v.x * _v.z; } });
    mx /= n; mz /= n; const cxx = xx / n - mx * mx, czz = zz / n - mz * mz, cxz = xz / n - mx * mz;
    const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz); sc.rotation.y += ang; sc.updateMatrixWorld(true);
  }
  // tira "placa de chão" que alguns modelos trazem (sombra pintada)
  const box = new THREE.Box3().setFromObject(sc), size = box.getSize(new THREE.Vector3());
  const placas = []; sc.traverse(o => { if (!o.isMesh) return; _b.setFromObject(o); const s = _b.getSize(_v); if (s.y < 0.03 * Math.max(size.x, size.z) && s.x > 0.8 * size.x && s.z > 0.8 * size.z) placas.push(o.name); });
  const F = FICHA[key], ax = size.x > size.z ? 'x' : 'z', centro = box.getCenter(new THREE.Vector3());
  let sinal = 1;
  if (F.front) {
    const pts = []; sc.traverse(o => { if (F.front.test(o.name)) { _b.setFromObject(o); if (!_b.isEmpty()) pts.push(_b.getCenter(new THREE.Vector3())); } });
    if (pts.length) { const m = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length); const d = m[ax] - centro[ax]; if (Math.abs(d) > 0.001) sinal = Math.sign(d); }
  } else if (F.frontLow) { // caminhão/viatura: a ponta mais baixa (capô) é a frente
    const alto = [0, 0], fim = size[ax] * 0.18;
    sc.traverse(o => { if (!o.isMesh) return; _b.setFromObject(o); const c = _b.getCenter(_v); if (c[ax] > box.max[ax] - fim) alto[1] = Math.max(alto[1], _b.max.y); else if (c[ax] < box.min[ax] + fim) alto[0] = Math.max(alto[0], _b.max.y); });
    sinal = alto[1] < alto[0] ? 1 : -1;
  }
  const yaw = ax === 'x' ? (sinal > 0 ? Math.PI / 2 : -Math.PI / 2) : (sinal > 0 ? 0 : Math.PI); // frente vira +Z
  const escala = F.len / Math.max(size.x, size.z);
  return (prep[key] = { yaw, escala, centro, minY: box.min.y, placas: new Set(placas) });
}

function construir(key, T) {
  if (!pronto[key]) return null;
  const P = preparar(key), F = FICHA[key];
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const inner = ASSETS.gltf['esp_' + key].scene.clone(true);
  inner.traverse(o => { if (o.isMesh && P.placas.has(o.name)) o.visible = false; });
  inner.position.set(-P.centro.x, -P.minY, -P.centro.z);
  const holder = new THREE.Group(); holder.rotation.y = P.yaw; holder.scale.setScalar(P.escala); holder.add(inner); body.add(holder);
  g.updateMatrixWorld(true);
  // lataria (para a oficina pintar) e sombra
  let paint = null;
  inner.traverse(o => {
    if (!o.isMesh) return; o.receiveShadow = true; _b.setFromObject(o); o.castShadow = _b.getSize(_v).length() > 1.4; // [desempenho] só peças grandes fazem sombra
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (let i = 0; i < ms.length; i++) if (F.paint && F.paint.test(ms[i].name || '')) { if (!paint) paint = ms[i].clone(); if (Array.isArray(o.material)) o.material[i] = paint; else o.material = paint; }
  });
  // rodas: peças com nome de roda, uma por canto (as que giram)
  const cand = []; inner.traverse(o => { if (o !== inner && RODA.test(o.name) && !VOLANTE.test(o.name) && !RODA.test(o.parent?.name || '')) { _b.setFromObject(o); if (_b.isEmpty()) return; const s = _b.getSize(_v); if (Math.max(s.x, s.y, s.z) < 1.6 && s.y > 0.25) cand.push(o); } });
  const wheels = [];
  for (const w of cand) {
    const ctr = new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3()); body.worldToLocal(ctr);
    if (wheels.some(p => p.position.distanceTo(ctr) < 0.3)) continue; // mesma roda (peças repetidas)
    const piv = new THREE.Group(); piv.rotation.order = 'YXZ'; piv.position.copy(ctr); body.add(piv); piv.updateMatrixWorld(true); piv.attach(w); piv.userData.front = ctr.z > 0; wheels.push(piv);
  }
  wheels.sort((a, b) => b.position.z - a.position.z);
  if (wheels.length >= 3) { // apoia o carro pelo pé das rodas (alguns modelos têm peças abaixo das rodas e o carro flutuava)
    g.updateMatrixWorld(true); let base = Infinity;
    for (const w of wheels) { _b.setFromObject(w); _v.set(0, _b.min.y, 0); base = Math.min(base, body.worldToLocal(_v.set(_b.getCenter(_v).x, _b.min.y, _b.getCenter(new THREE.Vector3()).z)).y); }
    if (isFinite(base) && Math.abs(base) > 0.03 && Math.abs(base) < 1) { holder.position.y -= base; for (const w of wheels) w.position.y -= base; }
  }
  if (T.police) { // giroflex piscando (os modelos já têm a barra; isto é só a luz que pisca)
    const red = new THREE.MeshBasicMaterial({ color: 0xff0000 }), blue = new THREE.MeshBasicMaterial({ color: 0x0044ff });
    const top = new THREE.Box3().setFromObject(g).max.y;
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.16), red); a.position.set(-0.22, top + 0.01, 0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.16), blue); b.position.set(0.22, top + 0.01, 0);
    a.userData.own = b.userData.own = true; body.add(a, b); g.userData.siren = [red, blue];
  }
  // de longe: some o interior (bancos de couro, airbags, carpete, motor) — é a maior parte dos triângulos desses modelos
  // (procura na hora: o distancia.js junta as peças por material depois de criar o carro)
  const INTERIOR = /^int|_int_|interior|interna|leather|couro|airbag|stitch|banco|seat|carpet|tapete|motor|engine|painel|dashboard|amortec/i;
  g.userData.lod = { hi: { set visible(v) { g.traverse(o => { if (o.isMesh && ([].concat(o.material).some(m => INTERIOR.test(m.name || '')) || INTERIOR.test(o.name))) o.visible = v; }); } }, lo: { visible: false }, far: false };
  g.userData.wheels = wheels; g.userData.paint = paint || new THREE.MeshStandardMaterial(); g.userData.body = body; g.userData.especial = key;
  return g;
}
G.buildEspecial = (key, T) => { const k = Array.isArray(key) ? key[Math.floor(Math.random() * key.length)] : key; return construir(k, T); };

// carrega em segundo plano, um por vez (não trava a entrada no jogo)
const FILA = ['viatura', 'uno', 'vtr_raptor', 'golf', 'jetta', 'tiguan', 'mercedes', 'slk', 'lambo', 'raptor', 'caveirao'];
let carregando = false;
function proximo() {
  if (G.leve) return; // [celular] 11 carros especiais (~21 MB) não carregam no celular (memória)
  const key = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!key) return;
  pronto['_' + key] = true; carregando = true;
  loadGLTF('esp_' + key, '/jogo/assets/unity/carros/' + key + '.glb').then(g => { if (g) pronto[key] = true; carregando = false; setTimeout(proximo, 400); });
}
let estacionou = false, tIni = 4, base = null;
// vaga livre mais perto do ponto (sem carro, sem outro especial perto), até maxD metros
function vagaLivre(p, maxD) {
  let best = null, bd = maxD;
  for (const s of G.world?.parking || []) {
    if (s.car && G.cars.includes(s.car)) continue;
    const d = Math.hypot(s.x - p.x, s.z - p.z); if (d >= bd) continue;
    if (G.cars.some(c => Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 5)) continue;
    best = s; bd = d;
  }
  return best;
}
onFrame(dt => {
  if (!G.started) return;
  base ||= G.player.pos.clone(); // onde o jogo começa
  if (!carregando && (tIni -= dt) <= 0 && !pronto._iniciado) { pronto._iniciado = true; proximo(); }
  // um de cada carro especial estacionado perto do começo (como no jogo da Unity)
  if (!estacionou && FILA.every(k => pronto[k])) {
    estacionou = true;
    const lista = ['uno', 'golf', 'jetta', 'tiguan', 'mercedes', 'slk', 'lambo', 'raptor', 'caveirao'];
    for (const k of lista) {
      // [desempenho] espalhados pela cidade (juntos no começo eram 1.750 desenhos por quadro)
      try {
        const ang = (lista.indexOf(k) / lista.length) * Math.PI * 2, r = k === 'uno' ? 16 : 70 + Math.random() * 140; /* o Uno fica pertinho do começo */
        const alvo = { x: base.x + Math.cos(ang) * r, z: base.z + Math.sin(ang) * r };
        // [battle] numa vaga de estacionamento livre (antes caía no meio da rua e o trânsito ficava parado atrás dele)
        const vaga = vagaLivre(alvo, k === 'uno' ? 45 : 80);
        const q = vaga || freePointNear(alvo, 0, 30);
        const c = spawnCar('esp_' + k, q.x, q.z, vaga ? vaga.yaw : Math.random() * 6); c.especial = true;
        if (vaga) { vaga.car = c; c._vagaEsp = vaga; }
      } catch (e) { console.warn('[especiais]', k, e); }
    }
  }
});
