// O prédio inteiro visto de fora: os seis andares empilhados, com fachada de vidro, no terreno do próprio escritório.
// Não há mais nada em volta: só o nosso prédio. Cada andar é clicável e leva para dentro dele.
import * as THREE from '../../../vendor/three.module.min.js';
import { PISOS } from '../predio.js';
import { at, box, COR, criarPessoa, D, W } from './pecas.js';

export const ALTURA_ANDAR = 3.9;

// altura do piso de um andar (o térreo fica no chão)
export function alturaDo(id) {
  const i = PISOS.findIndex((p) => p.id === id);
  return i < 0 ? 0 : (PISOS.length - 1 - i) * ALTURA_ANDAR;
}

// blocos iguais num desenho só (mesas, telas, pilares): o prédio inteiro cabe em poucas chamadas de vídeo
function repetir(grupo, [w, h, d], material, lugares) {
  if (!lugares.length) return;
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), material, lugares.length);
  const m = new THREE.Matrix4();
  lugares.forEach(([x, y, z], i) => inst.setMatrixAt(i, m.makeTranslation(x, y, z)));
  inst.castShadow = true;
  grupo.add(inst);
}

// Mesas encostadas no vidro: do lado de fora só dá para ver a faixa perto da fachada, então é ali que a equipe aparece.
// [x, z, giro]; giro = para onde a pessoa olha (as duas fachadas visíveis são +z e +x)
const JANELA = [
  ...[-10.6, -7.4, -4.2, -1, 2.2, 5.4, 8.6].map((x) => [x, D / 2 - 2.3, 0]),
  ...[5, 1.8, -1.4, -4.6].map((z) => [W / 2 - 2.3, z, Math.PI / 2]),
];
const ORDEM = [3, 8, 1, 5, 10, 2, 7, 0, 4, 9, 6]; // espalha as pessoas pelas duas fachadas

function moveis(g, p) {
  if (p.id === 'recepcao') return g.add(at(box(6, 1.1, 0.9, 0xe2ecef), -5, 0.55, 5.6), at(box(1, 0.7, 4, COR.sofa), W / 2 - 2, 0.4, 0));
  if (p.id === 'lounge') {
    g.add(at(box(3.6, 0.8, 1.9, COR.sinuca), -8, 0.5, D / 2 - 2), at(box(2.8, 0.8, 1.5, COR.pingue), -1, 0.5, D / 2 - 2));
    return g.add(at(box(1, 0.7, 4, COR.sofa), W / 2 - 1.6, 0.4, 2), at(box(1.4, 1.2, 3, COR.maquina), W / 2 - 1.6, 0.6, -4));
  }
  const madeira = new THREE.MeshStandardMaterial({ color: COR.mesaTampo, emissive: COR.mesaTampo, emissiveIntensity: 0.3, roughness: 0.8 });
  const tela = new THREE.MeshStandardMaterial({ color: 0x0a1418, emissive: new THREE.Color(p.cor), emissiveIntensity: 0.9 });
  for (const lado of [0, Math.PI / 2]) {
    const l = JANELA.filter((x) => x[2] === lado);
    const f = lado ? ([a, b, c]) => [c, b, a] : (d) => d;
    const pos = (x, z, frente, y, desvio) => (lado ? [x + frente, y, z + desvio] : [x + desvio, y, z + frente]);
    repetir(g, f([2, 0.78, 0.9]), madeira, l.map(([x, z]) => pos(x, z, 1, 0.42, 0))); // prettier-ignore
    repetir(g, f([0.62, 0.42, 0.06]), tela, l.map(([x, z]) => pos(x, z, 1.1, 1.02, 0.6))); // prettier-ignore
  }
}

/** Monta o prédio no grupo e devolve um item por andar: { id, alvo (área clicável), acender(ligado), ocupar(pessoas) }. */
export function montarExterior(grupo, { logo }) {
  // terreno: calçada, grama e a entrada
  grupo.add(
    at(box(W + 12, 0.4, D + 12, 0x1d3a34, { rough: 1 }), 0, -0.75, 0),
    at(box(W + 6, 0.3, D + 6, 0x33454b, { rough: 1 }), 0, -0.5, 0),
    at(box(6, 0.06, 6, 0x55686e, { rough: 1 }), 3, -0.33, D / 2 + 3),
  );
  for (const [x, z] of [
    [-13, 11.5],
    [-7, 11.5],
    [-1.5, 11.5],
    [8, 11.5],
    [13, 11.5],
    [16, 6],
    [16, 0],
    [16, -6],
  ])
    grupo.add(at(box(0.3, 1.1, 0.3, COR.madeira), x, 0.1, z), at(box(1.5, 1.7, 1.5, 0x2f8f6b, { rough: 1 }), x, 1.4, z));

  // luz de dentro acesa: parede e chão claros por conta própria, porque a laje de cima faz sombra
  const parede = new THREE.MeshStandardMaterial({ color: 0x7b8f96, emissive: 0xffd9a0, emissiveIntensity: 0.16, roughness: 0.9 });
  const pilar = new THREE.MeshStandardMaterial({ color: 0xaebdc2, roughness: 0.5, metalness: 0.3 });
  const andares = PISOS.map((p) => {
    const g = new THREE.Group();
    g.position.y = alturaDo(p.id);
    const cor = new THREE.Color(p.cor);
    const h = ALTURA_ANDAR;
    g.add(
      at(box(W + 0.8, 0.36, D + 0.8, 0xc3ced2, { rough: 0.6 }), 0, -0.18, 0),
      at(box(W, 0.05, D, 0x4d5c61, { emissive: 0xffe2b8, ei: 0.08 }), 0, 0.03, 0),
    );
    for (const [w, d, x, z] of [
      [W, 0.2, 0, -D / 2],
      [0.2, D, -W / 2, 0],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.36, d), parede);
      g.add(at(m, x, (h - 0.36) / 2, z));
    }
    // friso de luz na cor do andar, na borda da laje
    const friso = new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: 0.55 });
    g.add(
      at(new THREE.Mesh(new THREE.BoxGeometry(W + 0.84, 0.12, 0.04), friso), 0, -0.18, D / 2 + 0.42),
      at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, D + 0.84), friso), W / 2 + 0.42, -0.18, 0),
    );
    // vidro nas duas fachadas que aparecem
    const vidro = new THREE.MeshStandardMaterial({
      color: 0x9fe3ee,
      emissive: cor,
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.13,
      roughness: 0.1,
      depthWrite: false,
    });
    g.add(
      at(new THREE.Mesh(new THREE.BoxGeometry(W, h - 0.36, 0.05), vidro), 0, (h - 0.36) / 2, D / 2),
      at(new THREE.Mesh(new THREE.BoxGeometry(0.05, h - 0.36, D), vidro), W / 2, (h - 0.36) / 2, 0),
    );
    const pilares = [];
    for (let i = 0; i <= 8; i++) pilares.push([-W / 2 + (W / 8) * i, (h - 0.36) / 2, D / 2 + 0.04]);
    for (let i = 0; i < 5; i++) pilares.push([W / 2 + 0.04, (h - 0.36) / 2, -D / 2 + (D / 5) * i]);
    repetir(g, [0.14, h - 0.36, 0.14], pilar, pilares);
    moveis(g, p);
    let gente = [];
    let chaveGente = '';
    // área clicável invisível do tamanho do andar
    const alvo = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.8, h, D + 0.8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    alvo.userData = { alvo: 'andar', piso: p.id };
    g.add(at(alvo, 0, h / 2 - 0.2, 0));
    grupo.add(g);
    return {
      id: p.id,
      alvo,
      // quem está no andar aparece na janela; só refaz quando alguém entra ou sai
      ocupar(pessoas) {
        const chave = pessoas.map((x) => x.id).join();
        if (chave === chaveGente) return;
        chaveGente = chave;
        for (const b of gente) {
          g.remove(b);
          b.traverse((o) => {
            o.geometry?.dispose();
            o.material?.dispose();
          });
        }
        gente = pessoas.slice(0, JANELA.length).map(({ id, cor: camisa }, i) => {
          const [x, z, giro] = JANELA[ORDEM[i]];
          const b = criarPessoa(camisa, id);
          b.rotation.y = giro;
          g.add(at(b, x, 0, z));
          return b;
        });
      },
      acender(ligado) {
        friso.emissiveIntensity = ligado ? 2.2 : 0.55;
        vidro.emissiveIntensity = ligado ? 0.9 : 0.12;
        vidro.opacity = ligado ? 0.24 : 0.13;
      },
    };
  });

  // telhado com a marca, a casa de máquinas do elevador e a porta de entrada no térreo
  const topo = ALTURA_ANDAR * PISOS.length;
  grupo.add(at(box(W + 0.8, 0.36, D + 0.8, 0xc3ced2, { rough: 0.6 }), 0, topo - 0.18, 0), at(box(W, 0.05, D, 0x24363d), 0, topo + 0.02, 0));
  for (const [w, d, x, z] of [
    [W + 0.8, 0.2, 0, D / 2 + 0.3],
    [W + 0.8, 0.2, 0, -D / 2 - 0.3],
    [0.2, D + 0.8, W / 2 + 0.3, 0],
    [0.2, D + 0.8, -W / 2 - 0.3, 0],
  ])
    grupo.add(at(box(w, 0.6, d, 0x9fb0b5), x, topo + 0.3, z));
  grupo.add(at(box(4, 1.6, 3, 0x33454b), 9.4, topo + 0.8, -D / 2 + 2.2));
  const marca = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshStandardMaterial({ map: logo, transparent: true, emissive: 0xffffff, emissiveMap: logo, emissiveIntensity: 0.35 }),
  );
  marca.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
  grupo.add(at(marca, -2, topo + 0.06, 0.5));
  grupo.add(
    at(box(3.4, 2.7, 0.3, 0x3ccf91, { emissive: 0x3ccf91, ei: 0.25 }), 3, 1.35, D / 2 + 0.12),
    at(box(2.8, 2.4, 0.36, 0x0f2c36), 3, 1.2, D / 2 + 0.13),
    at(box(4.6, 0.2, 2, 0xe2ecef), 3, 2.9, D / 2 + 1),
  );
  return andares;
}
