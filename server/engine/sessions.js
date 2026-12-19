// Sessões de mercado calculadas no fuso local de cada praça (horário de verão tratado pelo Intl).

const SESSIONS = [
  { id: 'asia', nome: 'Ásia (Tóquio)', tz: 'Asia/Tokyo', abre: 9 * 60, fecha: 18 * 60 },
  { id: 'londres', nome: 'Londres', tz: 'Europe/London', abre: 8 * 60, fecha: 17 * 60 },
  { id: 'novayork', nome: 'Nova York', tz: 'America/New_York', abre: 8 * 60, fecha: 17 * 60 },
];

// Pregão à vista da Nasdaq/NYSE
const NYSE = { tz: 'America/New_York', abre: 9 * 60 + 30, fecha: 16 * 60 };

function localParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  return { weekday: parts.weekday, minutes: hour * 60 + Number(parts.minute) };
}

// Forex/ouro: fecha sexta 17:00 ET, reabre domingo 17:00 ET
export function forexOpen(date = new Date()) {
  const { weekday, minutes } = localParts(date, 'America/New_York');
  if (weekday === 'Sat') return false;
  if (weekday === 'Fri' && minutes >= 17 * 60) return false;
  if (weekday === 'Sun' && minutes < 17 * 60) return false;
  return true;
}

export function marketStatus(assetClass, date = new Date()) {
  const ny = localParts(date, NYSE.tz);
  const weekend = ny.weekday === 'Sat' || ny.weekday === 'Sun';
  const fx = forexOpen(date);

  const sessions = SESSIONS.map((s) => {
    const p = localParts(date, s.tz);
    const isWeekday = !['Sat', 'Sun'].includes(p.weekday);
    const ativa = fx && isWeekday && p.minutes >= s.abre && p.minutes < s.fecha;
    const minAteAbrir = isWeekday && p.minutes < s.abre ? s.abre - p.minutes : null;
    const minAteFechar = ativa ? s.fecha - p.minutes : null;
    return { id: s.id, nome: s.nome, ativa, minAteAbrir, minAteFechar };
  });

  const ativas = sessions.filter((s) => s.ativa).map((s) => s.id);
  const overlapLondresNY = ativas.includes('londres') && ativas.includes('novayork');

  let aberto;
  if (assetClass === 'crypto') aberto = true;
  else if (assetClass === 'index') aberto = !weekend && ny.minutes >= NYSE.abre && ny.minutes < NYSE.fecha;
  else aberto = fx;

  const eventos = [];
  if (!weekend) {
    if (ny.minutes >= 8 * 60 + 20 && ny.minutes < 8 * 60 + 40)
      eventos.push('Janela de dados dos EUA (08:30 ET): CPI, NFP, PPI e varejo costumam sair aqui. Volatilidade alta.');
    if (ny.minutes >= 9 * 60 + 25 && ny.minutes < 9 * 60 + 45)
      eventos.push('Abertura do pregão de Nova York (09:30 ET): spreads e volume mudam rápido.');
    if (ny.minutes >= 15 * 60 + 50 && ny.minutes < 16 * 60 + 5)
      eventos.push('Fechamento do pregão americano (16:00 ET).');
  }
  if (overlapLondresNY) eventos.push('Sobreposição Londres + Nova York: maior liquidez do dia para ouro, EUR/USD e dólar.');

  let observacao;
  if (assetClass === 'crypto') observacao = 'Cripto opera 24/7. Liquidez cai no fim de semana e na madrugada da Ásia.';
  else if (!aberto) observacao = assetClass === 'index' ? 'Pregão da Nasdaq fechado. CFDs/futuros podem seguir em horário estendido com liquidez menor.' : 'Mercado de câmbio/ouro fechado (fim de semana).';
  else if (ativas.length === 1 && ativas[0] === 'asia') observacao = 'Só a Ásia está aberta: costuma ser lateral para EUR/USD; ouro pode formar a faixa que Londres rompe depois.';
  else observacao = 'Mercado aberto.';

  return { aberto, sessions, overlapLondresNY, eventos, observacao };
}
