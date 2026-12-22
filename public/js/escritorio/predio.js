// O edifício do escritório: um andar por função (usado pela cena 3D e pela página, sem carregar o Three.js).
// De cima para baixo: a sua sala, a mesa de operações, o research, o risco, o lounge e a recepção no térreo.
export const PREDIO = 'predio'; // o prédio inteiro na tela, antes de escolher um andar

export const PISOS = [
  {
    id: 'cobertura',
    num: '5',
    nome: 'Cobertura',
    titulo: 'Sala do Head',
    desc: 'Sua mesa, o telão, a Caixa e a diretoria (estrategista, quant e coach).',
    cor: '#f5c542',
  },
  {
    id: 'operacoes',
    num: '4',
    nome: '4º andar',
    titulo: 'Mesa de Operações',
    desc: 'Os traders de cada mercado: scalpers, daytraders e holders.',
    cor: '#38bfd1',
  },
  {
    id: 'research',
    num: '3',
    nome: '3º andar',
    titulo: 'Research',
    desc: 'Notícias, personalidades, técnico, macro e a mesa de debate altista x baixista.',
    cor: '#e2ad4f',
  },
  {
    id: 'risco',
    num: '2',
    nome: '2º andar',
    titulo: 'Risco e Controle',
    desc: 'Gestor de risco, compliance e controller. Aqui uma ideia pode ser vetada.',
    cor: '#f0727a',
  },
  {
    id: 'lounge',
    num: '1',
    nome: '1º andar',
    titulo: 'Lounge',
    desc: 'Quem ganhou descanso (dopamina) relaxa aqui: sinuca, pingue-pongue, café e cápsulas.',
    cor: '#c08a5a',
  },
  {
    id: 'recepcao',
    num: 'T',
    nome: 'Térreo',
    titulo: 'Recepção',
    desc: 'Liga e desliga cada mercado e cada andar. A segurança fica aqui embaixo, longe da mesa.',
    cor: '#3ccf91',
  },
];

const AREA_PISO = {
  diretoria: 'cobertura',
  scalpers: 'operacoes',
  daytraders: 'operacoes',
  holders: 'operacoes',
  research: 'research',
  debate: 'research',
  risco: 'risco',
};
export const pisoDaArea = (area) => AREA_PISO[area] || 'operacoes';
export const pisoDo = (a) => (a.status === 'operando' ? pisoDaArea(a.bancada) : 'lounge');
