// Peças da cena 3D: cores, blocos, texturas em canvas e as pessoas que trabalham no prédio.
// O Three.js vem do próprio site (a CSP não permite CDN).
import * as THREE from '../../../vendor/three.module.min.js';

export const COR = {
  piso: 0x3a4d55,
  pisoLounge: 0x5a4636,
  parede: 0x4a626b,
  paredeTopo: 0x38bfd1,
  trilho: 0x38bfd1,
  mesa: 0x4a5a61,
  mesaTampo: 0xa9774f,
  monitor: 0x0a1418,
  cadeira: 0x34454d,
  vaso: 0xc9d3d6,
  planta: 0x3f9e6c,
  sofa: 0x52636c,
  sinuca: 0x1f8a63,
  pingue: 0x2a6fd6,
  madeira: 0x6b4f3a,
  bar: 0x2d3a40,
  rack: 0x0f1a1e,
};

export const W = 26; // largura do andar (x)
export const D = 17; // profundidade (z)

export function box(w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.85,
      metalness: opts.metal ?? 0.05,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.ei ?? 1,
    }),
  );
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  return m;
}

export function at(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

// ---------- texturas desenhadas em canvas ----------
export function canvasTex(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { cv, ctx: cv.getContext('2d'), tex };
}

export function telaMonitor(cor, seed) {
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

export function logoTex() {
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

// ---------- pessoas ----------
const PELES = [0xf2c9a5, 0xe0ac86, 0xc68a5f, 0x9a633f, 0x6d4329];
const CABELOS = [0x1c1512, 0x3a2418, 0x6b4226, 0xa8743a, 0x7c7f85];
const CALCAS = [0x26323c, 0x3a3f4a, 0x4a3d33, 0x2b2f3a];
const PENTEADOS = ['curto', 'longo', 'coque', 'topete', 'cacheado', 'raspado'];

// o mesmo id dá sempre a mesma aparência (a pessoa não muda de rosto ao recarregar a página)
function sorteio(semente) {
  let h = 2166136261;
  for (const c of String(semente)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (lista, desvio) => lista[((h >>> desvio) >>> 0) % lista.length];
}

/** Uma pessoa em blocos: a camisa leva a cor do funcionário; pele, cabelo, calça e óculos variam pela semente. */
export function criarPessoa(cor, semente = 'recepcao') {
  const g = new THREE.Group();
  const escolher = sorteio(semente);
  const mat = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
  const camisa = mat(cor, 0.75);
  const pele = mat(escolher(PELES, 3), 0.7);
  const cabelo = mat(escolher(CABELOS, 7), 0.9);
  const calca = mat(escolher(CALCAS, 11), 0.9);
  const sapato = mat(0x15191c, 0.6);
  const escuro = mat(0x1b1412, 0.5);
  const branco = mat(0xf1f5f6, 0.7);
  const cracha = new THREE.MeshStandardMaterial({ color: 0xe2ecef, emissive: 0x38bfd1, emissiveIntensity: 1.4 });
  const mk = (w, h, d, m) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.castShadow = true;
    return o;
  };
  const pivo = (x, y) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    return p;
  };

  // tronco: camisa, gola branca e o crachá (acende na cor da situação da pessoa)
  g.add(
    at(mk(0.46, 0.5, 0.27, camisa), 0, 0.77, 0),
    at(mk(0.18, 0.09, 0.02, branco), 0, 0.98, 0.14),
    at(mk(0.1, 0.12, 0.02, cracha), 0.12, 0.8, 0.145),
    at(mk(0.47, 0.06, 0.28, sapato), 0, 0.52, 0),
    at(mk(0.13, 0.08, 0.13, pele), 0, 1.05, 0),
  );

  // cabeça: rosto, olhos, sobrancelhas, orelhas e cabelo
  const cabeca = new THREE.Group();
  cabeca.position.set(0, 1.26, 0);
  cabeca.add(at(mk(0.34, 0.36, 0.33, pele), 0, 0, 0));
  for (const x of [-0.08, 0.08]) {
    cabeca.add(at(mk(0.05, 0.06, 0.02, escuro), x, 0.01, 0.17), at(mk(0.08, 0.02, 0.02, cabelo), x, 0.075, 0.17));
    cabeca.add(at(mk(0.03, 0.09, 0.08, pele), x > 0 ? 0.18 : -0.18, 0, 0));
  }
  cabeca.add(at(mk(0.05, 0.06, 0.04, pele), 0, -0.05, 0.18), at(mk(0.1, 0.02, 0.02, mat(0x9c4a3f)), 0, -0.115, 0.165));
  const penteado = escolher(PENTEADOS, 15);
  if (penteado !== 'raspado') {
    cabeca.add(at(mk(0.38, 0.1, 0.37, cabelo), 0, 0.19, -0.01), at(mk(0.38, 0.24, 0.08, cabelo), 0, 0.08, -0.16));
    if (penteado === 'longo') {
      cabeca.add(at(mk(0.4, 0.46, 0.1, cabelo), 0, -0.07, -0.17));
      for (const x of [-0.185, 0.185]) cabeca.add(at(mk(0.05, 0.38, 0.2, cabelo), x, -0.03, -0.07));
    } else if (penteado === 'coque') cabeca.add(at(mk(0.18, 0.17, 0.17, cabelo), 0, 0.27, -0.14));
    else if (penteado === 'topete') cabeca.add(at(mk(0.34, 0.1, 0.14, cabelo), 0.02, 0.26, 0.1));
    else if (penteado === 'cacheado')
      for (const [x, y, z] of [
        [-0.14, 0.25, 0.08],
        [0.12, 0.27, 0.06],
        [0, 0.28, -0.08],
        [-0.19, 0.12, -0.08],
        [0.19, 0.12, -0.08],
      ])
        cabeca.add(at(mk(0.16, 0.15, 0.17, cabelo), x, y, z));
  } else {
    cabeca.add(at(mk(0.35, 0.05, 0.34, cabelo), 0, 0.17, -0.01), at(mk(0.3, 0.1, 0.05, cabelo), 0, -0.15, 0.16)); // cabelo rente e barba
  }
  if (escolher([true, false, false], 19)) {
    for (const x of [-0.085, 0.085]) cabeca.add(at(mk(0.12, 0.09, 0.015, mat(0x223038, 0.3)), x, 0.01, 0.182));
    cabeca.add(at(mk(0.06, 0.015, 0.015, escuro), 0, 0.02, 0.185));
  }
  g.add(cabeca);

  // braços (manga na cor da camisa, mão na cor da pele) e pernas, presos no ombro e no quadril
  const braco = (x) => {
    const p = pivo(x, 0.99);
    p.add(at(mk(0.13, 0.3, 0.16, camisa), 0, -0.13, 0), at(mk(0.1, 0.16, 0.12, pele), 0, -0.35, 0));
    return p;
  };
  const perna = (x) => {
    const p = pivo(x, 0.5);
    p.add(at(mk(0.18, 0.42, 0.2, calca), 0, -0.21, 0), at(mk(0.18, 0.09, 0.28, sapato), 0, -0.45, 0.04));
    return p;
  };
  const [bracoE, bracoD, pernaE, pernaD] = [braco(-0.3), braco(0.3), perna(-0.12), perna(0.12)];
  g.add(bracoE, bracoD, pernaE, pernaD);
  g.scale.setScalar(1.3);
  g.userData = { camisa, cracha, bracoE, bracoD, pernaE, pernaD, cabeca };
  return g;
}
