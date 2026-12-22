// Sessões de mercado calculadas no fuso local de cada praça (horário de verão tratado pelo Intl).

// forex: true = só conta como aberta quando o mercado de câmbio global está aberto (fecha no fim de semana)
export const SESSIONS = [
  { id: 'asia', nome: 'Ásia', nomeLongo: 'Ásia (Tóquio)', tz: 'Asia/Tokyo', abre: 9 * 60, fecha: 18 * 60, forex: true },
  { id: 'londres', nome: 'Londres', nomeLongo: 'Londres', tz: 'Europe/London', abre: 8 * 60, fecha: 17 * 60, forex: true },
  { id: 'novayork', nome: 'Nova York', nomeLongo: 'Nova York', tz: 'America/New_York', abre: 8 * 60, fecha: 17 * 60, forex: true },
  // B3, horário de Brasília (feriados da B3 não são considerados)
  {
    id: 'b3futuros',
    nome: 'B3 WIN/WDO',
    nomeLongo: 'B3 mini índice e mini dólar',
    tz: 'America/Sao_Paulo',
    abre: 9 * 60,
    fecha: 18 * 60 + 25,
  },
  { id: 'b3acoes', nome: 'B3 ações', nomeLongo: 'B3 ações (pregão regular)', tz: 'America/Sao_Paulo', abre: 10 * 60, fecha: 17 * 60 + 55 },
];
const B3_SESSION = { b3acao: 'b3acoes', b3indice: 'b3acoes', b3futuro: 'b3futuros' };

// Dias sem pregão na B3 (2026 e 2027). Feriados nacionais, Carnaval, Sexta-feira Santa, Corpus Christi,
// véspera de Natal e último dia do ano. Desde 2022 a B3 abre em 25/01 e 09/07 (feriados de São Paulo).
// Quarta-feira de Cinzas tem pregão a partir das 13h (não está aqui). Confirme o calendário oficial em b3.com.br.
export const B3_HOLIDAYS = {
  '2026-01-01': 'Confraternização Universal',
  '2026-02-16': 'Carnaval',
  '2026-02-17': 'Carnaval',
  '2026-04-03': 'Sexta-feira Santa',
  '2026-04-21': 'Tiradentes',
  '2026-05-01': 'Dia do Trabalho',
  '2026-06-04': 'Corpus Christi',
  '2026-09-07': 'Independência do Brasil',
  '2026-10-12': 'Nossa Senhora Aparecida',
  '2026-11-02': 'Finados',
  '2026-11-20': 'Dia Nacional de Zumbi e da Consciência Negra',
  '2026-12-24': 'Véspera de Natal',
  '2026-12-25': 'Natal',
  '2026-12-31': 'Último dia do ano (sem pregão)',
  '2027-01-01': 'Confraternização Universal',
  '2027-02-08': 'Carnaval',
  '2027-02-09': 'Carnaval',
  '2027-03-26': 'Sexta-feira Santa',
  '2027-04-21': 'Tiradentes',
  '2027-05-27': 'Corpus Christi',
  '2027-09-07': 'Independência do Brasil',
  '2027-10-12': 'Nossa Senhora Aparecida',
  '2027-11-02': 'Finados',
  '2027-11-15': 'Proclamação da República',
  '2027-12-24': 'Véspera de Natal',
  '2027-12-31': 'Último dia do ano (sem pregão)',
};

// Data no fuso de São Paulo (YYYY-MM-DD)
const SP_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export function spDate(date = new Date()) {
  return SP_DATE.format(date);
}
export function b3Holiday(date = new Date()) {
  return B3_HOLIDAYS[spDate(date)] || null;
}

// Pregão à vista da Nasdaq/NYSE
const NYSE = { tz: 'America/New_York', abre: 9 * 60 + 30, fecha: 16 * 60 };

// Um formatador por fuso, reaproveitado: criar Intl.DateTimeFormat é caro e /api/mercados chama isto milhares de vezes
const FMT = new Map();
function localParts(date, tz) {
  let f = FMT.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit' });
    FMT.set(tz, f);
  }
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
    const feriado = s.tz === 'America/Sao_Paulo' ? b3Holiday(date) : null;
    const ativa = (!s.forex || fx) && isWeekday && !feriado && p.minutes >= s.abre && p.minutes < s.fecha;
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
  else if (assetClass === 'index' || assetClass === 'usacao') aberto = !weekend && ny.minutes >= NYSE.abre && ny.minutes < NYSE.fecha;
  else aberto = fx;

  const eventos = [];
  if (!weekend) {
    if (ny.minutes >= 8 * 60 + 20 && ny.minutes < 8 * 60 + 40)
      eventos.push('Janela de dados dos EUA (08:30 ET): CPI, NFP, PPI e varejo costumam sair aqui. Volatilidade alta.');
    if (ny.minutes >= 9 * 60 + 25 && ny.minutes < 9 * 60 + 45)
      eventos.push('Abertura do pregão de Nova York (09:30 ET): spreads e volume mudam rápido.');
    if (ny.minutes >= 15 * 60 + 50 && ny.minutes < 16 * 60 + 5) eventos.push('Fechamento do pregão americano (16:00 ET).');
  }
  const feriadoB3 = b3 ? b3Holiday(date) : null;
  if (b3) {
    const sp = localParts(date, 'America/Sao_Paulo');
    const util = !['Sat', 'Sun'].includes(sp.weekday) && !feriadoB3;
    if (util && assetClass === 'b3futuro' && sp.minutes >= 9 * 60 && sp.minutes < 9 * 60 + 15)
      eventos.push('Abertura de WIN e WDO (9h00): o mini dólar costuma reagir ao exterior antes das ações.');
    if (util && assetClass !== 'b3futuro' && sp.minutes >= 10 * 60 && sp.minutes < 10 * 60 + 15)
      eventos.push('Abertura do pregão de ações da B3 (10h00): volume e volatilidade sobem.');
    if (util && assetClass !== 'b3futuro' && sp.minutes >= 17 * 60 + 45 && sp.minutes < 17 * 60 + 55)
      eventos.push('Fechamento das ações às 17h55, seguido do leilão de fechamento.');
    if (util && assetClass === 'b3futuro' && sp.minutes >= 18 * 60 + 15 && sp.minutes < 18 * 60 + 25)
      eventos.push('Fim do pregão de WIN e WDO às 18h25.');
  }
  if (overlapLondresNY && !b3) eventos.push('Sobreposição Londres + Nova York: maior liquidez do dia para ouro, EUR/USD e dólar.');

  let observacao;
  if (b3 && feriadoB3) observacao = `B3 fechada hoje: ${feriadoB3}. Não há pregão.`;
  else if (b3)
    observacao = aberto
      ? `Pregão da B3 aberto (${b3.id === 'b3acoes' ? 'ações 10h00 às 17h55' : 'WIN e WDO 9h00 às 18h25'}, horário de Brasília).`
      : `Pregão da B3 fechado. ${b3.id === 'b3acoes' ? 'Ações negociam das 10h00 às 17h55' : 'WIN e WDO negociam das 9h00 às 18h25'} em dias úteis, fora os feriados da B3.`;
  else if (assetClass === 'crypto') observacao = 'Cripto opera 24/7. Liquidez cai no fim de semana e na madrugada da Ásia.';
  else if (!aberto)
    observacao =
      assetClass === 'usacao'
        ? 'Pregão de Nova York fechado (abre 9h30 ET em dias úteis). Fora dele os robôs não abrem ação.'
        : assetClass === 'index'
          ? 'Pregão da Nasdaq fechado. CFDs/futuros podem seguir em horário estendido com liquidez menor.'
          : 'Mercado de câmbio/ouro fechado (fim de semana).';
  else if (ativas.length === 1 && ativas[0] === 'asia')
    observacao = 'Só a Ásia está aberta: costuma ser lateral para EUR/USD; ouro pode formar a faixa que Londres rompe depois.';
  else observacao = 'Mercado aberto.';

  return { aberto, sessions, overlapLondresNY, eventos, observacao, feriado: feriadoB3 };
}
