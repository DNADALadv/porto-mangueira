// FASTBACK: SUV-cupê esportivo preto (inspirado no estilo dos SUV-cupês esportivos de 2023), modelado em código.
// Sem marca nem logotipo de fabricante. Perfil lateral extrudado com bordas arredondadas + teto que cai até a
// tampa curta do porta-malas, para-lamas com moldura preta, faróis de LED finos, lanterna inteiriça,
// rodas escuras grandes e detalhes vermelhos.
import { THREE, ASSETS } from './engine.js';

// modelo 3D do fastback fornecido pelo jogador (assets/carros-extra/fastback.glb); sem ele, usa o modelo feito em código
export const FASTBACK_GLB = '/jogo/assets/carros-extra/fastback.glb';

const V2 = (x, y) => new THREE.Vector2(x, y);
let MAT = null;
function mats() {
  if (MAT) return MAT;
  MAT = {
    glass: new THREE.MeshStandardMaterial({ color: 0x05070a, metalness: 0.1, roughness: 0.12, envMapIntensity: 0.35 }), // vidro escuro (antes refletia o céu e ficava azul)
    plastico: new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.85 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.92 }),
    roda: new THREE.MeshStandardMaterial({ color: 0x4a4e55, metalness: 0.9, roughness: 0.28 }), // grafite
    led: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f6ff, emissiveIntensity: 1.6, roughness: 0.2 }),
    lanterna: new THREE.MeshStandardMaterial({ color: 0x5a0606, emissive: 0xff1010, emissiveIntensity: 0.9, roughness: 0.25 }),
    vermelho: new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.4, metalness: 0.2 }),
    cromado: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.2 }),
  };
  return MAT;
}
function arco(pts, cz, r, y0) { for (let i = 0; i <= 12; i++) { const a = Math.PI * (i / 12); pts.push(V2(cz + Math.cos(a) * r, y0 + Math.sin(a) * r)); } }
function extrudar(pts, largura, bevel, mat) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: largura - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: Math.min(bevel, 0.025), bevelSegments: 4, curveSegments: 8 }); // contorno quase sem inchar (antes cobria lanternas e apertava as caixas de roda)
  g.translate(0, 0, -(largura - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}

export function buildFastback(T, color) {
  const M = mats(), L = T.l / 2, W = T.w;
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.1, envMapIntensity: 0.32 }); // preto de verdade, com brilho de verniz
  const fr = L - 0.92, re = -L + 0.88, rArco = 0.5, cl = 0.4, rRoda = 0.39;
  // ---- carroceria até a cintura (alta, de SUV) ----
  const p = [V2(L - 0.05, cl + 0.12), V2(fr + rArco + 0.06, cl + 0.05)];
  arco(p, fr, rArco, cl + 0.02);
  p.push(V2(re + rArco + 0.04, cl + 0.05));
  arco(p, re, rArco, cl + 0.02);
  p.push(V2(-L + 0.06, cl + 0.1), V2(-L, 0.78), V2(-L + 0.02, 1.02), V2(-L + 0.4, 1.06), V2(L - 1.3, 1.03), V2(L - 0.3, 0.98), V2(L, 0.9), V2(L + 0.02, 0.62));
  body.add(extrudar(p, W, 0.1, paint));
  // ---- cabine: para-brisa bem deitado, teto e caimento contínuo até a tampa curta ----
  const cab = [V2(L - 1.28, 1.02), V2(L - 1.75, 1.36), V2(L - 2.05, 1.5), V2(0.1, 1.54), V2(-0.5, 1.49), V2(-1.0, 1.39), V2(-1.5, 1.24), V2(-L + 0.42, 1.1), V2(-L + 0.3, 1.05)]; // teto em curva caindo até a traseira
  body.add(extrudar(cab, W * 0.84, 0.07, M.glass));
  // teto e colunas na cor do carro (o vidro fica só nas janelas)
  body.add(extrudar([V2(L - 1.95, 1.46), V2(L - 2.08, 1.535), V2(0.1, 1.565), V2(-0.5, 1.515), V2(-1.0, 1.415), V2(-1.5, 1.265), V2(-L + 0.62, 1.16), V2(-L + 0.78, 1.12), V2(-1.45, 1.22), V2(-0.95, 1.37), V2(-0.45, 1.47), V2(0.1, 1.52)], W * 0.8, 0.05, paint));
  for (const s of [-1, 1]) { const c = extrudar([V2(-0.35, 1.49), V2(-L + 0.48, 1.08), V2(-0.75, 1.08)], 0.06, 0.02, paint); c.position.x = s * W * 0.415; body.add(c); }
  // aerofólio na tampa traseira
  const aero = extrudar([V2(-L + 0.02, 1.1), V2(-L + 0.28, 1.14), V2(-L + 0.3, 1.11), V2(-L + 0.03, 1.07)], W * 0.86, 0.015, M.plastico); body.add(aero);
  const bx = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; body.add(b); return b; };
  // ---- molduras pretas dos para-lamas e saia lateral (cara de SUV) ----
  const molde = new THREE.TorusGeometry(rArco + 0.02, 0.06, 6, 20, Math.PI);
  for (const s of [-1, 1]) {
    for (const z of [fr, re]) { const t = new THREE.Mesh(molde, M.plastico); t.rotation.y = Math.PI / 2; t.position.set(s * (W / 2 + 0.01), cl + 0.02, z); body.add(t); }
    bx(0.07, 0.16, (fr - re) - rArco * 2 - 0.1, M.plastico, s * (W / 2 + 0.005), cl + 0.12, (fr + re) / 2);
    bx(0.075, 0.025, (fr - re) - rArco * 2 - 0.2, M.vermelho, s * (W / 2 + 0.01), cl + 0.22, (fr + re) / 2); // filete vermelho na saia
    bx(0.08, 0.09, 0.2, M.plastico, s * (W / 2 + 0.06), 1.09, L - 1.38);                                        // retrovisor
    bx(0.02, 0.07, 0.17, M.vermelho, s * (W / 2 + 0.105), 1.09, L - 1.38);                                       // capa vermelha
  }
  // ---- frente: LED fino no alto, grade grande embaixo com filete vermelho ----
  for (const s of [-1, 1]) {
    bx(0.5, 0.035, 0.04, M.led, s * W * 0.3, 0.9, L - 0.01);
    bx(0.26, 0.08, 0.04, M.led, s * W * 0.36, 0.83, L - 0.005);
  }
  bx(W * 0.72, 0.26, 0.05, M.plastico, 0, 0.64, L + 0.015);                 // grade
  bx(W * 0.74, 0.02, 0.06, M.vermelho, 0, 0.78, L + 0.02);                  // filete vermelho
  bx(W * 0.9, 0.08, 0.1, M.plastico, 0, 0.48, L - 0.01);                    // para-choque inferior
  // ---- traseira: lanterna inteiriça de LED + para-choque com difusor ----
  bx(W * 0.9, 0.06, 0.04, M.lanterna, 0, 0.96, -L - 0.005);
  for (const s of [-1, 1]) bx(0.34, 0.12, 0.04, M.lanterna, s * W * 0.33, 0.9, -L - 0.01);
  bx(W * 0.92, 0.16, 0.1, M.plastico, 0, 0.55, -L + 0.01);                  // difusor
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 12).rotateX(Math.PI / 2), M.cromado); e.position.set(s * 0.45, 0.5, -L - 0.02); body.add(e); } // ponteiras duplas
  // ---- rodas grandes escuras (pneu + roda de 5 raios + pinça vermelha) ----
  const pneuG = new THREE.CylinderGeometry(rRoda, rRoda, 0.27, 24).rotateZ(Math.PI / 2);
  const rodaG = new THREE.CylinderGeometry(0.27, 0.27, 0.28, 18).rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [sx, z] of [[-1, fr], [1, fr], [-1, re], [1, re]]) {
    const w = new THREE.Mesh(pneuG, M.rubber); w.castShadow = true;
    w.add(new THREE.Mesh(rodaG, M.roda));
    for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.05, 0.07), M.cromado); r.rotation.x = i * Math.PI * 2 / 5; r.position.x = sx * 0.142; w.add(r); }
    w.position.set(sx * (W / 2 - 0.12), rRoda, z); body.add(w); wheels.push(w);
    const pinca = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), M.vermelho); pinca.position.set(sx * (W / 2 - 0.2), rRoda + 0.12, z - 0.12); body.add(pinca); // pinça de freio
  }
  g.userData.wheels = wheels; g.userData.paint = paint; g.userData.body = body;
  return g;
}

// ---------- versão com o modelo 3D (.glb) ----------
export function temFastbackGlb() { return !!ASSETS.gltf.fastback_glb; }
export function buildFastbackGlb(T) {
  const src = ASSETS.gltf.fastback_glb.scene;
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const orient = new THREE.Group(); body.add(orient);
  const model = src.clone(true); orient.add(model);
  // o arquivo tem o comprimento no eixo X: gira para o comprimento ficar no Z (frente do carro = +Z)
  model.updateMatrixWorld(true);
  const posDe = n => { const o = model.getObjectByName(n); return o ? new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) : null; };
  const farol = posDe('headlight_1') || posDe('headlight_-1'), lant = posDe('taillight_1') || posDe('taillight_-1');
  const frenteX = farol && lant ? Math.sign(farol.x - lant.x) || 1 : 1;
  orient.rotation.y = frenteX > 0 ? -Math.PI / 2 : Math.PI / 2; // girar -90° leva o +X do arquivo para o +Z (frente)
  orient.updateMatrixWorld(true);
  // apoia no chão e centraliza
  const box = new THREE.Box3().setFromObject(orient), c = box.getCenter(new THREE.Vector3());
  orient.position.set(-c.x, -box.min.y, -c.z); orient.updateMatrixWorld(true);
  // materiais: pintura com verniz, vidro escuro, faróis e lanternas acesos
  model.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
    const n = o.name, m = o.material;
    if (/^body_/.test(n)) { o.material = new THREE.MeshPhysicalMaterial({ color: m.color, metalness: 0.35, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 0.4 }); }
    else if (/glass/.test(n)) { o.material = new THREE.MeshStandardMaterial({ color: 0x05080b, metalness: 0.2, roughness: 0.1, envMapIntensity: 0.4 }); }
    else if (/headlight/.test(n)) { o.material = m.clone(); o.material.emissive = new THREE.Color(0xeaf2ff); o.material.emissiveIntensity = 1.2; }
    else if (/taillight/.test(n)) { o.material = m.clone(); o.material.emissive = new THREE.Color(0xff1010); o.material.emissiveIntensity = 0.8; }
  });
  // rodas: junta pneu, aro, cubo e raios de cada roda num eixo próprio (para girar e esterçar)
  const rodas = new Map();
  model.traverse(o => { const r = /^(tire|rim|hub|spoke)_(-?[\d.]+)_(-?1)/.exec(o.name); if (o.isMesh && r) { const k = r[2] + '_' + r[3]; if (!rodas.has(k)) rodas.set(k, []); rodas.get(k).push(o); } });
  const wheels = [];
  body.updateMatrixWorld(true);
  for (const partes of rodas.values()) {
    const pneu = partes.find(p => p.name.startsWith('tire')) || partes[0];
    const centro = new THREE.Box3().setFromObject(pneu).getCenter(new THREE.Vector3());
    const eixo = new THREE.Group(); body.worldToLocal(centro); eixo.position.copy(centro); body.add(eixo); eixo.updateMatrixWorld(true);
    for (const p of partes) eixo.attach(p);
    wheels.push(eixo);
  }
  // as rodas da frente (maior z) vêm primeiro: o jogo esterça as duas primeiras
  wheels.sort((a, b) => b.position.z - a.position.z);
  g.userData.wheels = wheels; g.userData.body = body; g.userData.paint = model.getObjectByName('body_main')?.material;
  return g;
}
