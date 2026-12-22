// O edifício do Escritório em 3D (Three.js, câmera ortográfica isométrica), em blocos no visual do newpurotrader.
// Um andar por função: a Sala do Head no topo, a mesa de operações, o research, o risco, o lounge e a recepção no térreo.
// Primeiro aparece o prédio inteiro (exterior.js); quem usa escolhe um andar e entra nele.
// Pessoa trabalhando = sentada na mesa dela, com o computador ligado; em descanso = pega o elevador até o lounge.
import * as THREE from '../../../vendor/three.module.min.js';
import { D, canvasTex, at, telaMonitor, box, COR, W, logoTex, criarPessoa } from './pecas.js';
import { ALTURA_ANDAR, alturaDo, montarExterior } from './exterior.js';
import {
  pintarOperacao,
  pintarPlaca,
  pintarTelao,
  pintarFaixa,
  pintarTv,
  pintarDebate,
  pintarRisco,
  pintarChaves,
  pintarSeguranca,
} from './telas.js';
import { PISOS, PREDIO, pisoDo } from '../predio.js';

const EV = { x: 9.4, z: -D / 2 + 1.1 }; // porta do elevador, no fundo à direita, em todos os andares
const LADO = 12.4; // corredor da direita, livre em todos os andares: liga o elevador ao corredor central

export function criarCena(container, { onSelect, onMenu, onPiso, reduzirMovimento = false, pisoInicial = PREDIO } = {}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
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
  const CENTRO_ANDAR = new THREE.Vector3(0.2, 0, -1.4);
  const CENTRO_PREDIO = new THREE.Vector3(0, (ALTURA_ANDAR * PISOS.length) / 2 - 0.4, 0);
  const alvoCam = CENTRO_ANDAR.clone();
  const CAM_ANDAR = new THREE.Vector3(1, 0.95, 1).normalize();
  const CAM_PREDIO = new THREE.Vector3(1, 0.56, 1).normalize(); // mais baixa: dá para ver as pessoas pelo vidro
  let zoomBase = 1;
  let zoom = 1;

  scene.add(new THREE.HemisphereLight(0xe6f6fa, 0x3a4a50, 1.5));
  const sol = new THREE.DirectionalLight(0xfff4e2, 1.9);
  sol.position.set(14, 22, 10);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.bias = -0.0005;
  scene.add(sol);
  const glow = new THREE.PointLight(0x38bfd1, 18, 14, 2);
  glow.position.set(-4, 4, -6);
  scene.add(glow);
  // no prédio inteiro a sombra cobre uma área bem maior que a de um andar
  function ajustarSol(predioTodo) {
    const m = predioTodo ? 34 : 18;
    Object.assign(sol.shadow.camera, { left: -m, right: m, top: predioTodo ? 34 : 14, bottom: predioTodo ? -34 : -14, near: 1, far: 130 });
    sol.position.set(14, 22, 10).multiplyScalar(predioTodo ? 2.4 : 1);
    sol.shadow.camera.updateProjectionMatrix();
    glow.visible = !predioTodo;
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
  const tvs = Array.from({ length: 5 }, () => ({ ...canvasTex(640, 360), op: null })); // uma operação por TV (tela/teloes.js)
  const placas = new Map();
  function placaTex(p) {
    if (!placas.has(p.id)) {
      const t = canvasTex(512, 160);
      pintarPlaca(t, p);
      placas.set(p.id, t.tex);
    }
    return placas.get(p.id);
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

  // ---------- mundo = andar (ou prédio inteiro) + pessoas; o elevador move os dois juntos ----------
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
  let pisoAtual = PISOS.some((p) => p.id === pisoInicial) ? pisoInicial : PREDIO;
  let fachadas = []; // no prédio inteiro: um item por andar, para acender o que está sob o mouse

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
    fachadas = [];
  }

  function planta(x, z, s = 1) {
    const p = new THREE.Group();
    p.add(
      at(box(0.5, 0.45, 0.5, COR.vaso), 0, 0.23, 0),
      at(box(0.42, 0.7, 0.42, COR.planta, { emissive: COR.planta, ei: 0.12 }), 0, 0.8, 0),
      at(box(0.3, 0.4, 0.3, COR.planta), 0.1, 1.25, 0.05),
    );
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
    const grade = new THREE.GridHelper(W, 26, 0x43575f, 0x43575f);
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
      predio.add(
        at(box(W, paredeAlta, 0.25, corParede), 0, paredeAlta / 2, -D / 2),
        at(box(0.25, paredeAlta, D, corParede), -W / 2, paredeAlta / 2, 0),
      );
    }
    const frisoMat = { emissive: p.corHex, ei: 0.9 };
    predio.add(
      at(box(W, 0.08, 0.3, p.corHex, frisoMat), 0, paredeAlta + 0.02, -D / 2),
      at(box(0.3, 0.08, D, p.corHex, frisoMat), -W / 2, paredeAlta + 0.02, 0),
    );
    const vidroMat = new THREE.MeshStandardMaterial({ color: 0x8fd8e6, transparent: true, opacity: 0.08, roughness: 0.1 });
    predio.add(
      at(new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.04), vidroMat), 0, 0.5, D / 2),
      at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, D), vidroMat), W / 2, 0.5, 0),
    );
    predio.add(
      at(box(W, 0.06, 0.08, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), 0, 0.98, D / 2),
      at(box(0.08, 0.06, D, COR.trilho, { emissive: COR.trilho, ei: 0.8 }), W / 2, 0.98, 0),
    );
    for (let x = -W / 2; x <= W / 2; x += 2.6) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), x, 0.5, D / 2));
    for (let z = -D / 2; z <= D / 2; z += 2.4) predio.add(at(box(0.07, 0.95, 0.07, 0x2a3a40), W / 2, 0.5, z));
    // faixa de cotações no alto da parede do fundo (menos na recepção)
    if (p.id !== 'recepcao')
      predio.add(
        at(
          new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, 0.36), new THREE.MeshBasicMaterial({ map: faixa.tex, toneMapped: false })),
          0,
          paredeAlta - 0.22,
          -D / 2 + 0.15,
        ),
      );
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

  // TV i na parede do fundo; clicar abre o computador de quem está nela
  function tvOperacao(i, x) {
    tela(tvs[i].tex, 3.7, 2.08, x, 1.8, -D / 2 + 0.2, { alvo: 'tv' }).userData.tv = i;
  }

  function bancada(cx, cz, nome, cor, { cols = 2, chave }) {
    const assentos = [];
    const grupo = new THREE.Group();
    grupo.position.set(cx, 0, cz);
    predio.add(grupo);
    const tapete = new THREE.Color(cor).lerp(new THREE.Color(COR.piso), 0.72);
    grupo.add(at(box(cols * 2.4 + 0.6, 0.02, 4.6, tapete, { rough: 1, cast: false }), 0, 0.09, 0));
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
        // clicar na mesa abre o computador de quem senta nela
        mesa.userData.alvo = 'computador';
        mesa.userData.lugar = `:${chave}:${assentos.length}`;
        clicaveis.push(mesa);
        const cad = new THREE.Group();
        cad.add(
          at(box(0.55, 0.08, 0.55, COR.cadeira), 0, 0.48, 0),
          at(box(0.55, 0.6, 0.08, COR.cadeira), 0, 0.8, 0.27 * virado),
          at(box(0.06, 0.44, 0.06, 0x101719), 0, 0.22, 0),
        );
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
    s.add(
      at(box(larg, 0.45, 1, COR.sofa), 0, 0.3, 0),
      at(box(larg, 0.6, 0.25, COR.sofa), 0, 0.75, -0.4),
      at(box(0.25, 0.6, 1, COR.sofa), -larg / 2 + 0.1, 0.55, 0),
      at(box(0.25, 0.6, 1, COR.sofa), larg / 2 - 0.1, 0.55, 0),
    );
    s.rotation.y = girar;
    predio.add(at(s, x, 0, z));
  }

  const spot = (x, z, olhar, acao) => SPOTS.push({ x, z, olhar, acao });

  // ---------- cada andar ----------
  const MONTA = {
    cobertura(p) {
      estrutura(p, { corPiso: 0x4a4436, vidroFundo: true });
      CORR = 1.6;
      const tm = tela(telao.tex, 10.5, 3.5, -3.2, 1.95, -D / 2 + 0.2, { alvo: 'mural' });
      tm.userData.alvo = 'mural';
      tvOperacao(0, 4.9);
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
      for (const [x, z] of [
        [-12, -7.6],
        [-12, 7.6],
        [0.6, -7.6],
        [11.6, 7.4],
        [11.8, 2],
      ])
        planta(x, z, 1.15);
      const logo = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 2.2),
        new THREE.MeshStandardMaterial({ map: logoTex(), transparent: true, emissive: 0x38bfd1, emissiveIntensity: 0.25 }),
      );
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
        const q = new THREE.Mesh(
          new THREE.PlaneGeometry(1.3, 1.6),
          new THREE.MeshStandardMaterial({
            map: telaMonitor(['#3ccf91', '#f0727a', '#38bfd1'][i], i * 3),
            emissive: 0xffffff,
            emissiveIntensity: 0.25,
          }),
        );
        q.rotation.y = Math.PI / 2;
        predio.add(at(q, -W / 2 + 0.16, 1.9, 1.6 + i * 1.8));
      }
      for (let i = 0; i < 5; i++) tvOperacao(i, -10.7 + i * 4.15);
      // bebedouro, impressora e plantas
      predio.add(
        at(box(0.5, 1.2, 0.5, 0xd8e2e5), 4.2, 0.6, 7.6),
        at(box(0.36, 0.4, 0.36, 0x7cc7d6, { emissive: 0x38bfd1, ei: 0.2 }), 4.2, 1.4, 7.6),
      );
      predio.add(at(box(1, 0.8, 0.7, 0x2b373c), -4, 0.4, 7.6));
      for (const [x, z] of [
        [-12.2, 7.6],
        [-6.4, 7.6],
        [1, 7.6],
        [11.8, 7.6],
        [11.8, 3.2],
      ])
        planta(x, z);
      spot(4.2, 6.8, 0, 'cafe');
    },
    research(p) {
      estrutura(p);
      CORR = 2.6;
      bancada(-7.6, -1.8, 'Análise', 0xe2ad4f, { chave: 'research' });
      // mesa de debate: o altista de um lado, o baixista do outro
      const md = new THREE.Group();
      md.add(
        at(
          new THREE.Mesh(
            new THREE.CylinderGeometry(1.5, 1.5, 0.1, 28),
            new THREE.MeshStandardMaterial({ color: 0x3a464b, roughness: 0.5 }),
          ),
          0,
          0.8,
          0,
        ),
      );
      md.add(
        at(
          new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.76, 12), new THREE.MeshStandardMaterial({ color: 0x1d272b })),
          0,
          0.39,
          0,
        ),
      );
      md.add(
        at(box(1.3, 0.02, 0.12, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.6 }), -0.7, 0.86, 0),
        at(box(1.3, 0.02, 0.12, 0xf0727a, { emissive: 0xf0727a, ei: 0.6 }), 0.7, 0.86, 0),
      );
      for (const sx of [-1, 1]) md.add(at(box(0.6, 0.6, 0.6, sx < 0 ? 0x1e5b45 : 0x5b1e24), sx * 2.2, 0.3, 0));
      predio.add(at(md, 3.2, 0, -1.6));
      BANC.debate = {
        nome: 'Debate',
        cor: 0xe2ad4f,
        assentos: [
          { x: 3.2 - 2.2, z: -1.6, olhar: Math.PI / 2 },
          { x: 3.2 + 2.2, z: -1.6, olhar: -Math.PI / 2 },
        ],
        centro: new THREE.Vector3(3.2, 0, -1.6),
      };
      tagsBancDef.push({ classe: 'debate', nome: 'Debate altista x baixista', pos: new THREE.Vector3(3.2, 0.12, 0.6) });
      tela(debateTx.tex, 7.4, 3.7, 2.8, 1.95, -D / 2 + 0.2, { alvo: 'debate' });
      // biblioteca: os livros que o cérebro estuda
      const est = new THREE.Group();
      const cores = [0x9b7bff, 0x38bfd1, 0x3ccf91, 0xe2ad4f, 0xf0727a, 0xe2ecef];
      for (let s = 0; s < 4; s++) {
        est.add(at(box(0.5, 0.06, 5.6, COR.madeira), 0, 0.3 + s * 0.7, 0));
        for (let b = 0; b < 16; b++)
          est.add(at(box(0.32, 0.42 + ((b * 7 + s) % 3) * 0.08, 0.22, cores[(b + s) % cores.length]), 0, 0.55 + s * 0.7, -2.5 + b * 0.33));
      }
      est.add(at(box(0.5, 2.9, 0.08, COR.madeira), 0, 1.45, -2.85), at(box(0.5, 2.9, 0.08, COR.madeira), 0, 1.45, 2.85));
      predio.add(at(est, -W / 2 + 0.5, 0, 4.6));
      tvOperacao(0, -10.8);
      tvOperacao(1, -6.7);
      est.userData.alvo = 'estudo'; // clicar na estante abre os estudos da equipe
      clicaveis.push(est);
      tagsBancDef.push({ classe: 'estudo', nome: 'Estudos da equipe', pos: new THREE.Vector3(-W / 2 + 1.6, 0.12, 7.4) });
      for (const [x, z] of [
        [-1.6, 7.6],
        [11.8, 7.6],
        [11.8, 2.4],
        [6, 7.6],
      ])
        planta(x, z);
      sofa(3.4, 6.4, Math.PI, 2.6);
      spot(-11, 4.4, Math.PI / 2, 'em pe');
    },
    risco(p) {
      estrutura(p);
      CORR = 2.6;
      bancada(-7.4, -1.8, 'Risco e Controle', 0xf0727a, { chave: 'risco' });
      tela(riscoTx.tex, 7.4, 3.7, 1.6, 1.95, -D / 2 + 0.2, { alvo: 'risco' });
      tvOperacao(0, -10.8);
      tvOperacao(1, -6.7);
      // cofre do compliance
      const cofre = new THREE.Group();
      cofre.add(at(box(2.4, 2.6, 1.4, 0x3d4a50, { metal: 0.7, rough: 0.3 }), 0, 1.3, 0));
      const porta = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.85, 0.16, 32),
        new THREE.MeshStandardMaterial({ color: 0x8a989d, metalness: 0.85, roughness: 0.25 }),
      );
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
        for (let j = 0; j < 6; j++)
          predio.add(
            at(
              box(0.02, 0.05, 0.5, j % 3 ? 0x3ccf91 : 0x38bfd1, { emissive: j % 3 ? 0x3ccf91 : 0x38bfd1, ei: 1.2 }),
              -W / 2 + 1.06,
              0.4 + j * 0.3,
              2.6 + i * 1.1,
            ),
          );
      }
      alarme = at(
        new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 16, 10),
          new THREE.MeshStandardMaterial({ color: 0x5a1e22, emissive: 0xf0727a, emissiveIntensity: 0.2 }),
        ),
        6.4,
        3.1,
        -D / 2 + 0.35,
      );
      predio.add(alarme);
      for (const [x, z] of [
        [-1.6, 7.6],
        [11.8, 7.6],
        [11.8, 1],
      ])
        planta(x, z);
    },
    lounge(p) {
      estrutura(p, { corPiso: COR.pisoLounge });
      CORR = 0.4;
      sofa(-7.6, -6.4, 0);
      tela(tv.tex, 3.6, 2, -7.6, 1.95, -D / 2 + 0.2);
      tvOperacao(0, -2.6);
      tvOperacao(1, 1.8);
      sofa(-2.6, -6.4, 0, 2.6);
      const sin = new THREE.Group();
      sin.add(at(box(2.6, 0.12, 1.4, COR.sinuca), 0, 0.82, 0), at(box(2.8, 0.14, 1.6, COR.madeira), 0, 0.72, 0));
      for (const [x, z] of [
        [-1.2, -0.6],
        [1.2, -0.6],
        [-1.2, 0.6],
        [1.2, 0.6],
      ])
        sin.add(at(box(0.14, 0.66, 0.14, COR.madeira), x, 0.33, z));
      for (let i = 0; i < 6; i++)
        sin.add(
          at(
            new THREE.Mesh(
              new THREE.SphereGeometry(0.06, 10, 8),
              new THREE.MeshStandardMaterial({ color: [0xffffff, 0xf0727a, 0xe2ad4f, 0x38bfd1, 0x3ccf91, 0x111111][i] }),
            ),
            -0.6 + (i % 3) * 0.3,
            0.93,
            -0.2 + Math.floor(i / 3) * 0.4,
          ),
        );
      predio.add(at(sin, -8, 0, 2.2));
      const pp = new THREE.Group();
      pp.add(at(box(2.4, 0.08, 1.3, COR.pingue), 0, 0.76, 0), at(box(0.02, 0.16, 1.3, 0xffffff), 0, 0.88, 0));
      for (const [x, z] of [
        [-1, -0.5],
        [1, -0.5],
        [-1, 0.5],
        [1, 0.5],
      ])
        pp.add(at(box(0.08, 0.72, 0.08, 0x223038), x, 0.36, z));
      predio.add(at(pp, -1.2, 0, 3));
      const bar = new THREE.Group();
      bar.add(at(box(3.6, 1, 0.8, COR.bar), 0, 0.5, 0), at(box(3.7, 0.08, 0.9, 0x56676d), 0, 1.04, 0));
      for (let i = 0; i < 5; i++) bar.add(at(box(0.16, 0.14, 0.16, 0xe2ecef), -1.4 + i * 0.7, 1.15, 0));
      predio.add(at(bar, 5.2, 0, 7));
      for (const x of [-1, 0.2, 1.4]) predio.add(at(box(0.36, 0.7, 0.36, 0x2b373c), 5.2 + x, 0.35, 6.1));
      // cápsulas de descanso (o descanso de 10 a 20 min da dopamina)
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Group();
        c.add(
          at(box(1.2, 1.1, 2.4, 0xd8e2e5, { rough: 0.4 }), 0, 0.55, 0),
          at(box(1, 0.8, 0.05, 0x38bfd1, { emissive: 0x38bfd1, ei: 0.25 }), 0, 0.6, 1.21),
        );
        predio.add(at(c, 5 + i * 1.6, 0, -1.6));
      }
      // pufes
      for (const [x, z, c] of [
        [0.8, -2.2, 0x9b7bff],
        [2.2, -1.4, 0xe2ad4f],
        [1.2, -0.6, 0x3ccf91],
      ])
        predio.add(at(box(0.8, 0.45, 0.8, c), x, 0.23, z));
      for (const [x, z] of [
        [-12, -7.6],
        [-12, 7.6],
        [11.8, 2.4],
        [2, 7.6],
        [11.8, 7.6],
      ])
        planta(x, z);
      spot(-8.6, -6.2, 0, 'sentado');
      spot(-7.6, -6.2, 0, 'sentado');
      spot(-6.6, -6.2, 0, 'sentado');
      spot(-3.2, -6.2, 0, 'sentado');
      spot(-2, -6.2, 0, 'sentado');
      spot(-10, 2.2, Math.PI / 2, 'sinuca');
      spot(-6, 3.2, -Math.PI / 2, 'sinuca');
      spot(-2.9, 3, Math.PI / 2, 'pingue');
      spot(0.5, 3, -Math.PI / 2, 'pingue');
      spot(4, 6.1, Math.PI, 'cafe');
      spot(5.2, 6.1, Math.PI, 'cafe');
      spot(6.4, 6.1, Math.PI, 'cafe');
      spot(5, -0.1, Math.PI, 'sentado');
      spot(6.6, -0.1, Math.PI, 'sentado');
      spot(8.2, -0.1, Math.PI, 'sentado');
      spot(0.8, -1.5, 0.4, 'sentado');
      spot(2.2, -0.7, -0.6, 'sentado');
      spot(1.2, 0.1, 2.6, 'sentado');
      spot(-4.4, 0.6, 0.6, 'em pe');
      spot(9.6, 4.4, -0.8, 'em pe');
      spot(-10.6, 6.2, 2.4, 'em pe');
      spot(2.6, 5.6, 3, 'em pe');
    },
    recepcao(p) {
      estrutura(p, { corPiso: 0x52666e });
      CORR = 3.2;
      // balcão da recepção
      const bal = new THREE.Group();
      bal.add(at(box(5.6, 1.1, 0.9, 0x2b3a40), 0, 0.55, 0), at(box(5.8, 0.08, 1.1, 0xe2ecef, { rough: 0.3 }), 0, 1.13, 0));
      bal.add(at(box(5.6, 0.12, 0.04, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.9 }), 0, 0.9, 0.47));
      predio.add(at(bal, -2.2, 0, -3.6));
      const recep = criarPessoa(new THREE.Color('#3ccf91'));
      recep.position.set(-2.2, 0.07, -4.6);
      predio.add(recep);
      // catracas: daqui para cima, só quem trabalha
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Group();
        c.add(
          at(box(0.3, 1, 1.2, 0x5b6b70, { metal: 0.6, rough: 0.35 }), 0, 0.5, 0),
          at(box(0.32, 0.05, 1.22, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.8 }), 0, 1.02, 0),
        );
        predio.add(at(c, 3.6 + i * 1.3, 0, -3.8));
      }
      // painel de chaves (liga/desliga de cada mercado e andar) e a tela de segurança
      tela(chavesTx.tex, 5.2, 3.25, -6.6, 1.85, -D / 2 + 0.2, { alvo: 'recepcao' });
      tela(segurancaTx.tex, 4.2, 2.1, -0.6, 2.05, -D / 2 + 0.2, { alvo: 'recepcao' });
      const logo = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshStandardMaterial({ map: logoTex(), transparent: true, emissive: 0x38bfd1, emissiveIntensity: 0.3 }),
      );
      predio.add(at(logo, 4.3, 1.9, -D / 2 + 0.2));
      sofa(-6, 5.8, Math.PI, 3);
      sofa(1.6, 5.8, Math.PI, 3);
      predio.add(at(box(1.6, 0.3, 0.8, COR.madeira), -2.2, 0.15, 5.8));
      for (const [x, z] of [
        [-12, -7.6],
        [-12, 7.6],
        [5.6, 7.6],
        [11.8, 7.6],
        [11.8, 1.4],
        [-9.6, 5.8],
      ])
        planta(x, z, 1.1);
      tagsBancDef.push({ classe: 'recepcao', nome: 'Recepção · liga e desliga', pos: new THREE.Vector3(-2.2, 0.12, -2.4) });
      tagsBancDef.push({ classe: 'chaves', nome: 'Painel de chaves', pos: new THREE.Vector3(-6.6, 0.12, -7.2) });
    },
  };

  function montar(id) {
    limparPredio();
    ajustarSol(id === PREDIO);
    if (id === PREDIO) {
      fachadas = montarExterior(predio, { logo: logoTex() });
      clicaveis = fachadas.map((f) => f.alvo);
      refazerTags();
      mostrarPessoas();
      return;
    }
    const p = PISOS.find((x) => x.id === id);
    MONTA[id]({ ...p, corHex: new THREE.Color(p.cor).getHex() });
    glow.color.set(p.cor);
    refazerTags();
    mostrarPessoas();
    desenharChavesTela();
  }

  // ---------- pessoas ----------
  // no prédio inteiro todo mundo aparece, cada um no próprio andar; dentro de um andar, só quem está nele
  const noTela = (r) => r.piso === pisoAtual;

  const mostrarPessoas = () => {
    for (const r of pessoas.values()) r.g.visible = noTela(r);
    for (const f of fachadas)
      f.ocupar(
        f.id === 'recepcao'
          ? [{ id: 'recepcao', cor: 0x3ccf91 }]
          : [...pessoas].filter(([, r]) => r.piso === f.id).map(([id, r]) => ({ id, cor: r.cor })),
      );
  };
  const pessoas = new Map(); // id -> { g, piso, destino, caminho }
  const ocupados = new Set();
  const lugarLivre = (lista, pref) =>
    pref != null && lista.includes(pref) && !ocupados.has(pref) ? pref : lista.find((k) => !ocupados.has(k));

  // os lugares de cada andar não dependem do andar que está na tela (as pessoas trabalham em todos)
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
    const k = lugarLivre(chaves, r.spot) || chaves[pessoas.size % chaves.length];
    const s = Lg.SPOTS[+k.split(':')[2]];
    return { piso: 'lounge', chave: k, ...s };
  }

  function caminhoAte(r, dest, corr) {
    const p = r.g.position;
    return [
      { x: p.x, z: corr },
      { x: dest.x, z: corr },
      { x: dest.x, z: dest.z },
    ];
  }

  function atualizarAgentes(lista) {
    const vistos = new Set();
    for (const a of lista) {
      vistos.add(a.id);
      let r = pessoas.get(a.id);
      const novo = !r;
      if (!r) {
        const g = criarPessoa(new THREE.Color(a.cor), a.id);
        g.traverse((o) => (o.userData.agenteId = a.id));
        mundo.add(g);
        r = { id: a.id, g, caminho: [], fase: Math.random() * 6, piso: null };
        pessoas.set(a.id, r);
      }
      r.g.userData.camisa.color.set(a.cor);
      r.g.userData.cracha.emissive.set(a.real ? 0xe2ad4f : a.desligado ? 0x56676d : 0x38bfd1);
      const mudou = r.status !== a.status || r.bancada !== a.bancada;
      r.status = a.status;
      r.bancada = a.bancada;
      r.label = a.label;
      r.cor = a.cor;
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
          r.caminho = [
            { x: r.g.position.x, z: corr },
            { x: LADO, z: corr },
            { x: LADO, z: EV.z },
            { x: EV.x, z: EV.z, elevador: true },
          ];
        }
      }
    }
    for (const [id, r] of pessoas) {
      if (vistos.has(id)) continue;
      if (r.destino?.chave) ocupados.delete(r.destino.chave);
      mundo.remove(r.g);
      pessoas.delete(id);
    }
    mostrarPessoas();
  }

  // quantos estão em cada andar (para o painel do elevador)
  function contagem() {
    const c = Object.fromEntries(PISOS.map((p) => [p.id, 0]));
    for (const r of pessoas.values()) c[r.destino?.piso || r.piso || 'operacoes']++;
    return c;
  }

  // ---------- telas (a pintura fica em telas.js) ----------
  let faixaTexto = '';
  let mesaParada = false;
  let chaves = { itens: [], tudo: true, modo24h: false, real: false };
  const desenharTelao = (d) => pintarTelao(telao, d);
  const pintarTvs = () => tvs.forEach((t) => pintarOperacao(t, t.op, Math.floor(pulso * 1.5) % 2 === 0));
  function desenharOperacoes(ops) {
    tvs.forEach((t, i) => (t.op = ops[i] || null));
    pintarTvs();
  }
  const desenharTv = (t) => pintarTv(tv, t);
  const desenharDebate = (d) => pintarDebate(debateTx, d);
  function desenharFaixa(itens) {
    pintarFaixa(faixa, itens);
    faixaTexto = itens.map((i) => i.nome).join();
  }
  function desenharRisco(r) {
    mesaParada = Boolean(r?.parada);
    pintarRisco(riscoTx, r);
  }
  function desenharChavesTela() {
    pintarChaves(chavesTx, chaves);
    pintarSeguranca(segurancaTx, chaves);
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
    zoomBase = pisoAtual === PREDIO ? Math.max(20, 18.5 / aspecto) : aspecto > 1.4 ? 11.2 : aspecto > 1 ? 13.4 : 17;
    const meia = zoomBase / zoom;
    camera.left = -meia * aspecto;
    camera.right = meia * aspecto;
    camera.top = meia;
    camera.bottom = -meia;
    camera.updateProjectionMatrix();
    posCam();
  }
  function posCam() {
    camera.position.copy(alvoCam).addScaledVector(pisoAtual === PREDIO ? CAM_PREDIO : CAM_ANDAR, 80);
    camera.lookAt(alvoCam);
  }
  const ro = new ResizeObserver(ajustar);
  ro.observe(container);

  function setZoom(z) {
    zoom = Math.min(3, Math.max(0.7, z));
    ajustar();
  }
  const el = renderer.domElement;
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1));
    },
    { passive: false },
  );
  let arraste = null;
  el.addEventListener('pointerdown', (e) => (arraste = { x: e.clientX, y: e.clientY, alvo: alvoCam.clone(), moveu: false }));
  window.addEventListener('pointerup', () => setTimeout(() => (arraste = null), 0));
  const direita = new THREE.Vector3(1, 0, -1).normalize();
  const frente = new THREE.Vector3(-1, 0, -1).normalize();
  el.addEventListener('pointermove', (e) => {
    if (arraste && e.buttons & 1) {
      const dx = e.clientX - arraste.x;
      const dy = e.clientY - arraste.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) arraste.moveu = true;
      const esc = (camera.right - camera.left) / el.clientWidth;
      alvoCam
        .copy(arraste.alvo)
        .addScaledVector(direita, -dx * esc)
        .addScaledVector(frente, -dy * esc * 1.4);
      if (pisoAtual === PREDIO) alvoCam.y = CENTRO_PREDIO.y;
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
  // quem senta na mesa (mesmo que agora esteja no lounge); senão, quem está nela neste momento
  function donoDaMesa(lugar) {
    const lista = [...pessoas.values()];
    return (lista.find((r) => r.destino?.chave?.endsWith(lugar)) || lista.find((r) => r.assento?.endsWith(lugar)))?.id || null;
  }
  function pick(e) {
    const rc = el.getBoundingClientRect();
    mouse.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const alvos = [...[...pessoas.values()].filter((x) => x.g.visible).map((x) => x.g), ...clicaveis];
    const hit = ray.intersectObjects(alvos, true)[0];
    if (!hit) return null;
    let o = hit.object;
    while (o && !o.userData.agenteId && !o.userData.alvo) o = o.parent;
    if (!o) return null;
    if (o.userData.agenteId)
      return pisoAtual === PREDIO
        ? { tipo: 'andar', id: pessoas.get(o.userData.agenteId).piso }
        : { tipo: 'agente', id: o.userData.agenteId };
    if (o.userData.alvo === 'andar') return { tipo: 'andar', id: o.userData.piso };
    if (o.userData.alvo === 'computador') {
      const dono = donoDaMesa(o.userData.lugar);
      return dono ? { tipo: 'computador', id: dono } : null;
    }
    if (o.userData.alvo === 'tv') {
      const { op } = tvs[o.userData.tv];
      return op ? { tipo: 'computador', id: op.id } : null;
    }
    return { tipo: o.userData.alvo };
  }
  function hover(e) {
    const p = pick(e);
    el.style.cursor = p ? 'pointer' : arraste?.moveu ? 'grabbing' : 'grab';
    hoverId = p?.tipo === 'agente' || p?.tipo === 'computador' ? p.id : null;
    acender(p?.tipo === 'andar' ? p.id : null);
  }
  function acender(id) {
    for (const f of fachadas) f.acender(f.id === id);
    for (const t of tagsPredio) t.d.classList.toggle('ativo', t.id === id);
  }
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!arraste?.moveu) onMenu?.(pick(e), e);
  });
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
  let tagsPredio = []; // uma placa por andar, com o prédio inteiro na tela
  let placasAndar = {}; // id -> { n, aviso }
  function refazerTags() {
    for (const t of [...tagsBanc, ...tagsPredio]) t.d.remove();
    tagsPredio = pisoAtual === PREDIO ? PISOS.map(placaDoAndar) : [];
    tagsBanc = tagsBancDef.map((t) => {
      const d = document.createElement('span');
      d.className = `esc-tag-banc banc-${t.classe}`;
      d.textContent = t.nome;
      camada.appendChild(d);
      return { d, pos: t.pos };
    });
  }
  function placaDoAndar(p) {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'esc-tag-andar';
    d.style.setProperty('--piso', p.cor);
    d.addEventListener('click', () => onSelect?.({ tipo: 'andar', id: p.id }));
    d.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      onMenu?.({ tipo: 'andar', id: p.id }, e);
    });
    d.addEventListener('pointerenter', () => acender(p.id));
    d.addEventListener('pointerleave', () => acender(null));
    d.addEventListener('focus', () => acender(p.id));
    camada.appendChild(d);
    const t = { d, id: p.id, p, pos: new THREE.Vector3(W / 2, alturaDo(p.id) + ALTURA_ANDAR / 2, -D / 2) };
    escreverPlaca(t);
    return t;
  }
  function escreverPlaca(t) {
    const x = placasAndar[t.id] || {};
    t.d.innerHTML = `<span class="num">${t.p.num}</span><span class="tt"><b>${t.p.titulo}</b><small>${x.aviso || (x.n == null ? '' : x.n === 1 ? '1 pessoa' : `${x.n} pessoas`)}</small></span>`;
    t.d.classList.toggle('alerta', Boolean(x.aviso));
    t.d.setAttribute('aria-label', `Entrar: ${t.p.titulo}, ${t.p.nome}. ${x.aviso || (x.n != null ? `${x.n} pessoas.` : '')}`);
  }
  function setPlacas(p) {
    if (JSON.stringify(p) === JSON.stringify(placasAndar)) return;
    placasAndar = p;
    tagsPredio.forEach(escreverPlaca);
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
  // as placas ficam à direita do prédio, na altura do andar (e nunca saem da tela)
  function projetarPlaca(t) {
    v3.copy(t.pos).project(camera);
    const px = Math.min(((v3.x + 1) / 2) * el.clientWidth + 14, el.clientWidth - t.d.offsetWidth - 10);
    t.d.style.transform = `translate(${px}px, ${((1 - v3.y) / 2) * el.clientHeight}px) translate(0, -50%)`;
  }
  function atualizarRotulos() {
    for (const t of tagsBanc) projetar(t.pos, t.d);
    for (const t of tagsPredio) projetarPlaca(t);
    if (pisoAtual === 'cobertura') {
      projetar(posHead, tagHead);
      tagHead.textContent = headPendentes ? `Head da Mesa · você · ${headPendentes} esperando` : 'Head da Mesa · você';
    } else tagHead.style.display = 'none';
    for (const [id, r] of pessoas) {
      let d = tagsAg.get(id);
      if (!d) {
        d = document.createElement('button');
        d.type = 'button';
        d.className = 'esc-tag-ag';
        d.addEventListener('click', () => onSelect?.({ tipo: 'agente', id }));
        d.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          onMenu?.({ tipo: 'agente', id }, e);
        });
        camada.appendChild(d);
        tagsAg.set(id, d);
      }
      const l = r.label || {};
      const html = `${l.nome ? `<span class="nm">${l.nome}</span>` : ''}${l.valor ? `<b class="${l.cls || (l.v >= 0 ? 'up' : 'down')}">${l.valor}</b>` : ''}`;
      if (d.dataset.html !== html) {
        d.innerHTML = html;
        d.dataset.html = html;
        d.setAttribute('aria-label', l.aria || l.nome || 'Agente');
      }
      d.classList.toggle('ativo', hoverId === id || r.status === 'operando');
      if (!r.g.visible || pisoAtual === PREDIO) {
        d.style.display = 'none';
        continue;
      }
      v3.copy(r.g.position).setY(2.3);
      projetar(v3, d);
    }
    for (const [id, d] of tagsAg)
      if (!pessoas.has(id)) {
        d.remove();
        tagsAg.delete(id);
      }
  }

  // ---------- elevador entre andares ----------
  let viagem = null; // { para, fase: 'saindo'|'chegando', t, dir }
  function trocar(id) {
    pisoAtual = id;
    montar(id);
    alvoCam.copy(centro());
    zoom = 1;
    ajustar();
    onPiso?.(id);
  }
  const centro = () => (pisoAtual === PREDIO ? CENTRO_PREDIO : CENTRO_ANDAR);
  function irPara(id) {
    if ((id !== PREDIO && !PISOS.some((p) => p.id === id)) || (id === pisoAtual && !viagem)) return;
    const de = PISOS.findIndex((p) => p.id === pisoAtual);
    const para = PISOS.findIndex((p) => p.id === id);
    if (reduzirMovimento) {
      trocar(id);
      return;
    }
    if (id === PREDIO || pisoAtual === PREDIO) {
      viagem = { para: id, fase: 'entrando', t: 0, de: { alvo: alvoCam.clone(), zoom } };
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
      if (viagem.fase === 'entrando') {
        // entrar: a câmera chega perto do andar escolhido; sair: ela se afasta até caber o prédio
        const entrando = viagem.para !== PREDIO;
        if (entrando) alvoCam.lerpVectors(viagem.de.alvo, v3.set(0, alturaDo(viagem.para) + 1, 0), ease);
        zoom = viagem.de.zoom * (entrando ? 1 + ease * 0.9 : 1 - ease * 0.45);
        ajustar();
        if (e >= 1) {
          const { para } = viagem;
          viagem = null;
          trocar(para);
        }
      } else if (viagem.fase === 'saindo') {
        mundo.position.y = viagem.dir * 9 * ease;
        if (e >= 1) {
          trocar(viagem.para);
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
    for (const r of pessoas.values()) {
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
            r.caminho = [
              { x: LADO, z: EV.z },
              { x: LADO, z: corr },
              ...caminhoAte({ g: { position: { x: LADO } } }, r.destino, corr).slice(1),
            ];
            mostrarPessoas();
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
        r.g.position.y = sentado ? -0.06 : 0.07;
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
      u.cracha.emissiveIntensity = hoverId === r.id ? 2.6 : 1.4;
    }
    if (portas) {
      portas.aberta += ((perto ? 1 : 0) - portas.aberta) * Math.min(1, dt * 5);
      portas.pe.position.x = EV.x - 0.48 - portas.aberta * 0.8;
      portas.pd.position.x = EV.x + 0.48 + portas.aberta * 0.8;
      portas.luz.material.emissiveIntensity = 0.3 + portas.aberta * 1.4;
    }
    // o ponto vermelho do "ao vivo" pisca
    if (!reduzirMovimento && pisoAtual !== PREDIO && Math.floor((pulso + dt) * 1.5) !== Math.floor(pulso * 1.5)) {
      pulso += dt;
      pintarTvs();
    } else pulso += dt;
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
  alvoCam.copy(centro());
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
    desenharOperacoes,
    setChaves,
    setPlacas,
    irPara,
    piso: () => pisoAtual,
    contagem,
    zoomMais: () => setZoom(zoom * 1.2),
    zoomMenos: () => setZoom(zoom / 1.2),
    resetar: () => {
      alvoCam.copy(centro());
      setZoom(1);
    },
    focar(id) {
      const r = pessoas.get(id);
      if (!r) return;
      const ir = r.destino?.piso || r.piso;
      if (pisoAtual === PREDIO) return; // com o prédio inteiro na tela, a câmera fica onde está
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
    _debug: { scene, pessoas, faixaTexto: () => faixaTexto, mundo, ocupados },
  };
}
