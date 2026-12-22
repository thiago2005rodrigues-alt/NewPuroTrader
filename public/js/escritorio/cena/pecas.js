// Peças da cena 3D: cores, blocos, texturas em canvas e o robô.
// O Three.js vem do próprio site (a CSP não permite CDN).
import * as THREE from '../../../vendor/three.module.min.js';

export const COR = {
  piso: 0x1a2a30,
  pisoLounge: 0x5a4636,
  parede: 0x14232a,
  paredeTopo: 0x38bfd1,
  trilho: 0x38bfd1,
  mesa: 0x3b4a50,
  mesaTampo: 0x56676d,
  monitor: 0x0a1418,
  cadeira: 0x26343a,
  vaso: 0x2f3d42,
  planta: 0x5fe0c0,
  sofa: 0x3a4248,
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

// ---------- robô voxel ----------
export function criarRobo(cor) {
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
