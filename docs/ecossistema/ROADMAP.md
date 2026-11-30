# Roadmap do Ecossistema Nexo

| Fase | Escopo | Critério de saída |
|---|---|---|
| 00 | Preparação e documentação | Ambiente acessível; documentação revisada e incorporada com aprovação |
| 01 | Auditoria técnica | Inventário, riscos, regras, testes e build web de referência registrados; limitações explícitas |
| 02 | Aprimoramento do Financeiro | Plano aprovado; regressões e integridade dos dados validadas |
| 03 | Web App e avaliação do Firebase | Viabilidade Spark, autenticação, autorização por UID, isolamento, migração, backup e offline validados |
| 04 | Vendas | Fluxos de venda, fiado, estoque, lucro e reposição validados |
| 05 | Integração | Transferências e retiradas sem duplicidade, com separação de caixas |
| 06 | Inteligência | Nível 1 consolidado; nível 2 condicionado à viabilidade; nível 3 futuro |
| 07 | Compras | Decidir se módulo independente agrega valor |
| 08 | Automação de builds e atualizações | Processo reproduzível e seguro, incluindo avaliação Android |

## Estado e ordem de trabalho

- **Fase 00 concluída.** A documentação inicial foi integrada pelo [PR #1](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/1). O backup de código da fase 00 foi validado.
- **Fase 01 concluída técnica e administrativamente.** A [auditoria técnica](AUDITORIA_TECNICA.md) permanece como registro histórico. O workflow entrou pelo PR #2, a consolidação pelo PR #3 e o encerramento pelo PR #4. A base oficial foi recuperada pelo bundle da fase 01. [Registro técnico](REGISTRO_TECNICO.md)
- **Fase 02 com implementação não iniciada.** A 02.1 estabelece a fundação modular paralela da reconstrução seletiva. Ela se divide em 02.1-A (fundação isolada), 02.1-B (fronteiras arquiteturais), 02.1-C (ambiente de validação) e 02.1-D (consolidação). A ordem das demais subetapas e a divisão da 02.7 permanecem aprovadas. [Plano de modernização](PLANO_MODERNIZACAO.md)
- A fase 02 prepara as fronteiras para isolamento futuro por usuário. A fase 03 avalia o demonstrador fictício, Firebase Spark e sincronização e implementa autenticação Google e autorização dos usuários conforme [D39–D43](DECISOES.md#arquitetura-multiusuário). Android permanece complementar após estabilização web. Nível 1 de Inteligência pode aparecer antes da fase 06 quando fizer parte de uma entrega aprovada.

Fases são revisáveis com aprovação. Use critérios verificáveis de saída para registrar avanço.
