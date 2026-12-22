# Skills de terceiros incluídas

Copiadas sem alteração de conteúdo (só a pasta foi trazida para `.kiro/skills/`). Cada uma mantém a licença do autor.

| Skill | Origem | Licença |
|---|---|---|
| frontend-design | https://github.com/anthropics/skills | Apache 2.0 (`frontend-design/LICENSE.txt`) |
| web-design-guidelines | https://github.com/vercel-labs/agent-skills | MIT |
| ui-ux-pro-max | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill | MIT (`ui-ux-pro-max/LICENSE`) |
| ui-typography | https://github.com/bencium/bencium-marketplace (typography) | MIT (`ui-typography/LICENSE`) |
| accessibility-scan, accessibility-fix, shared | https://github.com/AccessLint/skills | MIT |

| drawdown-circuit-breaker, pre-trade-discipline-gate, market-news-analyst, macro-regime-detector, backtest-expert, signal-postmortem, exit-manager, mt5-robot-tester, scenario-analyzer, exposure-coach, news-reaction-failure-analyzer, crypto-regime-analyzer, breakout-trade-planner, edge-strategy-reviewer | https://github.com/tradermonty/claude-trading-skills | MIT (`LICENSE` em cada pasta) |
| risk-management, sentiment-analysis, regime-detection, trade-journal, walk-forward-validation, exit-strategies, slippage-modeling, market-microstructure | https://github.com/agiprolabs/claude-trading-skills | MIT (`LICENSE` em cada pasta) |

As skills de trading de terceiros são usadas pelos agentes do Escritório (`.kiro/agents/escritorio-*.md`). Algumas trazem scripts em Python com APIs próprias (FMP, Finviz etc.): leia o SKILL.md antes de rodar e não coloque chaves no repositório.

Para atualizar, instale a versão mais nova com `npx skills add <repo>` e substitua a pasta.
As skills de projeto do newpurotrader (design-newpurotrader e as demais) prevalecem quando houver conflito.
