//+------------------------------------------------------------------+
//| NewPuroTrader_Relatorio.mq5                                       |
//| Envia ao Escritório do newpurotrader o saldo, o patrimônio e as   |
//| operações fechadas desta conta. SOMENTE LEITURA: este EA não abre,|
//| não fecha e não altera nenhuma ordem.                             |
//|                                                                   |
//| Como usar:                                                        |
//| 1) MT5 > Ferramentas > Opções > Expert Advisors > marque          |
//|    "Permitir WebRequest para as URLs listadas" e adicione o       |
//|    endereço do seu site (ex.: https://newpurotrader.vercel.app).  |
//| 2) Arraste o EA para qualquer gráfico da conta.                   |
//| 3) Em "Entradas", cole o mesmo ESCRITORIO_TOKEN cadastrado na     |
//|    Vercel e escolha apelido, bancada e número do agente.          |
//+------------------------------------------------------------------+
#property copyright "newpurotrader"
#property version   "1.00"
#property strict

input string InpSite     = "https://newpurotrader.vercel.app"; // Endereço do site
input string InpToken    = "";                                  // ESCRITORIO_TOKEN (o mesmo da Vercel)
input string InpApelido  = "";                                  // Nome do agente no escritório
input string InpBancada  = "holders";                           // scalpers, daytraders ou holders
input int    InpNumero   = 0;                                   // Número do agente (0 = automático)
input string InpCor      = "#f5c542";                           // Cor do personagem (#rrggbb)
input int    InpSegundos = 30;                                  // Intervalo de envio (mínimo 15)
input int    InpDias     = 30;                                  // Quantos dias de histórico enviar

int OnInit()
  {
   if(StringLen(InpToken) < 24)
     {
      Print("NewPuroTrader: cole o ESCRITORIO_TOKEN (24 caracteres ou mais) nas entradas do EA.");
      return(INIT_PARAMETERS_INCORRECT);
     }
   EventSetTimer(MathMax(15, InpSegundos));
   Enviar();
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason) { EventKillTimer(); }
void OnTimer() { Enviar(); }

string Esc(string s)
  {
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   return s;
  }

string TipoConta()
  {
   long m = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(m == ACCOUNT_TRADE_MODE_REAL) return "real";
   if(m == ACCOUNT_TRADE_MODE_CONTEST) return "contest";
   return "demo";
  }

void Enviar()
  {
   datetime ate = TimeCurrent() + 60;
   datetime de  = ate - InpDias * 86400;
   if(!HistorySelect(de, ate)) { Print("NewPuroTrader: não consegui ler o histórico."); return; }

   string deals = "";
   double totalLucro = 0;
   string ultimoSimbolo = "";
   int n = HistoryDealsTotal();
   int enviados = 0;
   for(int i = MathMax(0, n - 1500); i < n; i++)
     {
      ulong tk = HistoryDealGetTicket(i);
      if(tk == 0) continue;
      long entry = HistoryDealGetInteger(tk, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_INOUT && entry != DEAL_ENTRY_OUT_BY) continue; // só saídas = resultado realizado
      double r = HistoryDealGetDouble(tk, DEAL_PROFIT) + HistoryDealGetDouble(tk, DEAL_SWAP) + HistoryDealGetDouble(tk, DEAL_COMMISSION) + HistoryDealGetDouble(tk, DEAL_FEE);
      string sym = HistoryDealGetString(tk, DEAL_SYMBOL);
      long t = HistoryDealGetInteger(tk, DEAL_TIME_MSC) / 1000;
      // o horário do servidor da corretora vira UTC
      t = t - (long)(TimeTradeServer() - TimeGMT());
      totalLucro += r;
      ultimoSimbolo = sym;
      if(enviados > 0) deals += ",";
      deals += StringFormat("{\"ticket\":%I64u,\"t\":%I64d,\"simbolo\":\"%s\",\"resultado\":%.2f}", tk, t, Esc(sym), r);
      enviados++;
     }

   string corpo = StringFormat(
      "{\"login\":%I64d,\"apelido\":\"%s\",\"bancada\":\"%s\",\"numero\":%d,\"cor\":\"%s\",\"servidor\":\"%s\",\"empresa\":\"%s\","
      "\"tipoConta\":\"%s\",\"moeda\":\"%s\",\"saldo\":%.2f,\"equity\":%.2f,\"lucroTotal\":%.2f,\"posicoesAbertas\":%d,\"simbolo\":\"%s\",\"deals\":[%s]}",
      AccountInfoInteger(ACCOUNT_LOGIN), Esc(InpApelido), Esc(InpBancada), InpNumero, Esc(InpCor),
      Esc(AccountInfoString(ACCOUNT_SERVER)), Esc(AccountInfoString(ACCOUNT_COMPANY)), TipoConta(), AccountInfoString(ACCOUNT_CURRENCY),
      AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), totalLucro, PositionsTotal(), Esc(ultimoSimbolo), deals);

   char dados[];
   char resp[];
   string respHeaders;
   int len = StringToCharArray(corpo, dados, 0, WHOLE_ARRAY, CP_UTF8) - 1;
   ArrayResize(dados, len);
   string headers = "Content-Type: application/json\r\nX-NPT: 1\r\nAuthorization: Bearer " + InpToken + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", InpSite + "/api/escritorio/relatorio", headers, 10000, dados, resp, respHeaders);
   if(code == -1)
      Print("NewPuroTrader: WebRequest bloqueado (erro ", GetLastError(), "). Libere a URL do site em Ferramentas > Opções > Expert Advisors.");
   else if(code != 200)
      Print("NewPuroTrader: o site respondeu ", code, ": ", CharArrayToString(resp, 0, WHOLE_ARRAY, CP_UTF8));
  }
//+------------------------------------------------------------------+
