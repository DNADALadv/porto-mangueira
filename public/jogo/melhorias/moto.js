// Battle Boys — MOTO de verdade: o modelo da Honda CB750 vinha numa peça só (rodas paradas, guidão fixo).
// Aqui ele é cortado em 4 partes pela posição de cada triângulo: corpo, conjunto do guidão (garfo, farol, painel,
// guidão e paralama — gira em volta do eixo de direção inclinado 27°), roda da frente (gira dentro do garfo) e roda de trás.
// O piloto das motos do trânsito vira um humano de verdade com capacete e animação de pilotar (antes eram caixas).
import { G, THREE } from '../engine.js';
import { Car } from '../vehicles.js';
import { buildGltfHuman } from '../models.js';

const RAKE = 0.47, A = new THREE.Vector3(0, 0.33, 0.70), B = new THREE.Vector3(0, 0.33, -0.68), RW = 0.345;
const CACHE = new Map(); // geometria cortada por (índice da malha) — todas as motos compartilham
function classify(x, y, z) {
  if (Math.abs(x) < 0.075 && Math.hypot(y - A.y, z - A.z) < RW) return 'fw';
  if (Math.abs(x) < 0.09 && Math.hypot(y - B.y, z - B.z) < RW) return 'rw';
  const d = (y - A.y) * Math.sin(RAKE) + (z - A.z) * Math.cos(RAKE); // distância à frente do eixo de direção
  if (y > 0.05 && (y < 1.05 ? d > -0.03 : d > -0.16)) return 'steer';
  return 'body';
}
function split(geo, rel) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(rel);
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const P = g.attributes.position, parts = { body: [], steer: [], fw: [], rw: [] };
  for (let t = 0; t < P.count; t += 3) {
    const cx = (P.getX(t) + P.getX(t + 1) + P.getX(t + 2)) / 3, cy = (P.getY(t) + P.getY(t + 1) + P.getY(t + 2)) / 3, cz = (P.getZ(t) + P.getZ(t + 1) + P.getZ(t + 2)) / 3;
    parts[classify(cx, cy, cz)].push(t);
  }
  const out = {};
  for (const [k, tris] of Object.entries(parts)) {
    if (!tris.length) continue;
    const ng = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const n = attr.itemSize, arr = new Float32Array(tris.length * 3 * n);
      tris.forEach((t, j) => { for (let v = 0; v < 3; v++) for (let c = 0; c < n; c++) arr[(j * 3 + v) * n + c] = attr.array[(t + v) * n + c]; });
      ng.setAttribute(name, new THREE.BufferAttribute(arr, n));
    }
    if (k === 'fw') ng.translate(-A.x, -A.y, -A.z); if (k === 'rw') ng.translate(-B.x, -B.y, -B.z);
    ng.computeBoundingSphere(); out[k] = ng;
  }
  return out;
}
function rig(c) {
  c._motoOk = true;
  const m = c.model, u = m.userData, body = u.body; if (!body) return;
  const meshes = []; body.traverse(o => { if (o.isMesh && o.visible && !isIn(o, u.rider)) meshes.push(o); });
  if (meshes.length < 5) return; // moto feita à mão (sem o modelo real): já tem rodas separadas
  m.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), rel = new THREE.Matrix4();
  // cadeia do eixo de direção: P (no eixo, inclinado) -> Yaw (vira) -> U (desfaz a inclinação e a posição)
  const P = new THREE.Group(); P.position.copy(A); P.rotation.x = -RAKE;
  const Y = new THREE.Group(); P.add(Y);
  const U = new THREE.Group(); U.rotation.x = RAKE; U.position.copy(A.clone().negate().applyAxisAngle(new THREE.Vector3(1, 0, 0), RAKE)); Y.add(U);
  const FW = new THREE.Group(); FW.position.copy(A); U.add(FW);
  const RWp = new THREE.Group(); RWp.position.copy(B);
  const BODY = new THREE.Group();
  body.add(P, RWp, BODY);
  meshes.forEach((o, i) => {
    rel.multiplyMatrices(inv, o.matrixWorld);
    let parts = CACHE.get(o.geometry.uuid); if (!parts) { parts = split(o.geometry, rel); CACHE.set(o.geometry.uuid, parts); }
    const add = (geo, parent) => { if (!geo) return; const mm = new THREE.Mesh(geo, o.material); mm.userData.naoJuntar = true; mm.castShadow = true; mm.receiveShadow = true; parent.add(mm); };
    add(parts.body, BODY); add(parts.steer, U); add(parts.fw, FW); add(parts.rw, RWp);
    o.visible = false; o.userData.motoOld = true;
  });
  u.wheels = [FW, RWp]; u.steerPivot = Y;
  // piloto de verdade (só aparece nas motos do trânsito)
  if (u.rider) {
    try {
      const h = buildGltfHuman(0xffffff, 'heroi');
      if (h?.actions?.Drive) {
        u.rider.traverse(o => { if (o.isMesh) o.visible = false; });
        h.root.position.set(0, -0.12, -0.25); u.rider.add(h.root);
        const head = h.root.getObjectByName('Head');
        if (head) { // capacete fechado com viseira escura
          h.root.updateMatrixWorld(true);
          const helm = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), new THREE.MeshPhysicalMaterial({ color: [0xf2f2f2, 0x111111, 0xd81f2a, 0x1f5fd8][Math.floor(Math.random() * 4)], roughness: 0.2, clearcoat: 1 }));
          const vis = new THREE.Mesh(new THREE.SphereGeometry(0.157, 16, 8, -0.9, 1.8, 1.1, 0.7), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, roughness: 0.05, metalness: 0.6 }));
          const hw = head.getWorldPosition(new THREE.Vector3()); helm.position.copy(hw).y += 0.07; vis.position.copy(helm.position); vis.quaternion.copy(h.root.getWorldQuaternion(new THREE.Quaternion()));
          G.scene.add(helm, vis); head.attach(helm); head.attach(vis);
        }
        h.actions.Drive.reset().play(); h.mixer.update(0.01);
        u.riderModel = h;
      }
    } catch (e) { console.warn('[moto] piloto', e); }
  }
}
function isIn(o, root) { if (!root) return false; for (let p = o; p; p = p.parent) if (p === root) return true; return false; }

const _upd = Car.prototype.update;
Car.prototype.update = function (dt) {
  if (this.T.bike && !this._motoOk && this.model) { try { rig(this); } catch (e) { console.warn('[moto]', e); this._motoOk = true; } }
  _upd.call(this, dt);
  if (!this.T.bike) return;
  const u = this.model.userData;
  if (u.steerPivot) { u.steerPivot.rotation.y = this.steer * 0.42; if (u.wheels[0]) u.wheels[0].rotation.y = 0; } // o guidão vira; a roda vira junto com o garfo
  const r = u.riderModel;
  if (r && u.rider.visible && G.camera && this.pos.distanceTo(G.camera.position) < 90) r.mixer.update(dt);
};
