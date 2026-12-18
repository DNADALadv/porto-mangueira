// Trabalhador da malha de navegação (Recast) — gera UM bloco (tile) por pedido, fora da linha principal.
// Recebe a geometria já recortada do bloco (chão + caixas) e devolve os bytes do tile do Detour.
import { init, VerticesArray, TrianglesArray, RecastChunkyTriMesh } from '../lib/recast/core.mjs';
import { buildTiledNavMeshRcConfig, generateTileNavMeshData } from '../lib/recast/generators.mjs';

let cfg = null, rc = null, pronto = null;
async function preparar(c) {
  await init();
  cfg = c;
  rc = buildTiledNavMeshRcConfig({ recastConfig: c.recast, navMeshBounds: [c.bmin, c.bmax] });
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.tipo === 'init') { pronto = preparar(m.cfg); await pronto; self.postMessage({ tipo: 'pronto', tileWidth: rc.tileWidth, tileHeight: rc.tileHeight, maxTiles: rc.maxTiles, maxPolys: rc.maxPolysPerTile, tcs: rc.tcs }); return; }
    if (m.tipo !== 'tile') return;
    await pronto;
    const t0 = performance.now();
    const va = new VerticesArray(), ta = new TrianglesArray(); va.copy(m.pos); ta.copy(m.idx);
    const ntri = m.idx.length / 3; let dados = null;
    if (ntri > 0) {
      const chunky = new RecastChunkyTriMesh();
      if (chunky.init(va, ta, ntri, 256)) {
        const { tx, ty } = m, tcs = rc.tcs;
        const tile = { x: tx, y: ty, bmin: [cfg.bmin[0] + tx * tcs, cfg.bmin[1], cfg.bmin[2] + ty * tcs], bmax: [cfg.bmin[0] + (tx + 1) * tcs, cfg.bmax[1], cfg.bmin[2] + (ty + 1) * tcs] };
        const r = generateTileNavMeshData(va, ta, rc.config, chunky, tile, { buildBvTree: true });
        if (r.success && r.data) { dados = r.data.toTypedArray(); r.data.destroy(); }
      }
      chunky.destroy();
    }
    va.destroy(); ta.destroy();
    self.postMessage({ tipo: 'tile', tx: m.tx, ty: m.ty, dados, ms: performance.now() - t0 }, dados ? [dados.buffer] : []);
  } catch (e) { self.postMessage({ tipo: 'erro', tx: m.tx, ty: m.ty, erro: String(e?.message || e) }); }
};
