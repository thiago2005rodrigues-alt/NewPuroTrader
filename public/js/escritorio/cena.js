// Cena 3D isométrica do escritório (Three.js, câmera ortográfica). Voxel low-poly no visual ciano do newpurotrader.
// Agente operando = sentado na bancada digitando; em descanso = vai para o lounge (sinuca, pingue-pongue, sofá, café).
import * as THREE from '../../vendor/three.module.min.js';

const COR = {
  piso: 0x1a2a30, pisoLounge: 0x5a4636, parede: 0x14232a, paredeTopo: 0x38bfd1, trilho: 0x38bfd1,
  mesa: 0x3b4a50, mesaTampo: 0x56676d, monitor: 0x0a1418, cadeira: 0x26343a, vaso: 0x2f3d42, planta: 0x5fe0c0,
  sofa: 0x3a4248, sinuca: 0x1f8a63, pingue: 0x2a6fd6, madeira: 0x6b4f3a, bar: 0x2d3a40, rack: 0x0f1a1e,
};

const W = 26; // largura do andar (x)
const D = 17; // profundidade (z)

function box(w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.05, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1 }));
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  return m;
}

function at(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

// ---------- texturas desenhadas em canvas ----------
function canvasTex(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { cv, ctx: cv.getContext('2d'), tex };
}

function telaMonitor(cor, seed) {
  const { ctx, tex } = canvasTex(128, 80);
  ctx.fillStyle = '#071116';
  ctx.fillRect(0, 0, 128, 80);
  ctx.strokeStyle = cor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  let y = 50;
  for (let x = 6; x <= 122; x += 8) {
    y = Math.max(12, Math.min(70, y + Math.sin(x * 0.3 + seed) * 9 - 2));
    x === 6 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(56,191,209,.35)';
  for (let i = 0; i < 4; i++) ctx.fillRect(8 + i * 28, 6, 18, 4);
  return tex;
}

function logoTex() {
  const { ctx, tex } = canvasTex(256, 256);
  ctx.fillStyle = '#0a1f27';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    ctx.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
  }
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#38bfd1';
  ctx.stroke();
  // vela-P: pavio vertical + corpo da vela formando o P
  ctx.fillStyle = '#38bfd1';
  ctx.fillRect(98, 60, 14, 140);
  ctx.beginPath();
  ctx.moveTo(112, 70);
  ctx.lineTo(150, 70);
  ctx.quadraticCurveTo(178, 70, 178, 104);
  ctx.quadraticCurveTo(178, 138, 150, 138);
  ctx.lineTo(112, 138);
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#a6e6ee';
  ctx.stroke();
  return tex;
}

// ---------- robô voxel ----------
function criarRobo(cor) {
  const g = new THREE.Group();
  const corpoMat = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.15 });
  const escuro = new THREE.MeshStandardMaterial({ color: 0x1b2328, roughness: 0.7 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0a1418, emissive: 0x38bfd1, emissiveIntensity: 1.4 });
  const mk = (w, h, d, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = true;
    return m;
  };
  const tronco = at(mk(0.5, 0.5, 0.32, corpoMat), 0, 0.72, 0);
  const cabeca = at(mk(0.44, 0.38, 0.38, corpoMat), 0, 1.18, 0);
  const olhos = at(mk(0.34, 0.1, 0.02, visor), 0, 1.2, 0.2);
  const antena = at(mk(0.05, 0.16, 0.05, escuro), 0, 1.45, 0);
  const ponta = at(mk(0.09, 0.09, 0.09, visor), 0, 1.56, 0);
  const pivo = (x, y) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    return p;
  };
  const bracoE = pivo(-0.32, 0.92);
  bracoE.add(at(mk(0.13, 0.42, 0.14, corpoMat), 0, -0.19, 0));
  const bracoD = pivo(0.32, 0.92);
  bracoD.add(at(mk(0.13, 0.42, 0.14, corpoMat), 0, -0.19, 0));
  const pernaE = pivo(-0.13, 0.47);
  pernaE.add(at(mk(0.16, 0.46, 0.18, escuro), 0, -0.23, 0));
  const pernaD = pivo(0.13, 0.47);
  pernaD.add(at(mk(0.16, 0.46, 0.18, escuro), 0, -0.23, 0));
  g.add(tronco, cabeca, olhos, antena, ponta, bracoE, bracoD, pernaE, pernaD);
  g.userData = { corpoMat, visor, bracoE, bracoD, pernaE, pernaD, cabeca };
  return g;
}

export function criarCena(container, { onSelect, reduzirMovimento = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  const CENTRO = new THREE.Vector3(1.2, 0, -0.6);
  const alvoCam = CENTRO.clone();
  const CAM_DIR = new THREE.Vector3(1, 0.95, 1).normalize();
  let zoomBase = 1;
  let zoom = 1;

  scene.add(new THREE.HemisphereLight(0xbfe9f0, 0x0a1418, 0.9));
  const sol = new THREE.DirectionalLight(0xffffff, 1.6);
  sol.position.set(14, 22, 10);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -18, right: 18, top: 14, bottom: -14, near: 1, far: 60 });
  sol.shadow.bias = -0.0005;
  scene.add(sol);
  const glow = new THREE.PointLight(0x38bfd1, 18, 14, 2);
  glow.position.set(-4, 4, -6);
  scene.add(glow);

  // ---------- estrutura ----------
  const predio = new THREE.Group();
  scene.add(predio);
  const laje = at(box(W + 0.6, 0.5, D + 0.6, 0x0c171b), 0, -0.25, 0);
  predio.add(laje);
  const piso = at(box(W, 0.06, D, COR.piso, { rough: 0.95 }), 0, 0.03, 0);
  predio.add(piso);
  const lounge = at(box(9, 0.07, D, COR.pisoLounge, { rough: 0.9 }), W / 2 - 4.5, 0.04, 0);
  predio.add(lounge);
  // grade do piso (linhas finas)
  const grade = new THREE.GridHelper(W, 26, 0x2a4048, 0x203238);
  grade.position.set(0, 0.075, 0);
  grade.scale.z = D / W;
  predio.add(grade);
  // paredes do fundo e da esquerda, com friso ciano no topo
  const paredeFundo = at(box(W, 3.4, 0.25, COR.parede), 0, 1.7, -D / 2);
  const paredeEsq = at(box(0.25, 3.4, D, COR.parede), -W / 2, 1.7, 0);
  predio.add(paredeFundo, paredeEsq);
  const frisoMat = { emissive: COR.paredeTopo, ei: 0.9 };
  predio.add(at(box(W, 0.08, 0.3, COR.paredeTopo, frisoMat), 0, 3.42, -D / 2), at(box(0.3, 0.08, D, COR.paredeTopo, frisoMat), -W / 2, 3.42, 0));
  // guarda-corpo frontal e direito (vidro + trilho ciano)
  const vidroMat = new THREE.MeshStandardMaterial({ color: 0x8fd8e6, transparent: true, opacity: 0.08, roughness: 0.1 });
  const vidroF = new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.04), vidroMat);
  const vidroD = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, D), vidroMat);
  predio.add(at(vidroF, 0, 0.5, D / 2), at(vidroD, W / 2, 0.5, 0));
  predio.add(at(box(W, 0.06, 0.08, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), 0, 0.98, D / 2), at(box(0.08, 0.06, D, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), W / 2, 0.98, 0));
  for (let x = -W / 2; x <= W / 2; x += 2.6) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), x, 0.5, D / 2));
  for (let z = -D / 2; z <= D / 2; z += 2.4) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), W / 2, 0.5, z));

  // logo da marca na parede da esquerda
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshStandardMaterial({ map: logoTex(), transparent: true, emissive: 0x38bfd1, emissiveIntensity: 0.25 }));
  logo.rotation.y = Math.PI / 2;
  predio.add(at(logo, -W / 2 + 0.14, 2, -4.2));
  // quadros de gráficos na parede esquerda
  for (let i = 0; i < 3; i++) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), new THREE.MeshStandardMaterial({ map: telaMonitor(['#3ccf91', '#f0727a', '#38bfd1'][i], i * 3), emissive: 0xffffff, emissiveIntensity: 0.25, emissiveMap: null }));
    q.rotation.y = Math.PI / 2;
    predio.add(at(q, -W / 2 + 0.14, 1.9, 0.2 + i * 1.7));
  }

  // ---------- telão (mural do escritório) ----------
  const telao = canvasTex(1536, 512);
  const telaoMesh = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 3.5), new THREE.MeshBasicMaterial({ map: telao.tex, toneMapped: false }));
  predio.add(at(telaoMesh, -3.2, 1.85, -D / 2 + 0.14));
  predio.add(at(box(10.8, 3.75, 0.08, 0x081014), -3.2, 1.85, -D / 2 + 0.08));
  telaoMesh.userData.alvo = 'mural';
  // faixa de cotações no topo da parede
  const faixa = canvasTex(2048, 96);
  const faixaMesh = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, 0.36), new THREE.MeshBasicMaterial({ map: faixa.tex, toneMapped: false }));
  predio.add(at(faixaMesh, 0, 3.18, -D / 2 + 0.14));
  faixa.tex.wrapS = THREE.RepeatWrapping;
  // rack de servidores
  const rack = at(box(0.9, 2.2, 0.7, COR.rack, { metal: 0.4 }), 3.2, 1.1, -D / 2 + 0.5);
  predio.add(rack);
  for (let i = 0; i < 7; i++) predio.add(at(box(0.7, 0.05, 0.02, 0x3ccf91, { emissive: 0x3ccf91, ei: 1.2 }), 3.2, 0.35 + i * 0.27, -D / 2 + 0.86));

  // ---------- bancadas ----------
  const telasMat = [];
  function bancada(cx, cz, nome, cor) {
    const assentos = [];
    const grupo = new THREE.Group();
    grupo.position.set(cx, 0, cz);
    predio.add(grupo);
    // tapete com a cor da bancada
    grupo.add(at(box(5.4, 0.02, 4.6, cor, { emissive: cor, ei: 0.06, rough: 1, cast: false }), 0, 0.09, 0));
    for (let fila = 0; fila < 2; fila++) {
      for (let col = 0; col < 2; col++) {
        const x = (col - 0.5) * 2.4;
        const z = (fila - 0.5) * 2.1;
        const virado = fila === 0 ? -1 : 1; // fila de trás olha para o fundo
        const mesa = new THREE.Group();
        mesa.position.set(x, 0, z);
        mesa.add(at(box(2, 0.08, 0.9, COR.mesaTampo), 0, 0.78, 0));
        for (const sx of [-0.92, 0.92]) mesa.add(at(box(0.08, 0.76, 0.8, COR.mesa), sx, 0.39, 0));
        // dois monitores com tela acesa
        for (const sx of [-0.45, 0.45]) {
          const telaM = new THREE.MeshStandardMaterial({ map: telaMonitor(cor === 0x9b7bff ? '#c4b5fd' : '#3ccf91', Math.random() * 10), emissive: 0xffffff, emissiveIntensity: 0.55 });
          telaM.emissiveMap = telaM.map;
          telasMat.push(telaM);
          const mon = new THREE.Group();
          mon.add(at(box(0.78, 0.48, 0.05, COR.monitor), 0, 0, 0));
          const face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.42), telaM);
          face.position.z = 0.03;
          mon.add(face);
          mon.add(at(box(0.06, 0.22, 0.06, 0x111a1e), 0, -0.34, -0.02));
          mon.position.set(sx, 1.18, -0.22 * virado);
          mon.rotation.y = virado > 0 ? 0 : Math.PI; // a tela olha para a cadeira
          mesa.add(mon);
        }
        mesa.add(at(box(0.6, 0.03, 0.22, 0x1b2428), 0, 0.83, 0.18 * virado));
        // cadeira
        const cad = new THREE.Group();
        cad.add(at(box(0.55, 0.08, 0.55, COR.cadeira), 0, 0.48, 0), at(box(0.55, 0.6, 0.08, COR.cadeira), 0, 0.8, 0.27 * virado), at(box(0.06, 0.44, 0.06, 0x101719), 0, 0.22, 0));
        cad.position.set(0, 0, 0.85 * virado);
        mesa.add(cad);
        grupo.add(mesa);
        assentos.push({ x: cx + x, z: cz + z + 0.85 * virado, olhar: virado > 0 ? Math.PI : 0, mesa });
      }
    }
    return { nome, cor, assentos, centro: new THREE.Vector3(cx, 0, cz) };
  }
  // fila de trás: execução (traders); fila da frente: research, risco e controle, diretoria
  const BANC = {
    scalpers: bancada(-10.1, -2.6, 'Scalpers', 0x9b7bff),
    daytraders: bancada(-4.5, -2.6, 'Daytraders', 0x38bfd1),
    holders: bancada(1.1, -2.6, 'Holders', 0x3ccf91),
    research: bancada(-10.1, 4.4, 'Research', 0xe2ad4f),
    risco: bancada(-4.5, 4.4, 'Risco e Controle', 0xf0727a),
    diretoria: bancada(1.1, 4.4, 'Diretoria', 0xb8c4c8),
  };
  // mesa do Head (você): dourada, embaixo do telão
  const head = new THREE.Group();
  head.add(at(box(2.6, 0.1, 1.1, 0x3a3320, { metal: 0.5, rough: 0.4 }), 0, 0.8, 0));
  head.add(at(box(2.6, 0.04, 1.12, 0xf5c542, { emissive: 0xf5c542, ei: 0.5 }), 0, 0.86, 0));
  for (const sx of [-1.2, 1.2]) head.add(at(box(0.1, 0.78, 1, 0x2a2516), sx, 0.39, 0));
  const telaHead = new THREE.MeshStandardMaterial({ map: telaMonitor('#f5c542', 2), emissive: 0xffffff, emissiveIntensity: 0.6 });
  telaHead.emissiveMap = telaHead.map;
  const monH = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), telaHead);
  monH.position.set(0, 1.3, -0.3);
  head.add(monH, at(box(1.28, 0.68, 0.04, 0x111111), 0, 1.3, -0.33));
  const tronoMat = { emissive: 0xf5c542, ei: 0.15 };
  head.add(at(box(0.8, 0.12, 0.7, 0x2f2a1b, tronoMat), 0, 0.5, 0.9), at(box(0.8, 1.1, 0.12, 0x2f2a1b, tronoMat), 0, 1.05, 1.24));
  head.position.set(-3.6, 0, -6.6);
  head.rotation.y = Math.PI;
  predio.add(head);

  // plantas
  for (const [x, z] of [[-12.4, -7.8], [-12.4, 1], [-12.4, 7.8], [-1.8, 1], [3.7, 7.6], [11.4, -7.2]]) {
    const p = new THREE.Group();
    p.add(at(box(0.5, 0.45, 0.5, COR.vaso), 0, 0.23, 0), at(box(0.42, 0.7, 0.42, COR.planta, { emissive: COR.planta, ei: 0.12 }), 0, 0.8, 0), at(box(0.3, 0.4, 0.3, COR.planta), 0.1, 1.25, 0.05));
    predio.add(at(p, x, 0, z));
  }

  // ---------- lounge ----------
  const LX = W / 2 - 4.5;
  // sofá + TV
  const sofa = new THREE.Group();
  sofa.add(at(box(3.4, 0.45, 1, COR.sofa), 0, 0.3, 0), at(box(3.4, 0.6, 0.25, COR.sofa), 0, 0.75, -0.4), at(box(0.25, 0.6, 1, COR.sofa), -1.6, 0.55, 0), at(box(0.25, 0.6, 1, COR.sofa), 1.6, 0.55, 0));
  predio.add(at(sofa, LX + 0.5, 0, -5.9));
  const tv = canvasTex(512, 288);
  const tvMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), new THREE.MeshBasicMaterial({ map: tv.tex, toneMapped: false }));
  predio.add(at(tvMesh, LX + 0.5, 1.9, -D / 2 + 0.14));
  // sinuca
  const sin = new THREE.Group();
  sin.add(at(box(2.6, 0.12, 1.4, COR.sinuca), 0, 0.82, 0), at(box(2.8, 0.14, 1.6, COR.madeira), 0, 0.72, 0));
  for (const [x, z] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]]) sin.add(at(box(0.14, 0.66, 0.14, COR.madeira), x, 0.33, z));
  for (let i = 0; i < 6; i++) sin.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: [0xffffff, 0xf0727a, 0xe2ad4f, 0x38bfd1, 0x3ccf91, 0x111111][i] })), -0.6 + (i % 3) * 0.3, 0.93, -0.2 + Math.floor(i / 3) * 0.4));
  predio.add(at(sin, LX - 1.4, 0, 0.2));
  // pingue-pongue
  const pp = new THREE.Group();
  pp.add(at(box(2.4, 0.08, 1.3, COR.pingue), 0, 0.76, 0), at(box(0.02, 0.16, 1.3, 0xffffff), 0, 0.88, 0));
  for (const [x, z] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) pp.add(at(box(0.08, 0.72, 0.08, 0x223038), x, 0.36, z));
  predio.add(at(pp, LX + 2.2, 0, 3.4));
  // balcão do café
  const bar = new THREE.Group();
  bar.add(at(box(3.2, 1, 0.8, COR.bar), 0, 0.5, 0), at(box(3.3, 0.08, 0.9, 0x56676d), 0, 1.04, 0));
  for (let i = 0; i < 4; i++) bar.add(at(box(0.16, 0.14, 0.16, 0xe2ecef), -1.1 + i * 0.7, 1.15, 0));
  predio.add(at(bar, LX - 0.2, 0, 7.2));
  for (const x of [-1, 0.2, 1.4]) predio.add(at(box(0.36, 0.7, 0.36, 0x2b373c), LX - 0.2 + x, 0.35, 6.3));

  const SPOTS_LOUNGE = [
    { x: LX - 0.4, z: -5.8, olhar: 0, acao: 'sentado' },
    { x: LX + 1.4, z: -5.8, olhar: 0, acao: 'sentado' },
    { x: LX - 3, z: 0.2, olhar: Math.PI / 2, acao: 'sinuca' },
    { x: LX + 0.2, z: 1.3, olhar: -Math.PI / 2, acao: 'sinuca' },
    { x: LX + 0.6, z: 3.4, olhar: Math.PI / 2, acao: 'pingue' },
    { x: LX + 3.8, z: 3.4, olhar: -Math.PI / 2, acao: 'pingue' },
    { x: LX - 1.2, z: 6.2, olhar: Math.PI, acao: 'cafe' },
    { x: LX + 0.6, z: 6.2, olhar: Math.PI, acao: 'cafe' },
    { x: LX - 3.2, z: -3.2, olhar: 0.6, acao: 'em pe' },
    { x: LX + 3, z: -1.6, olhar: -0.8, acao: 'em pe' },
  ];

  // ---------- robôs ----------
  const robos = new Map(); // id -> { g, estado }
  const ocupados = new Set();

  function lugarLivre(lista, preferido) {
    if (preferido != null && !ocupados.has(preferido)) return preferido;
    return lista.find((k) => !ocupados.has(k));
  }

  function destinoDe(r) {
    if (r.status === 'operando') {
      const b = BANC[r.bancada] || BANC.daytraders; // a equipe usa a área (research, risco, diretoria)
      const chaves = b.assentos.map((_, i) => `${r.bancada}:${i}`);
      const k = lugarLivre(chaves, r.assento);
      if (k) {
        const a = b.assentos[+k.split(':')[1]];
        return { chave: k, x: a.x, z: a.z, olhar: a.olhar, acao: 'digitando' };
      }
    }
    const chaves = SPOTS_LOUNGE.map((_, i) => `lounge:${i}`);
    const k = lugarLivre(chaves, r.spot);
    const s = SPOTS_LOUNGE[+(k || 'lounge:0').split(':')[1]];
    return { chave: k, ...s };
  }

  function atualizarAgentes(lista) {
    const vistos = new Set();
    for (const a of lista) {
      vistos.add(a.id);
      let r = robos.get(a.id);
      if (!r) {
        const g = criarRobo(new THREE.Color(a.cor));
        g.traverse((o) => (o.userData.agenteId = a.id));
        scene.add(g);
        const ini = SPOTS_LOUNGE[(robos.size * 3) % SPOTS_LOUNGE.length];
        g.position.set(ini.x, 0.07, ini.z);
        r = { id: a.id, g, caminho: [], fase: Math.random() * 6 };
        robos.set(a.id, r);
      }
      r.g.userData.corpoMat.color.set(a.cor);
      r.g.userData.visor.emissive.set(a.real ? 0xe2ad4f : 0x38bfd1);
      const mudou = r.status !== a.status || r.bancada !== a.bancada;
      r.status = a.status;
      r.bancada = a.bancada;
      r.label = a.label;
      if (mudou || !r.destino) {
        if (r.destino?.chave) ocupados.delete(r.destino.chave);
        r.destino = destinoDe(r);
        if (r.destino.chave) {
          ocupados.add(r.destino.chave);
          if (r.status === 'operando') r.assento = r.destino.chave;
          else r.spot = r.destino.chave;
        }
        // caminho pelo corredor central (z = 1) para não atravessar as mesas
        const p = r.g.position;
        r.caminho = reduzirMovimento ? [] : [{ x: p.x, z: 1 }, { x: r.destino.x, z: 1 }, { x: r.destino.x, z: r.destino.z }];
        if (reduzirMovimento) r.g.position.set(r.destino.x, 0.07, r.destino.z);
      }
    }
    for (const [id, r] of robos) {
      if (vistos.has(id)) continue;
      if (r.destino?.chave) ocupados.delete(r.destino.chave);
      scene.remove(r.g);
      robos.delete(id);
    }
  }

  // ---------- telão, faixa e TV ----------
  function desenharTelao({ titulo, valor, positivo, curva, linhas, moedaFmt }) {
    const { ctx, cv, tex } = telao;
    ctx.fillStyle = '#04181d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    const grd = ctx.createLinearGradient(0, 0, 0, cv.height);
    grd.addColorStop(0, 'rgba(56,191,209,.10)');
    grd.addColorStop(1, 'rgba(56,191,209,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#7d939a';
    ctx.font = '600 34px Archivo, system-ui, sans-serif';
    ctx.fillText(titulo.toUpperCase(), 40, 62);
    ctx.fillStyle = positivo ? '#3ccf91' : '#f0727a';
    ctx.font = '700 104px Archivo, system-ui, sans-serif';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 24;
    ctx.fillText(valor, 40, 170);
    ctx.shadowBlur = 0;
    // curva do dia
    const x0 = 40;
    const x1 = 980;
    const y0 = 220;
    const y1 = 470;
    if (curva.length > 1) {
      const vs = curva.map((p) => p.v);
      const mn = Math.min(0, ...vs);
      const mx = Math.max(0, ...vs);
      const t0 = curva[0].t;
      const t1 = curva.at(-1).t || t0 + 1;
      const px = (t) => x0 + ((t - t0) / (t1 - t0 || 1)) * (x1 - x0);
      const py = (v) => y1 - ((v - mn) / (mx - mn || 1)) * (y1 - y0);
      ctx.strokeStyle = 'rgba(125,147,154,.35)';
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(x0, py(0));
      ctx.lineTo(x1, py(0));
      ctx.stroke();
      ctx.setLineDash([]);
      const area = ctx.createLinearGradient(0, y0, 0, y1);
      area.addColorStop(0, positivo ? 'rgba(60,207,145,.45)' : 'rgba(240,114,122,.4)');
      area.addColorStop(1, 'rgba(4,24,29,0)');
      ctx.beginPath();
      ctx.moveTo(px(curva[0].t), py(0));
      let prev = curva[0];
      for (const p of curva) {
        ctx.lineTo(px(p.t), py(prev.v));
        ctx.lineTo(px(p.t), py(p.v));
        prev = p;
      }
      ctx.lineTo(x1, py(prev.v));
      ctx.lineTo(x1, py(0));
      ctx.closePath();
      ctx.fillStyle = area;
      ctx.fill();
      ctx.beginPath();
      prev = curva[0];
      ctx.moveTo(px(curva[0].t), py(curva[0].v));
      for (const p of curva) {
        ctx.lineTo(px(p.t), py(prev.v));
        ctx.lineTo(px(p.t), py(p.v));
        prev = p;
      }
      ctx.lineTo(x1, py(prev.v));
      ctx.strokeStyle = positivo ? '#3ccf91' : '#f0727a';
      ctx.lineWidth = 5;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#7d939a';
      ctx.font = '500 34px Archivo, system-ui, sans-serif';
      ctx.fillText('Sem operações fechadas hoje ainda.', x0, 340);
    }
    // painel lateral
    ctx.fillStyle = 'rgba(15,44,54,.85)';
    ctx.fillRect(1030, 30, 470, 450);
    ctx.font = '600 30px Archivo, system-ui, sans-serif';
    linhas.forEach(([k, v, c], i) => {
      ctx.fillStyle = '#a3b5bb';
      ctx.fillText(k, 1060, 92 + i * 72);
      ctx.fillStyle = c || '#e2ecef';
      ctx.font = '700 40px Archivo, system-ui, sans-serif';
      ctx.fillText(v, 1060, 132 + i * 72);
      ctx.font = '600 30px Archivo, system-ui, sans-serif';
    });
    tex.needsUpdate = true;
  }

  let faixaTexto = '';
  function desenharFaixa(itens) {
    const { ctx, cv, tex } = faixa;
    ctx.fillStyle = '#06161b';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = '600 44px Archivo, system-ui, sans-serif';
    let x = 20;
    for (const it of itens) {
      ctx.fillStyle = '#a3b5bb';
      ctx.fillText(it.nome, x, 64);
      x += ctx.measureText(it.nome).width + 16;
      ctx.fillStyle = it.v >= 0 ? '#3ccf91' : '#f0727a';
      ctx.fillText(it.valor, x, 64);
      x += ctx.measureText(it.valor).width + 60;
    }
    faixaTexto = itens.map((i) => i.nome).join();
    tex.needsUpdate = true;
  }

  function desenharTv(t) {
    const { ctx, cv, tex } = tv;
    ctx.fillStyle = '#0b3d2a';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, cv.width - 28, cv.height - 28);
    ctx.beginPath();
    ctx.moveTo(cv.width / 2, 14);
    ctx.lineTo(cv.width / 2, cv.height - 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cv.width / 2, cv.height / 2, 40, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i < 5 ? '#e2ad4f' : '#38bfd1';
      const x = (cv.width / 2) + Math.sin(t * 0.0006 + i * 1.7) * 200 * (i < 5 ? -0.8 : 0.8) + (i < 5 ? -40 : 40);
      const y = cv.height / 2 + Math.cos(t * 0.0008 + i * 2.3) * 100;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    tex.needsUpdate = true;
  }

  // ---------- câmera, zoom e arraste ----------
  function ajustar() {
    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    renderer.setSize(w, h, false);
    const aspecto = w / h;
    // o andar inteiro cabe na tela em qualquer proporção
    zoomBase = aspecto > 1.4 ? 9.4 : aspecto > 1 ? 11.5 : 15;
    const meia = zoomBase / zoom;
    camera.left = -meia * aspecto;
    camera.right = meia * aspecto;
    camera.top = meia;
    camera.bottom = -meia;
    camera.updateProjectionMatrix();
    posCam();
  }
  function posCam() {
    camera.position.copy(alvoCam).addScaledVector(CAM_DIR, 60);
    camera.lookAt(alvoCam);
  }
  const ro = new ResizeObserver(ajustar);
  ro.observe(container);

  function setZoom(z) {
    zoom = Math.min(3, Math.max(0.7, z));
    ajustar();
  }
  const el = renderer.domElement;
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1));
  }, { passive: false });
  let arraste = null;
  el.addEventListener('pointerdown', (e) => (arraste = { x: e.clientX, y: e.clientY, alvo: alvoCam.clone(), moveu: false }));
  window.addEventListener('pointerup', () => setTimeout(() => (arraste = null), 0));
  const direita = new THREE.Vector3(1, 0, -1).normalize();
  const frente = new THREE.Vector3(-1, 0, -1).normalize();
  el.addEventListener('pointermove', (e) => {
    if (arraste && (e.buttons & 1)) {
      const dx = e.clientX - arraste.x;
      const dy = e.clientY - arraste.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) arraste.moveu = true;
      const esc = (camera.right - camera.left) / el.clientWidth;
      alvoCam.copy(arraste.alvo).addScaledVector(direita, -dx * esc).addScaledVector(frente, -dy * esc * 1.4);
      alvoCam.x = Math.max(-10, Math.min(10, alvoCam.x));
      alvoCam.z = Math.max(-7, Math.min(7, alvoCam.z));
      posCam();
    }
    hover(e);
  });

  // ---------- seleção ----------
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let hoverId = null;
  function pick(e) {
    const r = el.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const alvos = [...[...robos.values()].map((x) => x.g), telaoMesh];
    const hit = ray.intersectObjects(alvos, true)[0];
    if (!hit) return null;
    let o = hit.object;
    while (o && !o.userData.agenteId && o.userData.alvo !== 'mural') o = o.parent;
    return o?.userData.agenteId ? { tipo: 'agente', id: o.userData.agenteId } : o?.userData.alvo === 'mural' ? { tipo: 'mural' } : null;
  }
  function hover(e) {
    const p = pick(e);
    el.style.cursor = p ? 'pointer' : arraste?.moveu ? 'grabbing' : 'grab';
    hoverId = p?.tipo === 'agente' ? p.id : null;
  }
  el.addEventListener('click', (e) => {
    if (arraste?.moveu) return;
    const p = pick(e);
    if (p) onSelect?.(p);
  });

  // ---------- rótulos (HTML sobre o canvas) ----------
  const camada = document.createElement('div');
  camada.className = 'esc-labels';
  container.appendChild(camada);
  const tagHead = document.createElement('span');
  tagHead.className = 'esc-tag-banc banc-head';
  tagHead.textContent = 'Head da Mesa · você';
  camada.appendChild(tagHead);
  const posHead = new THREE.Vector3(-3.6, 0.12, -5.6);
  const tagsBanc = Object.entries(BANC).map(([k, b]) => {
    const d = document.createElement('span');
    d.className = `esc-tag-banc banc-${k}`;
    d.textContent = b.nome;
    camada.appendChild(d);
    // etiqueta no chão, na borda da frente da bancada (não cobre os robôs)
    return { d, pos: b.centro.clone().add(new THREE.Vector3(0, 0.12, 2.45)) };
  });
  const tagsAg = new Map();
  let headPendentes = 0;
  const v3 = new THREE.Vector3();
  function projetar(pos, d) {
    v3.copy(pos).project(camera);
    const px = ((v3.x + 1) / 2) * el.clientWidth;
    const py = ((1 - v3.y) / 2) * el.clientHeight;
    // some atrás da barra do topo e do rodapé, em vez de ficar por cima dos botões
    const vis = v3.z < 1 && px > 0 && px < el.clientWidth && py > 24 && py < el.clientHeight - 84;
    d.style.display = vis ? '' : 'none';
    if (vis) d.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)`;
  }
  function atualizarRotulos() {
    for (const t of tagsBanc) projetar(t.pos, t.d);
    projetar(posHead, tagHead);
    tagHead.textContent = headPendentes ? `Head da Mesa · você · ${headPendentes} esperando` : 'Head da Mesa · você';
    for (const [id, r] of robos) {
      let d = tagsAg.get(id);
      if (!d) {
        d = document.createElement('button');
        d.type = 'button';
        d.className = 'esc-tag-ag';
        d.addEventListener('click', () => onSelect?.({ tipo: 'agente', id }));
        camada.appendChild(d);
        tagsAg.set(id, d);
      }
      const l = r.label || {};
      const html = `<span class="n">${l.numero ?? ''}</span>${l.nome ? `<span class="nm">${l.nome}</span>` : ''}${l.valor ? `<b class="${l.cls || (l.v >= 0 ? 'up' : 'down')}">${l.valor}</b>` : ''}`;
      if (d.dataset.html !== html) {
        d.innerHTML = html;
        d.dataset.html = html;
        d.setAttribute('aria-label', l.aria || l.nome || 'Agente');
      }
      d.classList.toggle('ativo', hoverId === id || r.status === 'operando');
      v3.copy(r.g.position).setY(2.05);
      projetar(v3, d);
    }
    for (const [id, d] of tagsAg) if (!robos.has(id)) {
      d.remove();
      tagsAg.delete(id);
    }
  }

  // ---------- animação ----------
  let rodando = true;
  let ultimo = performance.now();
  let tvT = 0;
  let faixaX = 0;
  function animar(agora) {
    if (!rodando) return;
    requestAnimationFrame(animar);
    if (document.hidden) return;
    const dt = Math.min(0.25, (agora - ultimo) / 1000); // passo pelo tempo real: anda igual em máquina lenta
    ultimo = agora;
    for (const r of robos.values()) {
      const u = r.g.userData;
      r.fase += dt * 8;
      const alvo = r.caminho[0];
      if (alvo && !reduzirMovimento) {
        const dx = alvo.x - r.g.position.x;
        const dz = alvo.z - r.g.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) r.caminho.shift();
        else {
          const v = Math.min(dist, dt * 2.2);
          r.g.position.x += (dx / dist) * v;
          r.g.position.z += (dz / dist) * v;
          r.g.rotation.y = Math.atan2(dx, dz);
        }
        const s = Math.sin(r.fase) * 0.6;
        u.pernaE.rotation.x = s;
        u.pernaD.rotation.x = -s;
        u.bracoE.rotation.x = -s * 0.7;
        u.bracoD.rotation.x = s * 0.7;
        r.g.position.y = 0.07 + Math.abs(Math.sin(r.fase)) * 0.04;
      } else {
        const d = r.destino || {};
        r.g.rotation.y += ((d.olhar ?? 0) - r.g.rotation.y) * Math.min(1, dt * 6);
        r.g.position.y = d.acao === 'digitando' || d.acao === 'sentado' ? 0.07 + 0.0 : 0.07;
        const sentado = d.acao === 'digitando' || d.acao === 'sentado';
        u.pernaE.rotation.x = sentado ? -1.45 : 0;
        u.pernaD.rotation.x = sentado ? -1.45 : 0;
        if (sentado) r.g.position.y = -0.08;
        if (d.acao === 'digitando' && !reduzirMovimento) {
          u.bracoE.rotation.x = -1.25 + Math.sin(r.fase * 2.2) * 0.12;
          u.bracoD.rotation.x = -1.25 + Math.cos(r.fase * 2.6) * 0.12;
          u.cabeca.rotation.y = Math.sin(r.fase * 0.3) * 0.15;
        } else if ((d.acao === 'pingue' || d.acao === 'sinuca') && !reduzirMovimento) {
          u.bracoD.rotation.x = -0.9 + Math.sin(r.fase * (d.acao === 'pingue' ? 1.6 : 0.5)) * 0.6;
          u.bracoE.rotation.x = 0;
        } else if (d.acao === 'cafe' && !reduzirMovimento) {
          u.bracoD.rotation.x = -1 + Math.max(0, Math.sin(r.fase * 0.25)) * -0.5;
          u.bracoE.rotation.x = 0;
        } else {
          u.bracoE.rotation.x = 0;
          u.bracoD.rotation.x = 0;
          u.cabeca.rotation.y = reduzirMovimento ? 0 : Math.sin(r.fase * 0.2) * 0.3;
        }
      }
      const destaque = hoverId === r.id;
      u.visor.emissiveIntensity = destaque ? 2.6 : 1.4;
    }
    if (!reduzirMovimento) {
      tvT += dt * 1000;
      if (Math.floor(tvT / 100) !== Math.floor((tvT - dt * 1000) / 100)) desenharTv(tvT);
      faixaX += dt * 0.025;
      faixa.tex.offset.x = faixaX % 1;
    }
    atualizarRotulos();
    renderer.render(scene, camera);
  }
  ajustar();
  desenharTv(0);
  requestAnimationFrame(animar);

  return {
    atualizarAgentes,
    setHeadPendentes: (n) => (headPendentes = n),
    desenharTelao,
    desenharFaixa,
    zoomMais: () => setZoom(zoom * 1.2),
    zoomMenos: () => setZoom(zoom / 1.2),
    resetar: () => {
      alvoCam.copy(CENTRO);
      setZoom(1);
    },
    focar(id) {
      const r = robos.get(id);
      if (!r) return;
      alvoCam.set(r.g.position.x, 0, r.g.position.z);
      setZoom(1.9);
    },
    pngDataUrl() {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
    destruir() {
      rodando = false;
      ro.disconnect();
      renderer.dispose();
      container.innerHTML = '';
    },
    _debug: { scene, robos, faixaTexto: () => faixaTexto },
  };
}
