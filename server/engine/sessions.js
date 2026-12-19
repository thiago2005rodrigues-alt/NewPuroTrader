// Sessões de mercado calculadas no fuso local de cada praça (horário de verão tratado pelo Intl).

// forex: true = só conta como aberta quando o mercado de câmbio global está aberto (fecha no fim de semana)
export const SESSIONS = [
  { id: 'asia', nome: 'Ásia', nomeLongo: 'Ásia (Tóquio)', tz: 'Asia/Tokyo', abre: 9 * 60, fecha: 18 * 60, forex: true },
  { id: 'londres', nome: 'Londres', nomeLongo: 'Londres', tz: 'Europe/London', abre: 8 * 60, fecha: 17 * 60, forex: true },
  { id: 'novayork', nome: 'Nova York', nomeLongo: 'Nova York', tz: 'America/New_York', abre: 8 * 60, fecha: 17 * 60, forex: true },
  // B3, horário de Brasília (feriados da B3 não são considerados)
  { id: 'b3futuros', nome: 'B3 WIN/WDO', nomeLongo: 'B3 mini índice e mini dólar', tz: 'America/Sao_Paulo', abre: 9 * 60, fecha: 18 * 60 + 25 },
  { id: 'b3acoes', nome: 'B3 ações', nomeLongo: 'B3 ações (pregão regular)', tz: 'America/Sao_Paulo', abre: 10 * 60, fecha: 17 * 60 + 55 },
];
const B3_SESSION = { b3acao: 'b3acoes', b3indice: 'b3acoes', b3futuro: 'b3futuros' };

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
    const ativa = (!s.forex || fx) && isWeekday && p.minutes >= s.abre && p.minutes < s.fecha;
    const minAteAbrir = isWeekday && p.minutes < s.abre ? s.abre - p.minutes : null;
    const minAteFechar = ativa ? s.fecha - p.minutes : null;
    return { id: s.id, nome: s.nome, ativa, minAteAbrir, minAteFechar };
  });

  const ativas = sessions.filter((s) => s.ativa).map((s) => s.id);
  const overlapLondresNY = ativas.includes('londres') && ativas.includes('novayork');

  const b3 = B3_SESSION[assetClass] ? sessions.find((x) => x.id === B3_SESSION[assetClass]) : null;
  let aberto;
  if (b3) aberto = b3.ativa;
  else if (assetClass === 'crypto') aberto = true;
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
  if (b3) {
    const sp = localParts(date, 'America/Sao_Paulo');
    const util = !['Sat', 'Sun'].includes(sp.weekday);
    if (util && assetClass === 'b3futuro' && sp.minutes >= 9 * 60 && sp.minutes < 9 * 60 + 15) eventos.push('Abertura de WIN e WDO (9h00): o mini dólar costuma reagir ao exterior antes das ações.');
    if (util && assetClass !== 'b3futuro' && sp.minutes >= 10 * 60 && sp.minutes < 10 * 60 + 15) eventos.push('Abertura do pregão de ações da B3 (10h00): volume e volatilidade sobem.');
    if (util && assetClass !== 'b3futuro' && sp.minutes >= 17 * 60 + 45 && sp.minutes < 17 * 60 + 55) eventos.push('Fechamento das ações às 17h55, seguido do leilão de fechamento.');
    if (util && assetClass === 'b3futuro' && sp.minutes >= 18 * 60 + 15 && sp.minutes < 18 * 60 + 25) eventos.push('Fim do pregão de WIN e WDO às 18h25.');
  }
  if (overlapLondresNY && !b3) eventos.push('Sobreposição Londres + Nova York: maior liquidez do dia para ouro, EUR/USD e dólar.');

  let observacao;
  if (b3) observacao = aberto ? `Pregão da B3 aberto (${b3.id === 'b3acoes' ? 'ações 10h00 às 17h55' : 'WIN e WDO 9h00 às 18h25'}, horário de Brasília).` : `Pregão da B3 fechado. ${b3.id === 'b3acoes' ? 'Ações negociam das 10h00 às 17h55' : 'WIN e WDO negociam das 9h00 às 18h25'} em dias úteis (feriados não considerados).`;
  else if (assetClass === 'crypto') observacao = 'Cripto opera 24/7. Liquidez cai no fim de semana e na madrugada da Ásia.';
  else if (!aberto) observacao = assetClass === 'index' ? 'Pregão da Nasdaq fechado. CFDs/futuros podem seguir em horário estendido com liquidez menor.' : 'Mercado de câmbio/ouro fechado (fim de semana).';
  else if (ativas.length === 1 && ativas[0] === 'asia') observacao = 'Só a Ásia está aberta: costuma ser lateral para EUR/USD; ouro pode formar a faixa que Londres rompe depois.';
  else observacao = 'Mercado aberto.';

  return { aberto, sessions, overlapLondresNY, eventos, observacao };
}
