// Personalidades que movem o mercado. Cargos mudam: confira e ajuste no admin (o registro é só o ponto de partida).
// aliases: como o nome aparece nas notícias (regex sem diferenciar maiúsculas). ativos: onde a fala costuma pesar.
export const PESSOAS = [
  // EUA: governo e banco central
  { id: 'trump', nome: 'Donald Trump', cargo: 'Presidente dos EUA', pais: 'US', grupo: 'governo', aliases: ['donald trump', '\\btrump\\b'], ativos: ['BTC/USD', 'XAU/USD', 'NDX', 'QQQ', 'EUR/USD', 'USD/BRL', 'ETH/USD', 'SOL/USD', 'XRP/USD'], peso: 1 },
  { id: 'warsh', nome: 'Kevin Warsh', cargo: 'Presidente do Federal Reserve', pais: 'US', grupo: 'banco central', aliases: ['kevin warsh', '\\bwarsh\\b'], ativos: ['XAU/USD', 'EUR/USD', 'NDX', 'QQQ', 'BTC/USD', 'USD/BRL'], peso: 1 },
  { id: 'powell', nome: 'Jerome Powell', cargo: 'Ex-presidente do Federal Reserve', pais: 'US', grupo: 'banco central', aliases: ['jerome powell', '\\bpowell\\b'], ativos: ['XAU/USD', 'EUR/USD', 'NDX', 'BTC/USD', 'USD/BRL'], peso: 0.8 },
  { id: 'bessent', nome: 'Scott Bessent', cargo: 'Secretário do Tesouro dos EUA', pais: 'US', grupo: 'governo', aliases: ['scott bessent', '\\bbessent\\b'], ativos: ['EUR/USD', 'XAU/USD', 'NDX', 'USD/BRL'], peso: 0.8 },
  { id: 'atkins', nome: 'Paul Atkins', cargo: 'Presidente da SEC', pais: 'US', grupo: 'regulador', aliases: ['paul atkins', 'sec chair(man)? atkins'], ativos: ['BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD', 'NDX'], peso: 0.7 },
  { id: 'gensler', nome: 'Gary Gensler', cargo: 'Ex-presidente da SEC', pais: 'US', grupo: 'regulador', aliases: ['gary gensler', '\\bgensler\\b'], ativos: ['BTC/USD', 'ETH/USD'], peso: 0.5 },
  // Empresários e investidores
  { id: 'musk', nome: 'Elon Musk', cargo: 'CEO da Tesla e da SpaceX', pais: 'US', grupo: 'empresário', aliases: ['elon musk', '\\bmusk\\b'], ativos: ['TSLA', 'BTC/USD', 'NDX', 'ETH/USD'], peso: 1 },
  { id: 'saylor', nome: 'Michael Saylor', cargo: 'Fundador da Strategy (MicroStrategy)', pais: 'US', grupo: 'empresário', aliases: ['michael saylor', '\\bsaylor\\b', 'microstrategy'], ativos: ['BTC/USD'], peso: 0.8 },
  { id: 'fink', nome: 'Larry Fink', cargo: 'CEO da BlackRock', pais: 'US', grupo: 'investidor', aliases: ['larry fink', '\\bfink\\b', 'blackrock'], ativos: ['BTC/USD', 'ETH/USD', 'NDX'], peso: 0.8 },
  { id: 'buffett', nome: 'Warren Buffett', cargo: 'Berkshire Hathaway', pais: 'US', grupo: 'investidor', aliases: ['warren buffett', '\\bbuffett\\b', 'berkshire'], ativos: ['AAPL', 'NDX', 'XAU/USD'], peso: 0.6 },
  { id: 'dimon', nome: 'Jamie Dimon', cargo: 'CEO do JPMorgan', pais: 'US', grupo: 'investidor', aliases: ['jamie dimon', '\\bdimon\\b'], ativos: ['NDX', 'BTC/USD', 'XAU/USD'], peso: 0.6 },
  { id: 'huang', nome: 'Jensen Huang', cargo: 'CEO da Nvidia', pais: 'US', grupo: 'empresário', aliases: ['jensen huang', '\\bhuang\\b'], ativos: ['NVDA', 'NDX', 'QQQ'], peso: 0.8 },
  { id: 'cook', nome: 'Tim Cook', cargo: 'CEO da Apple', pais: 'US', grupo: 'empresário', aliases: ['tim cook'], ativos: ['AAPL', 'NDX', 'QQQ'], peso: 0.6 },
  { id: 'nadella', nome: 'Satya Nadella', cargo: 'CEO da Microsoft', pais: 'US', grupo: 'empresário', aliases: ['satya nadella', '\\bnadella\\b'], ativos: ['MSFT', 'NDX', 'QQQ'], peso: 0.6 },
  { id: 'wood', nome: 'Cathie Wood', cargo: 'CEO da ARK Invest', pais: 'US', grupo: 'investidor', aliases: ['cathie wood', 'ark invest'], ativos: ['BTC/USD', 'NDX'], peso: 0.5 },
  { id: 'dalio', nome: 'Ray Dalio', cargo: 'Fundador da Bridgewater', pais: 'US', grupo: 'investidor', aliases: ['ray dalio', '\\bdalio\\b'], ativos: ['XAU/USD', 'BTC/USD', 'NDX'], peso: 0.5 },
  { id: 'cz', nome: 'Changpeng Zhao (CZ)', cargo: 'Fundador da Binance', pais: 'outro', grupo: 'empresário', aliases: ['changpeng zhao', '\\bcz\\b'], ativos: ['BNB/USD', 'BTC/USD', 'ETH/USD', 'SOL/USD'], peso: 0.6 },
  { id: 'vitalik', nome: 'Vitalik Buterin', cargo: 'Cofundador do Ethereum', pais: 'outro', grupo: 'empresário', aliases: ['vitalik', 'buterin'], ativos: ['ETH/USD'], peso: 0.6 },
  // Europa e mundo
  { id: 'lagarde', nome: 'Christine Lagarde', cargo: 'Presidente do BCE', pais: 'UE', grupo: 'banco central', aliases: ['christine lagarde', '\\blagarde\\b'], ativos: ['EUR/USD', 'XAU/USD'], peso: 0.9 },
  { id: 'ueda', nome: 'Kazuo Ueda', cargo: 'Presidente do Banco do Japão', pais: 'JP', grupo: 'banco central', aliases: ['kazuo ueda', '\\bueda\\b', 'bank of japan', '\\bboj\\b'], ativos: ['XAU/USD', 'NDX', 'BTC/USD'], peso: 0.6 },
  { id: 'xi', nome: 'Xi Jinping', cargo: 'Presidente da China', pais: 'CN', grupo: 'governo', aliases: ['xi jinping', '\\bxi\\b'], ativos: ['XAU/USD', 'NDX', 'USD/BRL'], peso: 0.7 },
  { id: 'putin', nome: 'Vladimir Putin', cargo: 'Presidente da Rússia', pais: 'RU', grupo: 'governo', aliases: ['vladimir putin', '\\bputin\\b'], ativos: ['XAU/USD', 'EUR/USD'], peso: 0.6 },
  // Brasil
  { id: 'lula', nome: 'Luiz Inácio Lula da Silva', cargo: 'Presidente do Brasil', pais: 'BR', grupo: 'governo', aliases: ['\\blula\\b'], ativos: ['USD/BRL', 'WIN', 'WDO', 'IBOV', 'PETR4', 'VALE3', 'ITUB4', 'BOVA11'], peso: 0.9 },
  { id: 'haddad', nome: 'Fernando Haddad', cargo: 'Ministro da Fazenda', pais: 'BR', grupo: 'governo', aliases: ['fernando haddad', '\\bhaddad\\b'], ativos: ['USD/BRL', 'WDO', 'WIN', 'IBOV', 'BOVA11'], peso: 0.9 },
  { id: 'galipolo', nome: 'Gabriel Galípolo', cargo: 'Presidente do Banco Central do Brasil', pais: 'BR', grupo: 'banco central', aliases: ['gal[ií]polo'], ativos: ['USD/BRL', 'WDO', 'WIN', 'IBOV', 'ITUB4', 'BOVA11'], peso: 0.9 },
  { id: 'motta', nome: 'Hugo Motta', cargo: 'Presidente da Câmara dos Deputados', pais: 'BR', grupo: 'congresso', aliases: ['hugo motta'], ativos: ['USD/BRL', 'WDO', 'WIN', 'IBOV'], peso: 0.6 },
  { id: 'alcolumbre', nome: 'Davi Alcolumbre', cargo: 'Presidente do Senado', pais: 'BR', grupo: 'congresso', aliases: ['alcolumbre'], ativos: ['USD/BRL', 'WDO', 'WIN', 'IBOV'], peso: 0.6 },
];

export const pessoaPorId = (id) => PESSOAS.find((p) => p.id === id) || null;

const REGEX = PESSOAS.map((p) => ({ p, re: new RegExp(p.aliases.join('|'), 'i') }));

// Quem é citado no texto (título + resumo)
export function citados(texto) {
  if (!texto) return [];
  return REGEX.filter(({ re }) => re.test(texto)).map(({ p }) => p);
}
