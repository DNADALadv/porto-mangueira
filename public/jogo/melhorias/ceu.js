// Battle Boys — CÉU HDRI e RELÂMPAGOS (portado do projeto da Unity: Core/Lightning.cs + céu "Kloofendal 48d Partly Cloudy").
// • De dia e sem chuva, o céu vira a foto HDRI de verdade (Poly Haven, CC0 — Greg Zaal e Jarod Guest), girada para o sol
//   da foto ficar onde está o sol do jogo. Amanhecer, fim de tarde, noite (estrelas) e chuva continuam no céu físico antigo:
//   a troca é um esmaecimento suave. Com o HDRI 100% visível o céu físico (nuvens calculadas por pixel) nem é desenhado,
//   então de dia fica MAIS leve que antes (uma leitura de textura por pixel do céu).
// • Reflexos: o mesmo HDRI (512 x 256) vira mapa de ambiente (PMREM) uma única vez; de noite/chuva volta o do céu físico.
// • Chuva: relâmpagos aleatórios (clarão na cena e no céu, raio em zigue-zague ao longe) e trovão atrasado pela distância.
// Ligação: engine.js chama G.ceuHook no fim do updateSky (depois de calcular sol, névoa e exposição).
// Console: G.ceuHdri = false desliga o HDRI • G.ceuBrilho = 1.1 clareia • G.relampago() força um raio.
import { G, THREE, rand, trovaoSom } from '../engine.js';

const BASE = '/jogo/assets/unity/ceu/';
const SOL_AZ = (0.596 - 0.5) * Math.PI * 2; // onde está o sol na foto (u = 0,596 da imagem equiretangular)
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- domo do céu (carregado depois que a partida começa)
let domo = null, envRT = null, carregando = false, chuvaK = 0, wS = 0;
G.ceuHdri ??= true; G.ceuBrilho ??= 1;
function carregar() {
  if (carregando) return; carregando = true;
  const L = new THREE.TextureLoader();
  L.load(BASE + 'kloofendal_dome.jpg', tex => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; // sem mipmap: não aparece a "costura" e a foto é ampliada mesmo
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.ShaderMaterial({
      uniforms: { mapa: { value: tex }, alpha: { value: 0 }, giro: { value: 0 }, expo: { value: 0.4 }, brilho: { value: 1 }, tint: { value: new THREE.Color(1, 1, 1) }, fogCor: { value: new THREE.Color() }, neblina: { value: 0.85 } },
      vertexShader: `varying vec3 vDir;
        void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); p.z = p.w * 0.99999; gl_Position = p; }`,
      // a foto já está "pronta para a tela": desfaz o ACES (tone mapping do jogo) para ela aparecer igual à foto em qualquer exposição
      fragmentShader: `uniform sampler2D mapa; uniform float alpha, giro, expo, brilho, neblina; uniform vec3 tint, fogCor; varying vec3 vDir;
        vec3 desfazAces(vec3 y) { // inverso exato do ACESFilmicToneMapping do three (matrizes invertidas + curva resolvida)
          const mat3 OutInv = mat3(vec3(0.64304, 0.05927, 0.00596), vec3(0.31119, 0.93144, 0.06393), vec3(0.04578, 0.00929, 0.93012));
          const mat3 InInv = mat3(vec3(1.76474, -0.14703, -0.03634), vec3(-0.67578, 1.16025, -0.16244), vec3(-0.08896, -0.01322, 1.19877));
          y = clamp(OutInv * clamp(y, 0.0, 0.97), 0.0, 0.97);
          vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y);
          return max(InInv * ((-b + sqrt(b * b - 4.0 * a * c)) / (2.0 * a)), 0.0);
        }
        void main() {
          vec3 d = normalize(vDir);
          float u = fract((atan(d.z, d.x) - giro) * 0.15915494 + 0.5);
          float el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963;
          float tv = clamp((16.0 + el * 512.0) / 528.0, 0.002, 0.998); // a imagem tem só o céu: horizonte 16 linhas acima da base
          vec3 c = texture2D(mapa, vec2(u, tv)).rgb * tint;
          vec3 hdr = desfazAces(c) * 0.6 / max(expo, 0.05) * brilho;
          hdr = mix(hdr, fogCor, neblina * (1.0 - smoothstep(-0.02, 0.2, d.y))); // horizonte some na névoa como as montanhas
          gl_FragColor = vec4(hdr, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, transparent: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // fica na fila dos opacos (antes da chuva e das partículas)
    });
    domo = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
    domo.name = 'ceuHDRI'; domo.userData.semLonge = true; domo.frustumCulled = false; domo.renderOrder = 1e6 + 1; domo.visible = false; // logo depois do céu físico (que é 1e6)
    G.scene.add(domo); G.ceuDomo = domo;
  });
  L.load(BASE + 'kloofendal_env.jpg', tex => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping;
    try { envRT = G.pmrem.fromEquirectangular(tex); } catch (e) { console.warn('[ceu] env', e); }
    tex.dispose();
  });
}

// ---------------------------------------------------------------- relâmpagos
const N = 22, raioPos = new Float32Array((N + 1) * 2 * 3);
const raioGeo = new THREE.BufferGeometry(); raioGeo.setAttribute('position', new THREE.BufferAttribute(raioPos, 3));
{ const idx = []; for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } raioGeo.setIndex(idx); }
const raioMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.6, 4.6), transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: true });
const raio = new THREE.Mesh(raioGeo, raioMat); raio.frustumCulled = false; raio.visible = false; raio.name = 'raio';
let proxRaio = 6, tRaio = 99, flash = 0, comBolt = false, raioNaCena = false;
const pulsos = [[0, 1], [0.09, 0.75], [0.2, 0.5]]; // três piscadas, como raio de verdade
function desenharRaio(x, z, dist) {
  const cam = G.camera.position, top = 260 + Math.random() * 120, larg = Math.max(2.5, dist * 0.006);
  const sx = -(z - cam.z), sz = x - cam.x, sl = Math.hypot(sx, sz) || 1; // lado: perpendicular à linha de visão
  let px = x + rand(-60, 60), pz = z + rand(-60, 60);
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = top * (1 - t);
    px += (x - px) * (t > 0.85 ? 0.5 : 0.12) + rand(-14, 14) * (1 - t * 0.8); pz += (z - pz) * (t > 0.85 ? 0.5 : 0.12) + rand(-14, 14) * (1 - t * 0.8);
    const w = larg * (1.2 - t * 0.6), o = i * 6;
    raioPos[o] = px - sx / sl * w; raioPos[o + 1] = y; raioPos[o + 2] = pz - sz / sl * w;
    raioPos[o + 3] = px + sx / sl * w; raioPos[o + 4] = y; raioPos[o + 5] = pz + sz / sl * w;
  }
  raioGeo.attributes.position.needsUpdate = true;
}
function relampago(forcar) {
  const cam = G.camera?.position; if (!cam) return;
  const ang = rand(0, Math.PI * 2), dist = rand(260, 1400), x = cam.x + Math.cos(ang) * dist, z = cam.z + Math.sin(ang) * dist;
  comBolt = forcar || Math.random() < 0.6; tRaio = 0;
  if (comBolt) { if (!raioNaCena) { G.scene.add(raio); raioNaCena = true; } desenharRaio(x, z, dist); }
  const perto = Math.max(0, 1 - dist / 1400) * (comBolt ? 1 : 0.6);
  setTimeout(() => { try { trovaoSom(perto); } catch {} }, dist / 343 * 1000); // o som chega depois (343 m/s)
}
G.relampago = () => relampago(true);
function atualizarRaio(dt) {
  if (G.raining && !G.interior && !G.paused && G.started) {
    if ((proxRaio -= dt) <= 0) { proxRaio = rand(6, 18); relampago(false); }
  } else proxRaio = Math.max(proxRaio, 3);
  tRaio += dt; let f = 0;
  for (const [t0, k] of pulsos) { const t = tRaio - t0; if (t >= 0) f = Math.max(f, k * Math.exp(-t * 16)); }
  flash = tRaio < 1.2 ? f * (comBolt ? 1 : 0.55) : 0;
  raio.visible = comBolt && flash > 0.02; raioMat.opacity = Math.min(1, flash * 1.6);
}

// ---------------------------------------------------------------- todo quadro, de dentro do updateSky
let tIni = 2.5;
const _tint = new THREE.Color();
G.ceuHook = (dt, day, h) => {
  if (!domo && !carregando && G.started && (tIni -= dt) <= 0) carregar();
  const expBase = G.renderer.toneMappingExposure;
  atualizarRaio(dt);
  if (domo) {
    chuvaK += ((G.raining ? 1 : 0) - chuvaK) * Math.min(1, dt * 0.5);
    const alvo = G.interior || G.ceuHdri === false ? 0 : sstep(0.5, 0.92, day) * (1 - chuvaK);
    wS += (alvo - wS) * Math.min(1, dt * 3); if (Math.abs(alvo - wS) < 0.002) wS = alvo;
    const w = wS, u = domo.material.uniforms, sd = G.sunDir;
    domo.visible = w > 0.004; G.sky.visible = w < 0.996; // [desempenho] HDRI cheio: o céu físico nem é desenhado
    const giro = sd ? Math.atan2(sd.z, sd.x) - SOL_AZ : 0;
    if (domo.visible) {
      domo.position.copy(G.camera.position);
      const dusk = Math.max(0, 1 - Math.abs(h) * 4);
      u.alpha.value = w; u.giro.value = giro; u.expo.value = expBase; u.brilho.value = G.ceuBrilho || 1;
      u.tint.value.copy(_tint.setRGB(1, 1 - dusk * 0.18, 1 - dusk * 0.32)); u.fogCor.value.copy(G.scene.fog.color);
    }
    // reflexos do HDRI enquanto ele domina o céu
    if (envRT && w > 0.6) { G.scene.environment = envRT.texture; G.scene.environmentRotation.y = -giro; G.scene.environmentIntensity *= 1.4; }
    else if (envRT && G.scene.environment === envRT.texture) { G.scene.environment = G.envRT?.texture ?? null; G.scene.environmentRotation.y = 0; }
  }
  if (flash > 0.002) { // clarão: a cena inteira (e o céu) acende por um instante
    G.renderer.toneMappingExposure = expBase * (1 + flash * 1.7);
    G.hemi.intensity += flash * 1.3; G.hemi.color.lerp(_tint.setRGB(0.8, 0.88, 1), flash);
  }
};
