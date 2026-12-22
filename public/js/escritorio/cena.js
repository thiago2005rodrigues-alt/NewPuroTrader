// O edifício do escritório em 3D (Three.js, câmera ortográfica isométrica). Voxel low-poly no visual ciano do newpurotrader.
// Um andar por função: a Sala do Head no topo, a mesa de operações, o research, o risco, o lounge e a recepção no térreo.
// Robô trabalhando = sentado na bancada do andar dele; em descanso = pega o elevador até o lounge.
import * as THREE from '../../vendor/three.module.min.js';
import { PISOS, pisoDo } from './predio.js';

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

const EV = { x: 9.4, z: -D / 2 + 1.1 }; // porta do elevador, no fundo à direita, em todos os andares
const LADO = 12.4; // corredor da direita, livre em todos os andares: liga o elevador ao corredor central

export function criarCena(container, { onSelect, onPiso, reduzirMovimento = false, pisoInicial = 'operacoes' } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 260);
  const CENTRO = new THREE.Vector3(0.2, 0, -1.4);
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

  // cidade lá fora: desce quando você sobe (a cobertura vê os telhados; o térreo vê a rua)
  const cidade = new THREE.Group();
  scene.add(cidade);
  {
    const janelas = canvasTex(64, 128);
    const c = janelas.ctx;
    c.fillStyle = '#0b1a20';
    c.fillRect(0, 0, 64, 128);
    for (let y = 6; y < 128; y += 12) for (let x = 6; x < 64; x += 12) {
      c.fillStyle = Math.random() < 0.35 ? 'rgba(252,211,77,.55)' : Math.random() < 0.5 ? 'rgba(56,191,209,.35)' : 'rgba(20,40,48,.9)';
      c.fillRect(x, y, 6, 7);
    }
    janelas.tex.wrapS = janelas.tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: 0x9fb4ba, map: janelas.tex, emissive: 0xffffff, emissiveMap: janelas.tex, emissiveIntensity: 0.35, roughness: 0.9 });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const n = 70;
    const inst = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    let k = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < n; i++) {
      const atras = i % 2 === 0;
      const x = atras ? rnd(-46, 30) : rnd(-58, -17);
      const z = atras ? rnd(-56, -14) : rnd(-44, 22);
      const w = rnd(3, 7);
      const h = rnd(10, 34);
      m4.makeScale(w, h, rnd(3, 7)).setPosition(x, h / 2 - 22, z);
      inst.setMatrixAt(k++, m4);
    }
    cidade.add(inst);
    cidade.add(at(new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x07161b, roughness: 1 })), -30, -22.06, -30));
    cidade.children.at(-1).rotation.x = -Math.PI / 2;
  }

  // ---------- texturas que sobrevivem à troca de andar ----------
  const telao = canvasTex(1536, 512);
  const faixa = canvasTex(2048, 96);
  faixa.tex.wrapS = THREE.RepeatWrapping;
  const tv = canvasTex(512, 288);
  const debateTx = canvasTex(1024, 512);
  const riscoTx = canvasTex(1024, 512);
  const chavesTx = canvasTex(1024, 640);
  const segurancaTx = canvasTex(768, 384);
  const placas = new Map();
  function placaTex(p) {
    if (placas.has(p.id)) return placas.get(p.id);
    const t = canvasTex(512, 160);
    const c = t.ctx;
    c.fillStyle = '#061419';
    c.fillRect(0, 0, 512, 160);
    c.fillStyle = p.cor;
    c.fillRect(0, 0, 10, 160);
    c.font = '700 92px Archivo, system-ui, sans-serif';
    c.fillText(p.num, 34, 112);
    c.fillStyle = '#e2ecef';
    c.font = '700 40px Archivo, system-ui, sans-serif';
    c.fillText(p.titulo.toUpperCase(), 150, 78);
    c.fillStyle = '#7d939a';
    c.font = '600 28px Archivo, system-ui, sans-serif';
    c.fillText(p.nome, 150, 120);
    placas.set(p.id, t.tex);
    return t.tex;
  }
  const telasCache = [];
  const telaMon = (cor) => {
    let t = telasCache.find((x) => x.cor === cor && x.uso < 6);
    if (!t) {
      t = { cor, uso: 0, tex: telaMonitor(cor, Math.random() * 10) };
      telasCache.push(t);
    }
    t.uso++;
    return t.tex;
  };

  // ---------- mundo = andar + robôs (o elevador move os dois juntos) ----------
  const mundo = new THREE.Group();
  scene.add(mundo);
  let predio = new THREE.Group();
  mundo.add(predio);
  let BANC = {};
  let SPOTS = [];
  let CORR = 2.4;
  let clicaveis = [];
  let tagsBancDef = [];
  let portas = null;
  let alavancas = [];
  let alarme = null;
  let pisoAtual = PISOS.some((p) => p.id === pisoInicial) ? pisoInicial : 'operacoes';

  function limparPredio() {
    predio.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    mundo.remove(predio);
    predio = new THREE.Group();
    mundo.add(predio);
    BANC = {};
    SPOTS = [];
    clicaveis = [];
    tagsBancDef = [];
    portas = null;
    alavancas = [];
    alarme = null;
  }

  function planta(x, z, s = 1) {
    const p = new THREE.Group();
    p.add(at(box(0.5, 0.45, 0.5, COR.vaso), 0, 0.23, 0), at(box(0.42, 0.7, 0.42, COR.planta, { emissive: COR.planta, ei: 0.12 }), 0, 0.8, 0), at(box(0.3, 0.4, 0.3, COR.planta), 0.1, 1.25, 0.05));
    p.scale.setScalar(s);
    predio.add(at(p, x, 0, z));
  }

  function tela(tex, w, h, x, y, z, { girar = 0, alvo = null, moldura = true } = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.rotation.y = girar;
    predio.add(at(m, x, y, z));
    if (moldura) {
      const b = box(girar ? 0.08 : w + 0.3, h + 0.25, girar ? w + 0.3 : 0.08, 0x081014);
      predio.add(at(b, x - (girar ? 0.06 : 0), y, z - (girar ? 0 : 0.06)));
    }
    if (alvo) {
      m.userData.alvo = alvo;
      clicaveis.push(m);
    }
    return m;
  }

  // estrutura comum: laje, piso, paredes, guarda-corpo, faixa, elevador e a placa do andar
  function estrutura(p, { corPiso = COR.piso, paredeAlta = 3.4, vidroFundo = false } = {}) {
    predio.add(at(box(W + 0.6, 0.5, D + 0.6, 0x0c171b), 0, -0.25, 0));
    predio.add(at(box(W, 0.06, D, corPiso, { rough: 0.95 }), 0, 0.03, 0));
    const grade = new THREE.GridHelper(W, 26, 0x2a4048, 0x203238);
    grade.position.set(0, 0.075, 0);
    grade.scale.z = D / W;
    predio.add(grade);
    const corParede = COR.parede;
    if (vidroFundo) {
      const vm = new THREE.MeshStandardMaterial({ color: 0x8fd8e6, transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.2 });
      predio.add(at(new THREE.Mesh(new THREE.BoxGeometry(W, paredeAlta, 0.08), vm), 0, paredeAlta / 2, -D / 2));
      predio.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.08, paredeAlta, D), vm), -W / 2, paredeAlta / 2, 0));
      for (let x = -W / 2; x <= W / 2; x += 3.25) predio.add(at(box(0.12, paredeAlta, 0.12, 0x1f2e33), x, paredeAlta / 2, -D / 2));
      for (let z = -D / 2; z <= D / 2; z += 3.4) predio.add(at(box(0.12, paredeAlta, 0.12, 0x1f2e33), -W / 2, paredeAlta / 2, z));
    } else {
      predio.add(at(box(W, paredeAlta, 0.25, corParede), 0, paredeAlta / 2, -D / 2), at(box(0.25, paredeAlta, D, corParede), -W / 2, paredeAlta / 2, 0));
    }
    const frisoMat = { emissive: p.corHex, ei: 0.9 };
    predio.add(at(box(W, 0.08, 0.3, p.corHex, frisoMat), 0, paredeAlta + 0.02, -D / 2), at(box(0.3, 0.08, D, p.corHex, frisoMat), -W / 2, paredeAlta + 0.02, 0));
    const vidroMat = new THREE.MeshStandardMaterial({ color: 0x8fd8e6, transparent: true, opacity: 0.08, roughness: 0.1 });
    predio.add(at(new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.04), vidroMat), 0, 0.5, D / 2), at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, D), vidroMat), W / 2, 0.5, 0));
    predio.add(at(box(W, 0.06, 0.08, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), 0, 0.98, D / 2), at(box(0.08, 0.06, D, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), W / 2, 0.98, 0));
    for (let x = -W / 2; x <= W / 2; x += 2.6) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), x, 0.5, D / 2));
    for (let z = -D / 2; z <= D / 2; z += 2.4) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), W / 2, 0.5, z));
    // faixa de cotações no alto da parede do fundo (menos na recepção)
    if (p.id !== 'recepcao') predio.add(at(new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, 0.36), new THREE.MeshBasicMaterial({ map: faixa.tex, toneMapped: false })), 0, paredeAlta - 0.22, -D / 2 + 0.15));
    // elevador: moldura de aço, duas portas e a luz de chegada
    predio.add(at(box(2.3, 2.75, 0.2, 0x5b6b70, { metal: 0.6, rough: 0.35 }), EV.x, 1.37, -D / 2 + 0.16));
    const pe = at(box(0.95, 2.4, 0.06, 0x9fb0b5, { metal: 0.8, rough: 0.25 }), EV.x - 0.48, 1.22, -D / 2 + 0.3);
    const pd = at(box(0.95, 2.4, 0.06, 0x9fb0b5, { metal: 0.8, rough: 0.25 }), EV.x + 0.48, 1.22, -D / 2 + 0.3);
    predio.add(pe, pd);
    const luz = at(box(0.5, 0.1, 0.04, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.3 }), EV.x, 2.62, -D / 2 + 0.3);
    predio.add(luz);
    portas = { pe, pd, luz, aberta: 0 };
    tela(placaTex(p), 1.9, 0.6, EV.x + 2.3, 2.1, -D / 2 + 0.16, { moldura: false });
  }

  function bancada(cx, cz, nome, cor, { cols = 2, chave }) {
    const assentos = [];
    const grupo = new THREE.Group();
    grupo.position.set(cx, 0, cz);
    predio.add(grupo);
    grupo.add(at(box(cols * 2.4 + 0.6, 0.02, 4.6, cor, { emissive: cor, ei: 0.06, rough: 1, cast: false }), 0, 0.09, 0));
    const corTela = cor === 0x9b7bff ? '#c4b5fd' : cor === 0xf0727a ? '#f0727a' : cor === 0xe2ad4f ? '#fcd34d' : '#3ccf91';
    for (let fila = 0; fila < 2; fila++) {
      for (let col = 0; col < cols; col++) {
        const x = (col - (cols - 1) / 2) * 2.4;
        const z = (fila - 0.5) * 2.1;
        const virado = fila === 0 ? -1 : 1;
        const mesa = new THREE.Group();
        mesa.position.set(x, 0, z);
        mesa.add(at(box(2, 0.08, 0.9, COR.mesaTampo), 0, 0.78, 0));
        for (const sx of [-0.92, 0.92]) mesa.add(at(box(0.08, 0.76, 0.8, COR.mesa), sx, 0.39, 0));
        for (const sx of [-0.45, 0.45]) {
          const telaM = new THREE.MeshStandardMaterial({ map: telaMon(corTela), emissive: 0xffffff, emissiveIntensity: 0.55 });
          telaM.emissiveMap = telaM.map;
          const mon = new THREE.Group();
          mon.add(at(box(0.78, 0.48, 0.05, COR.monitor), 0, 0, 0));
          const face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.42), telaM);
          face.position.z = 0.03;
          mon.add(face);
          mon.add(at(box(0.06, 0.22, 0.06, 0x111a1e), 0, -0.34, -0.02));
          mon.position.set(sx, 1.18, -0.22 * virado);
          mon.rotation.y = virado > 0 ? 0 : Math.PI;
          mesa.add(mon);
        }
        mesa.add(at(box(0.6, 0.03, 0.22, 0x1b2428), 0, 0.83, 0.18 * virado));
        const cad = new THREE.Group();
        cad.add(at(box(0.55, 0.08, 0.55, COR.cadeira), 0, 0.48, 0), at(box(0.55, 0.6, 0.08, COR.cadeira), 0, 0.8, 0.27 * virado), at(box(0.06, 0.44, 0.06, 0x101719), 0, 0.22, 0));
        cad.position.set(0, 0, 0.85 * virado);
        mesa.add(cad);
        grupo.add(mesa);
        assentos.push({ x: cx + x, z: cz + z + 0.85 * virado, olhar: virado > 0 ? Math.PI : 0 });
      }
    }
    BANC[chave] = { nome, cor, assentos, centro: new THREE.Vector3(cx, 0, cz) };
    tagsBancDef.push({ classe: chave, nome, pos: new THREE.Vector3(cx, 0.12, cz + 2.45) });
  }

  function sofa(x, z, girar = 0, larg = 3.4) {
    const s = new THREE.Group();
    s.add(at(box(larg, 0.45, 1, COR.sofa), 0, 0.3, 0), at(box(larg, 0.6, 0.25, COR.sofa), 0, 0.75, -0.4), at(box(0.25, 0.6, 1, COR.sofa), -larg / 2 + 0.1, 0.55, 0), at(box(0.25, 0.6, 1, COR.sofa), larg / 2 - 0.1, 0.55, 0));
    s.rotation.y = girar;
    predio.add(at(s, x, 0, z));
  }

  const spot = (x, z, olhar, acao) => SPOTS.push({ x, z, olhar, acao });

  // ---------- cada andar ----------
  const MONTA = {
    cobertura(p) {
      estrutura(p, { corPiso: 0x1d2a2c, vidroFundo: true });
      CORR = 1.6;
      const tm = tela(telao.tex, 10.5, 3.5, -3.2, 1.95, -D / 2 + 0.2, { alvo: 'mural' });
      tm.userData.alvo = 'mural';
      // tapete dourado e a mesa do Head (você)
      predio.add(at(box(7, 0.02, 4.2, 0xf5c542, { emissive: 0xf5c542, ei: 0.05, rough: 1, cast: false }), -3.4, 0.09, -5.2));
      const head = new THREE.Group();
      head.add(at(box(3, 0.1, 1.2, 0x3a3320, { metal: 0.5, rough: 0.4 }), 0, 0.8, 0));
      head.add(at(box(3, 0.04, 1.22, 0xf5c542, { emissive: 0xf5c542, ei: 0.5 }), 0, 0.86, 0));
      for (const sx of [-1.4, 1.4]) head.add(at(box(0.1, 0.78, 1.1, 0x2a2516), sx, 0.39, 0));
      for (const sx of [-0.7, 0.7]) {
        const tH = new THREE.MeshStandardMaterial({ map: telaMon('#f5c542'), emissive: 0xffffff, emissiveIntensity: 0.6 });
        tH.emissiveMap = tH.map;
        const mon = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.6), tH);
        mon.position.set(sx, 1.3, -0.3);
        head.add(mon, at(box(1.18, 0.68, 0.04, 0x111111), sx, 1.3, -0.33));
      }
      // a Caixa do Head: a bandeja dourada das ideias que esperam você
      head.add(at(box(0.5, 0.18, 0.36, 0xf5c542, { emissive: 0xf5c542, ei: 0.35, metal: 0.6 }), 1.1, 0.97, 0.25));
      const tronoMat = { emissive: 0xf5c542, ei: 0.15 };
      head.add(at(box(0.9, 0.12, 0.8, 0x2f2a1b, tronoMat), 0, 0.5, 0.95), at(box(0.9, 1.25, 0.12, 0x2f2a1b, tronoMat), 0, 1.1, 1.32));
      head.position.set(-3.4, 0, -5.4);
      head.rotation.y = Math.PI;
      predio.add(head);
      // diretoria: estrategista, quant e coach ao lado da sua mesa
      bancada(5.2, 1.4, 'Diretoria', 0xb8c4c8, { chave: 'diretoria' });
      // sala de estar: sofá, poltronas e mesa de centro
      sofa(-8.6, 4.6, 0);
      predio.add(at(box(1.8, 0.35, 0.9, COR.madeira), -8.6, 0.2, 6));
      sofa(-3.6, 6, -Math.PI / 2, 1.6);
      for (const [x, z] of [[-12, -7.6], [-12, 7.6], [0.6, -7.6], [11.6, 7.4], [11.8, 2]]) planta(x, z, 1.15);
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshStandardMaterial({ map: logoTex(), transparent: true, emissive: 0x38bfd1, emissiveIntensity: 0.25 }));
      logo.rotation.y = Math.PI / 2;
      predio.add(at(logo, -W / 2 + 0.16, 2, 0.5));
      spot(-9.4, 4.7, Math.PI, 'sentado');
      spot(-7.8, 4.7, Math.PI, 'sentado');
    },
    operacoes(p) {
      estrutura(p);
      CORR = 2.9;
      bancada(-8.6, -1.6, 'Scalpers', 0x9b7bff, { cols: 3, chave: 'scalpers' });
      bancada(-0.6, -1.6, 'Daytraders', 0x38bfd1, { cols: 3, chave: 'daytraders' });
      bancada(7.4, -1.6, 'Holders', 0x3ccf91, { cols: 3, chave: 'holders' });
      // o mesmo telão do Head na parede da esquerda e quadros de gráfico
      tela(telao.tex, 7.2, 2.4, -W / 2 + 0.2, 1.9, -4.2, { girar: Math.PI / 2, alvo: 'mural' });
      for (let i = 0; i < 3; i++) {
        const q = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), new THREE.MeshStandardMaterial({ map: telaMonitor(['#3ccf91', '#f0727a', '#38bfd1'][i], i * 3), emissive: 0xffffff, emissiveIntensity: 0.25 }));
        q.rotation.y = Math.PI / 2;
        predio.add(at(q, -W / 2 + 0.16, 1.9, 1.6 + i * 1.8));
      }
      for (let i = 0; i < 5; i++) tela(telaMon(i % 2 ? '#38bfd1' : '#3ccf91'), 2.2, 1.25, -9 + i * 3.2, 2.1, -D / 2 + 0.2);
      // bebedouro, impressora e plantas
      predio.add(at(box(0.5, 1.2, 0.5, 0xd8e2e5), 4.2, 0.6, 7.6), at(box(0.36, 0.4, 0.36, 0x7cc7d6, { emissive: 0x38bfd1, ei: 0.2 }), 4.2, 1.4, 7.6));
      predio.add(at(box(1, 0.8, 0.7, 0x2b373c), -4, 0.4, 7.6));
      for (const [x, z] of [[-12.2, 7.6], [-6.4, 7.6], [1, 7.6], [11.8, 7.6], [11.8, 3.2]]) planta(x, z);
      spot(4.2, 6.8, 0, 'cafe');
    },
    research(p) {
      estrutura(p);
      CORR = 2.6;
      bancada(-7.6, -1.8, 'Análise', 0xe2ad4f, { chave: 'research' });
      // mesa de debate: o altista de um lado, o baixista do outro
      const md = new THREE.Group();
      md.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.1, 28), new THREE.MeshStandardMaterial({ color: 0x3a464b, roughness: 0.5 })), 0, 0.8, 0));
      md.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.76, 12), new THREE.MeshStandardMaterial({ color: 0x1d272b })), 0, 0.39, 0));
      md.add(at(box(1.3, 0.02, 0.12, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.6 }), -0.7, 0.86, 0), at(box(1.3, 0.02, 0.12, 0xf0727a, { emissive: 0xf0727a, ei: 0.6 }), 0.7, 0.86, 0));
      for (const sx of [-1, 1]) md.add(at(box(0.6, 0.6, 0.6, sx < 0 ? 0x1e5b45 : 0x5b1e24), sx * 2.2, 0.3, 0));
      predio.add(at(md, 3.2, 0, -1.6));
      BANC.debate = { nome: 'Debate', cor: 0xe2ad4f, assentos: [{ x: 3.2 - 2.2, z: -1.6, olhar: Math.PI / 2 }, { x: 3.2 + 2.2, z: -1.6, olhar: -Math.PI / 2 }], centro: new THREE.Vector3(3.2, 0, -1.6) };
      tagsBancDef.push({ classe: 'debate', nome: 'Debate altista x baixista', pos: new THREE.Vector3(3.2, 0.12, 0.6) });
      tela(debateTx.tex, 7.4, 3.7, 2.8, 1.95, -D / 2 + 0.2, { alvo: 'debate' });
      // biblioteca: os livros que o cérebro estuda
      const est = new THREE.Group();
      const cores = [0x9b7bff, 0x38bfd1, 0x3ccf91, 0xe2ad4f, 0xf0727a, 0xe2ecef];
      for (let s = 0; s < 4; s++) {
        est.add(at(box(0.5, 0.06, 5.6, COR.madeira), 0, 0.3 + s * 0.7, 0));
        for (let b = 0; b < 16; b++) est.add(at(box(0.32, 0.42 + ((b * 7 + s) % 3) * 0.08, 0.22, cores[(b + s) % cores.length]), 0, 0.55 + s * 0.7, -2.5 + b * 0.33));
      }
      est.add(at(box(0.5, 2.9, 0.08, COR.madeira), 0, 1.45, -2.85), at(box(0.5, 2.9, 0.08, COR.madeira), 0, 1.45, 2.85));
      predio.add(at(est, -W / 2 + 0.5, 0, 4.6));
      for (let i = 0; i < 2; i++) tela(telaMon('#fcd34d'), 2, 1.2, -9.6 + i * 2.6, 2.1, -D / 2 + 0.2);
      for (const [x, z] of [[-1.6, 7.6], [11.8, 7.6], [11.8, 2.4], [6, 7.6]]) planta(x, z);
      sofa(3.4, 6.4, Math.PI, 2.6);
      spot(-11, 4.4, Math.PI / 2, 'em pe');
    },
    risco(p) {
      estrutura(p);
      CORR = 2.6;
      bancada(-7.4, -1.8, 'Risco e Controle', 0xf0727a, { chave: 'risco' });
      tela(riscoTx.tex, 7.4, 3.7, 1.6, 1.95, -D / 2 + 0.2, { alvo: 'risco' });
      // cofre do compliance
      const cofre = new THREE.Group();
      cofre.add(at(box(2.4, 2.6, 1.4, 0x3d4a50, { metal: 0.7, rough: 0.3 }), 0, 1.3, 0));
      const porta = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 32), new THREE.MeshStandardMaterial({ color: 0x8a989d, metalness: 0.85, roughness: 0.25 }));
      porta.rotation.x = Math.PI / 2;
      cofre.add(at(porta, 0, 1.35, 0.76));
      for (let i = 0; i < 4; i++) {
        const raio = box(0.07, 0.75, 0.07, 0xd8e2e5, { metal: 0.9 });
        raio.rotation.z = (Math.PI / 4) * i;
        cofre.add(at(raio, 0, 1.35, 0.86));
      }
      predio.add(at(cofre, 6.2, 0, 4.6));
      tagsBancDef.push({ classe: 'cofre', nome: 'Cofre · conta real bloqueada', pos: new THREE.Vector3(6.2, 0.12, 6.2) });
      // racks de servidores e a luz de alarme (pisca quando a mesa para)
      for (let i = 0; i < 4; i++) {
        predio.add(at(box(0.9, 2.2, 0.7, COR.rack, { metal: 0.4 }), -W / 2 + 0.6, 1.1, 2.6 + i * 1.1));
        for (let j = 0; j < 6; j++) predio.add(at(box(0.02, 0.05, 0.5, j % 3 ? 0x3ccf91 : 0x38bfd1, { emissive: j % 3 ? 0x3ccf91 : 0x38bfd1, ei: 1.2 }), -W / 2 + 1.06, 0.4 + j * 0.3, 2.6 + i * 1.1));
      }
      alarme = at(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), new THREE.MeshStandardMaterial({ color: 0x5a1e22, emissive: 0xf0727a, emissiveIntensity: 0.2 })), 6.4, 3.1, -D / 2 + 0.35);
      predio.add(alarme);
      for (const [x, z] of [[-1.6, 7.6], [11.8, 7.6], [11.8, 1]]) planta(x, z);
    },
    lounge(p) {
      estrutura(p, { corPiso: COR.pisoLounge });
      CORR = 0.4;
      sofa(-7.6, -6.4, 0);
      tela(tv.tex, 3.6, 2, -7.6, 1.95, -D / 2 + 0.2);
      sofa(-2.6, -6.4, 0, 2.6);
      const sin = new THREE.Group();
      sin.add(at(box(2.6, 0.12, 1.4, COR.sinuca), 0, 0.82, 0), at(box(2.8, 0.14, 1.6, COR.madeira), 0, 0.72, 0));
      for (const [x, z] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]]) sin.add(at(box(0.14, 0.66, 0.14, COR.madeira), x, 0.33, z));
      for (let i = 0; i < 6; i++) sin.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: [0xffffff, 0xf0727a, 0xe2ad4f, 0x38bfd1, 0x3ccf91, 0x111111][i] })), -0.6 + (i % 3) * 0.3, 0.93, -0.2 + Math.floor(i / 3) * 0.4));
      predio.add(at(sin, -8, 0, 2.2));
      const pp = new THREE.Group();
      pp.add(at(box(2.4, 0.08, 1.3, COR.pingue), 0, 0.76, 0), at(box(0.02, 0.16, 1.3, 0xffffff), 0, 0.88, 0));
      for (const [x, z] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) pp.add(at(box(0.08, 0.72, 0.08, 0x223038), x, 0.36, z));
      predio.add(at(pp, -1.2, 0, 3));
      const bar = new THREE.Group();
      bar.add(at(box(3.6, 1, 0.8, COR.bar), 0, 0.5, 0), at(box(3.7, 0.08, 0.9, 0x56676d), 0, 1.04, 0));
      for (let i = 0; i < 5; i++) bar.add(at(box(0.16, 0.14, 0.16, 0xe2ecef), -1.4 + i * 0.7, 1.15, 0));
      predio.add(at(bar, 5.2, 0, 7));
      for (const x of [-1, 0.2, 1.4]) predio.add(at(box(0.36, 0.7, 0.36, 0x2b373c), 5.2 + x, 0.35, 6.1));
      // cápsulas de descanso (o descanso de 10 a 20 min da dopamina)
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Group();
        c.add(at(box(1.2, 1.1, 2.4, 0xd8e2e5, { rough: 0.4 }), 0, 0.55, 0), at(box(1, 0.8, 0.05, 0x38bfd1, { emissive: 0x38bfd1, ei: 0.25 }), 0, 0.6, 1.21));
        predio.add(at(c, 5 + i * 1.6, 0, -1.6));
      }
      // pufes
      for (const [x, z, c] of [[0.8, -2.2, 0x9b7bff], [2.2, -1.4, 0xe2ad4f], [1.2, -0.6, 0x3ccf91]]) predio.add(at(box(0.8, 0.45, 0.8, c), x, 0.23, z));
      for (const [x, z] of [[-12, -7.6], [-12, 7.6], [11.8, 2.4], [2, 7.6], [11.8, 7.6]]) planta(x, z);
      spot(-8.6, -6.2, 0, 'sentado'); spot(-7.6, -6.2, 0, 'sentado'); spot(-6.6, -6.2, 0, 'sentado');
      spot(-3.2, -6.2, 0, 'sentado'); spot(-2, -6.2, 0, 'sentado');
      spot(-10, 2.2, Math.PI / 2, 'sinuca'); spot(-6, 3.2, -Math.PI / 2, 'sinuca');
      spot(-2.9, 3, Math.PI / 2, 'pingue'); spot(0.5, 3, -Math.PI / 2, 'pingue');
      spot(4, 6.1, Math.PI, 'cafe'); spot(5.2, 6.1, Math.PI, 'cafe'); spot(6.4, 6.1, Math.PI, 'cafe');
      spot(5, -0.1, Math.PI, 'sentado'); spot(6.6, -0.1, Math.PI, 'sentado'); spot(8.2, -0.1, Math.PI, 'sentado');
      spot(0.8, -1.5, 0.4, 'sentado'); spot(2.2, -0.7, -0.6, 'sentado'); spot(1.2, 0.1, 2.6, 'sentado');
      spot(-4.4, 0.6, 0.6, 'em pe'); spot(9.6, 4.4, -0.8, 'em pe'); spot(-10.6, 6.2, 2.4, 'em pe'); spot(2.6, 5.6, 3, 'em pe');
    },
    recepcao(p) {
      estrutura(p, { corPiso: 0x22323a });
      CORR = 3.2;
      // balcão da recepção
      const bal = new THREE.Group();
      bal.add(at(box(5.6, 1.1, 0.9, 0x2b3a40), 0, 0.55, 0), at(box(5.8, 0.08, 1.1, 0xe2ecef, { rough: 0.3 }), 0, 1.13, 0));
      bal.add(at(box(5.6, 0.12, 0.04, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.9 }), 0, 0.9, 0.47));
      predio.add(at(bal, -2.2, 0, -3.6));
      const recep = criarRobo(new THREE.Color('#9fb0b5'));
      recep.position.set(-2.2, 0.07, -4.6);
      predio.add(recep);
      // catracas: daqui para cima, só quem trabalha
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Group();
        c.add(at(box(0.3, 1, 1.2, 0x5b6b70, { metal: 0.6, rough: 0.35 }), 0, 0.5, 0), at(box(0.32, 0.05, 1.22, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.8 }), 0, 1.02, 0));
        predio.add(at(c, 3.6 + i * 1.3, 0, -3.8));
      }
      // painel de chaves (liga/desliga de cada mercado e andar) e a tela de segurança
      tela(chavesTx.tex, 5.2, 3.25, -6.6, 1.85, -D / 2 + 0.2, { alvo: 'recepcao' });
      tela(segurancaTx.tex, 4.2, 2.1, -0.6, 2.05, -D / 2 + 0.2, { alvo: 'recepcao' });
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ map: logoTex(), transparent: true, emissive: 0x38bfd1, emissiveIntensity: 0.3 }));
      predio.add(at(logo, 4.3, 1.9, -D / 2 + 0.2));
      sofa(-6, 5.8, Math.PI, 3);
      sofa(1.6, 5.8, Math.PI, 3);
      predio.add(at(box(1.6, 0.3, 0.8, COR.madeira), -2.2, 0.15, 5.8));
      for (const [x, z] of [[-12, -7.6], [-12, 7.6], [5.6, 7.6], [11.8, 7.6], [11.8, 1.4], [-9.6, 5.8]]) planta(x, z, 1.1);
      tagsBancDef.push({ classe: 'recepcao', nome: 'Recepção · liga e desliga', pos: new THREE.Vector3(-2.2, 0.12, -2.4) });
      tagsBancDef.push({ classe: 'chaves', nome: 'Painel de chaves', pos: new THREE.Vector3(-6.6, 0.12, -7.2) });
    },
  };

  function montar(id) {
    limparPredio();
    const p = PISOS.find((x) => x.id === id);
    MONTA[id]({ ...p, corHex: new THREE.Color(p.cor).getHex() });
    const idx = PISOS.findIndex((x) => x.id === id);
    cidade.position.y = 21.5 - (PISOS.length - 1 - idx) * 4.2;
    glow.color.set(p.cor);
    refazerTags();
    for (const r of robos.values()) r.g.visible = r.piso === pisoAtual;
    desenharChavesTela();
  }

  // ---------- robôs ----------
  const robos = new Map(); // id -> { g, piso, destino, caminho }
  const ocupados = new Set();
  const lugarLivre = (lista, pref) => (pref != null && lista.includes(pref) && !ocupados.has(pref) ? pref : lista.find((k) => !ocupados.has(k)));

  // os lugares de cada andar não dependem do andar que está na tela (os robôs trabalham em todos)
  const LUGARES = {};
  function lugaresDe(pisoId) {
    if (LUGARES[pisoId]) return LUGARES[pisoId];
    const salvo = { BANC, SPOTS, CORR, clicaveis, tagsBancDef, portas, alavancas, alarme, predio };
    // monta numa cena descartável só para ler as posições
    BANC = {};
    SPOTS = [];
    clicaveis = [];
    tagsBancDef = [];
    predio = new THREE.Group();
    const p = PISOS.find((x) => x.id === pisoId);
    MONTA[pisoId]({ ...p, corHex: new THREE.Color(p.cor).getHex() });
    LUGARES[pisoId] = { BANC, SPOTS, CORR };
    predio.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    ({ BANC, SPOTS, CORR, clicaveis, tagsBancDef, portas, alavancas, alarme, predio } = salvo);
    return LUGARES[pisoId];
  }

  function destinoDe(r) {
    const piso = pisoDo(r);
    const L = lugaresDe(piso);
    if (piso !== 'lounge') {
      const ordem = [r.bancada, ...Object.keys(L.BANC).filter((k) => k !== r.bancada)];
      for (const b of ordem) {
        const B = L.BANC[b];
        if (!B) continue;
        const chaves = B.assentos.map((_, i) => `${piso}:${b}:${i}`);
        const k = lugarLivre(chaves, r.assento);
        if (k) {
          const a = B.assentos[+k.split(':')[2]];
          return { piso, chave: k, x: a.x, z: a.z, olhar: a.olhar, acao: 'digitando' };
        }
      }
    }
    const Lg = lugaresDe('lounge');
    const chaves = Lg.SPOTS.map((_, i) => `lounge:s:${i}`);
    const k = lugarLivre(chaves, r.spot) || chaves[robos.size % chaves.length];
    const s = Lg.SPOTS[+k.split(':')[2]];
    return { piso: 'lounge', chave: k, ...s };
  }

  function caminhoAte(r, dest, corr) {
    const p = r.g.position;
    return [{ x: p.x, z: corr }, { x: dest.x, z: corr }, { x: dest.x, z: dest.z }];
  }

  function atualizarAgentes(lista) {
    const vistos = new Set();
    for (const a of lista) {
      vistos.add(a.id);
      let r = robos.get(a.id);
      const novo = !r;
      if (!r) {
        const g = criarRobo(new THREE.Color(a.cor));
        g.traverse((o) => (o.userData.agenteId = a.id));
        mundo.add(g);
        r = { id: a.id, g, caminho: [], fase: Math.random() * 6, piso: null };
        robos.set(a.id, r);
      }
      r.g.userData.corpoMat.color.set(a.cor);
      r.g.userData.visor.emissive.set(a.real ? 0xe2ad4f : a.desligado ? 0x56676d : 0x38bfd1);
      const mudou = r.status !== a.status || r.bancada !== a.bancada;
      r.status = a.status;
      r.bancada = a.bancada;
      r.label = a.label;
      if (mudou || !r.destino) {
        if (r.destino?.chave) ocupados.delete(r.destino.chave);
        r.destino = destinoDe(r);
        ocupados.add(r.destino.chave);
        if (r.destino.piso === 'lounge') r.spot = r.destino.chave;
        else r.assento = r.destino.chave;
        if (novo || reduzirMovimento) {
          r.piso = r.destino.piso;
          r.g.position.set(r.destino.x, 0.07, r.destino.z);
          r.caminho = [];
        } else if (r.piso === r.destino.piso) {
          r.caminho = caminhoAte(r, r.destino, lugaresDe(r.piso).CORR);
        } else {
          // vai até o elevador, troca de andar e sai do elevador no andar certo
          const corr = lugaresDe(r.piso).CORR;
          r.caminho = [{ x: r.g.position.x, z: corr }, { x: LADO, z: corr }, { x: LADO, z: EV.z }, { x: EV.x, z: EV.z, elevador: true }];
        }
        r.g.visible = r.piso === pisoAtual;
      }
    }
    for (const [id, r] of robos) {
      if (vistos.has(id)) continue;
      if (r.destino?.chave) ocupados.delete(r.destino.chave);
      mundo.remove(r.g);
      robos.delete(id);
    }
  }

  // quantos estão em cada andar (para o painel do elevador)
  function contagem() {
    const c = Object.fromEntries(PISOS.map((p) => [p.id, 0]));
    for (const r of robos.values()) c[r.destino?.piso || r.piso || 'operacoes']++;
    return c;
  }

  // ---------- telas ----------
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


  function desenharDebate(d) {
    const { ctx, cv, tex } = debateTx;
    ctx.fillStyle = '#04181d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#7d939a';
    ctx.font = '600 30px Archivo, system-ui, sans-serif';
    ctx.fillText(d ? `DEBATE · ${d.symbol}` : 'DEBATE ALTISTA X BAIXISTA', 36, 54);
    if (!d) {
      ctx.font = '500 30px Archivo, system-ui, sans-serif';
      ctx.fillText('Esperando a próxima vela fechada.', 36, 260);
      tex.needsUpdate = true;
      return;
    }
    const lado = (x, nome, cor, v, args) => {
      ctx.fillStyle = cor;
      ctx.font = '700 40px Archivo, system-ui, sans-serif';
      ctx.fillText(nome, x, 112);
      ctx.font = '700 96px Archivo, system-ui, sans-serif';
      ctx.fillText(String(v), x, 210);
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(x, 230, 440, 16);
      ctx.fillStyle = cor;
      ctx.fillRect(x, 230, 4.4 * v, 16);
      ctx.fillStyle = '#c5d3d7';
      ctx.font = '500 24px Archivo, system-ui, sans-serif';
      (args || []).slice(0, 4).forEach((a, i) => ctx.fillText(`• ${String(a.texto).slice(0, 34)}`, x, 290 + i * 40));
    };
    lado(36, 'ALTISTA', '#3ccf91', d.altista.conviccao, d.altista.args);
    lado(548, 'BAIXISTA', '#f0727a', d.baixista.conviccao, d.baixista.args);
    ctx.fillStyle = '#e2ecef';
    ctx.font = '700 28px Archivo, system-ui, sans-serif';
    ctx.fillText(d.vencedor === 'empate' ? 'Empate: o estrategista decide' : `Vence o ${d.vencedor}`, 36, 490);
    tex.needsUpdate = true;
  }

  let mesaParada = false;
  function desenharRisco(r) {
    const { ctx, cv, tex } = riscoTx;
    mesaParada = Boolean(r?.parada);
    ctx.fillStyle = '#04181d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#7d939a';
    ctx.font = '600 30px Archivo, system-ui, sans-serif';
    ctx.fillText(`RISCO · ${r?.titulo || ''}`.toUpperCase(), 36, 54);
    ctx.fillStyle = mesaParada ? '#f0727a' : '#3ccf91';
    ctx.font = '700 60px Archivo, system-ui, sans-serif';
    ctx.fillText(mesaParada ? 'MESA PARADA' : 'MESA LIBERADA', 36, 130);
    const barra = (y, nome, v, lim, txt) => {
      ctx.fillStyle = '#a3b5bb';
      ctx.font = '600 26px Archivo, system-ui, sans-serif';
      ctx.fillText(nome, 36, y);
      ctx.fillStyle = '#e2ecef';
      ctx.textAlign = 'right';
      ctx.fillText(txt, 988, y);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(36, y + 14, 952, 18);
      const f = Math.max(0, Math.min(1, v / (lim || 1)));
      ctx.fillStyle = f >= 1 ? '#f0727a' : f >= 0.66 ? '#e2ad4f' : '#3ccf91';
      ctx.fillRect(36, y + 14, 952 * f, 18);
    };
    if (r) {
      barra(200, 'Perda do dia x limite de 3%', r.perdaPct, 3, `${r.perdaPct.toFixed(2).replace('.', ',')}% de 3%`);
      barra(290, 'Posições abertas no mercado', r.posicoes, 4, `${r.posicoes} de 4`);
      barra(380, 'Vetos hoje (risco e compliance)', r.vetos, Math.max(4, r.vetos), String(r.vetos));
      ctx.fillStyle = '#7d939a';
      ctx.font = '500 24px Archivo, system-ui, sans-serif';
      ctx.fillText('Dinheiro real: bloqueado até a graduação e a sua dupla confirmação.', 36, 480);
    }
    tex.needsUpdate = true;
  }

  let chaves = { itens: [], tudo: true, modo24h: false, real: false };
  function desenharChavesTela() {
    const { ctx, cv, tex } = chavesTx;
    ctx.fillStyle = '#04181d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#7d939a';
    ctx.font = '600 32px Archivo, system-ui, sans-serif';
    ctx.fillText('PAINEL DE CHAVES', 40, 60);
    ctx.fillStyle = chaves.tudo ? '#3ccf91' : '#f0727a';
    ctx.font = '700 44px Archivo, system-ui, sans-serif';
    ctx.fillText(chaves.tudo ? 'ESCRITÓRIO LIGADO' : 'TUDO DESLIGADO', 40, 118);
    chaves.itens.slice(0, 10).forEach((it, i) => {
      const col = i % 2;
      const lin = Math.floor(i / 2);
      const x = 40 + col * 490;
      const y = 170 + lin * 90;
      ctx.fillStyle = 'rgba(15,44,54,.9)';
      ctx.fillRect(x, y, 460, 74);
      ctx.fillStyle = it.ligado ? '#3ccf91' : '#56676d';
      ctx.beginPath();
      ctx.roundRect(x + 18, y + 18, 76, 38, 19);
      ctx.fill();
      ctx.fillStyle = '#e2ecef';
      ctx.beginPath();
      ctx.arc(it.ligado ? x + 75 : x + 37, y + 37, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = it.ligado ? '#e2ecef' : '#7d939a';
      ctx.font = '600 28px Archivo, system-ui, sans-serif';
      ctx.fillText(it.nome, x + 114, y + 47);
    });
    tex.needsUpdate = true;
    const s = segurancaTx;
    s.ctx.fillStyle = '#04181d';
    s.ctx.fillRect(0, 0, s.cv.width, s.cv.height);
    const linha = (y, k, v, ok) => {
      s.ctx.fillStyle = '#a3b5bb';
      s.ctx.font = '600 26px Archivo, system-ui, sans-serif';
      s.ctx.fillText(k, 30, y);
      s.ctx.fillStyle = ok ? '#3ccf91' : '#f0727a';
      s.ctx.font = '700 28px Archivo, system-ui, sans-serif';
      s.ctx.fillText(v, 400, y);
    };
    s.ctx.fillStyle = '#7d939a';
    s.ctx.font = '600 28px Archivo, system-ui, sans-serif';
    s.ctx.fillText('SEGURANÇA', 30, 50);
    linha(120, 'Conta', 'DEMO', true);
    linha(180, 'Dinheiro real', 'BLOQUEADO', true);
    linha(240, 'Ordens em corretora', 'NUNCA ENVIADAS', true);
    linha(300, 'Turno 24 h', chaves.modo24h ? 'LIGADO' : 'SÓ COM A PÁGINA', chaves.modo24h);
    s.tex.needsUpdate = true;
  }
  function setChaves(c) {
    chaves = { ...chaves, ...c };
    desenharChavesTela();
  }

  // ---------- câmera, zoom e arraste ----------
  function ajustar() {
    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    renderer.setSize(w, h, false);
    const aspecto = w / h;
    zoomBase = aspecto > 1.4 ? 11.2 : aspecto > 1 ? 13.4 : 17;
    const meia = zoomBase / zoom;
    camera.left = -meia * aspecto;
    camera.right = meia * aspecto;
    camera.top = meia;
    camera.bottom = -meia;
    camera.updateProjectionMatrix();
    posCam();
  }
  function posCam() {
    camera.position.copy(alvoCam).addScaledVector(CAM_DIR, 80);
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
    const rc = el.getBoundingClientRect();
    mouse.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const alvos = [...[...robos.values()].filter((x) => x.g.visible).map((x) => x.g), ...clicaveis];
    const hit = ray.intersectObjects(alvos, true)[0];
    if (!hit) return null;
    let o = hit.object;
    while (o && !o.userData.agenteId && !o.userData.alvo) o = o.parent;
    return o?.userData.agenteId ? { tipo: 'agente', id: o.userData.agenteId } : o?.userData.alvo ? { tipo: o.userData.alvo } : null;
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
  camada.appendChild(tagHead);
  const posHead = new THREE.Vector3(-3.4, 0.12, -3.6);
  let tagsBanc = [];
  function refazerTags() {
    for (const t of tagsBanc) t.d.remove();
    tagsBanc = tagsBancDef.map((t) => {
      const d = document.createElement('span');
      d.className = `esc-tag-banc banc-${t.classe}`;
      d.textContent = t.nome;
      camada.appendChild(d);
      return { d, pos: t.pos };
    });
  }
  const tagsAg = new Map();
  let headPendentes = 0;
  const v3 = new THREE.Vector3();
  function projetar(pos, d) {
    v3.copy(pos);
    v3.y += mundo.position.y;
    v3.project(camera);
    const px = ((v3.x + 1) / 2) * el.clientWidth;
    const py = ((1 - v3.y) / 2) * el.clientHeight;
    const vis = v3.z < 1 && px > 0 && px < el.clientWidth && py > 24 && py < el.clientHeight - 84 && Math.abs(mundo.position.y) < 0.5;
    d.style.display = vis ? '' : 'none';
    if (vis) d.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)`;
  }
  function atualizarRotulos() {
    for (const t of tagsBanc) projetar(t.pos, t.d);
    if (pisoAtual === 'cobertura') {
      projetar(posHead, tagHead);
      tagHead.textContent = headPendentes ? `Head da Mesa · você · ${headPendentes} esperando` : 'Head da Mesa · você';
    } else tagHead.style.display = 'none';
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
      if (!r.g.visible) {
        d.style.display = 'none';
        continue;
      }
      v3.copy(r.g.position).setY(2.05);
      projetar(v3, d);
    }
    for (const [id, d] of tagsAg) if (!robos.has(id)) {
      d.remove();
      tagsAg.delete(id);
    }
  }

  // ---------- elevador entre andares ----------
  let viagem = null; // { para, fase: 'saindo'|'chegando', t, dir }
  function irPara(id) {
    if (!PISOS.some((p) => p.id === id) || (id === pisoAtual && !viagem)) return;
    const de = PISOS.findIndex((p) => p.id === pisoAtual);
    const para = PISOS.findIndex((p) => p.id === id);
    if (reduzirMovimento) {
      pisoAtual = id;
      montar(id);
      onPiso?.(id);
      return;
    }
    viagem = { para: id, fase: 'saindo', t: 0, dir: para < de ? -1 : 1 }; // subir: o andar atual desce da tela
  }

  // ---------- animação ----------
  let rodando = true;
  let ultimo = performance.now();
  let tvT = 0;
  let faixaX = 0;
  let pulso = 0;
  function animar(agora) {
    if (!rodando) return;
    requestAnimationFrame(animar);
    if (document.hidden) return;
    const dt = Math.min(0.25, (agora - ultimo) / 1000);
    ultimo = agora;
    if (viagem) {
      viagem.t += dt / 0.38;
      const e = Math.min(1, viagem.t);
      const ease = e * e * (3 - 2 * e);
      if (viagem.fase === 'saindo') {
        mundo.position.y = viagem.dir * 9 * ease;
        if (e >= 1) {
          pisoAtual = viagem.para;
          montar(pisoAtual);
          onPiso?.(pisoAtual);
          Object.assign(viagem, { fase: 'chegando', t: 0 });
          mundo.position.y = -viagem.dir * 9;
        }
      } else {
        mundo.position.y = -viagem.dir * 9 * (1 - ease);
        if (e >= 1) {
          mundo.position.y = 0;
          viagem = null;
        }
      }
    }
    let perto = false;
    for (const r of robos.values()) {
      const u = r.g.userData;
      r.fase += dt * 8;
      const alvo = r.caminho[0];
      if (alvo && !reduzirMovimento) {
        const dx = alvo.x - r.g.position.x;
        const dz = alvo.z - r.g.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) {
          r.caminho.shift();
          if (alvo.elevador) {
            // entrou no elevador: sai no andar de destino
            r.piso = r.destino.piso;
            r.g.position.set(EV.x, 0.07, EV.z);
            const corr = lugaresDe(r.piso).CORR;
            r.caminho = [{ x: LADO, z: EV.z }, { x: LADO, z: corr }, ...caminhoAte({ g: { position: { x: LADO } } }, r.destino, corr).slice(1)];
            r.g.visible = r.piso === pisoAtual;
          }
        } else {
          const v = Math.min(dist, dt * 2.4);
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
        const sentado = d.acao === 'digitando' || d.acao === 'sentado';
        u.pernaE.rotation.x = sentado ? -1.45 : 0;
        u.pernaD.rotation.x = sentado ? -1.45 : 0;
        r.g.position.y = sentado ? -0.08 : 0.07;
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
      if (r.g.visible && Math.hypot(r.g.position.x - EV.x, r.g.position.z - EV.z) < 1.6) perto = true;
      u.visor.emissiveIntensity = hoverId === r.id ? 2.6 : 1.4;
    }
    if (portas) {
      portas.aberta += ((perto ? 1 : 0) - portas.aberta) * Math.min(1, dt * 5);
      portas.pe.position.x = EV.x - 0.48 - portas.aberta * 0.8;
      portas.pd.position.x = EV.x + 0.48 + portas.aberta * 0.8;
      portas.luz.material.emissiveIntensity = 0.3 + portas.aberta * 1.4;
    }
    pulso += dt;
    if (alarme) alarme.material.emissiveIntensity = mesaParada ? 0.6 + Math.abs(Math.sin(pulso * 4)) * 2.4 : 0.2;
    if (!reduzirMovimento) {
      tvT += dt * 1000;
      if (Math.floor(tvT / 100) !== Math.floor((tvT - dt * 1000) / 100)) desenharTv(tvT);
      faixaX += dt * 0.025;
      faixa.tex.offset.x = faixaX % 1;
    }
    atualizarRotulos();
    renderer.render(scene, camera);
  }
  montar(pisoAtual);
  ajustar();
  desenharTv(0);
  desenharDebate(null);
  desenharRisco(null);
  requestAnimationFrame(animar);

  return {
    atualizarAgentes,
    setHeadPendentes: (n) => (headPendentes = n),
    desenharTelao,
    desenharFaixa,
    desenharDebate,
    desenharRisco,
    setChaves,
    irPara,
    piso: () => pisoAtual,
    contagem,
    zoomMais: () => setZoom(zoom * 1.2),
    zoomMenos: () => setZoom(zoom / 1.2),
    resetar: () => {
      alvoCam.copy(CENTRO);
      setZoom(1);
    },
    focar(id) {
      const r = robos.get(id);
      if (!r) return;
      const ir = r.destino?.piso || r.piso;
      if (ir && ir !== pisoAtual) irPara(ir);
      const d = r.destino || r.g.position;
      alvoCam.set(d.x, 0, d.z);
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
    _debug: { scene, robos, faixaTexto: () => faixaTexto, mundo, ocupados },
  };
}
