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
- **Fase 02 funcionalmente concluída.** A **02.1 está concluída**, com T01–T10 aceitos e o backup da fundação restaurado e validado. A **02.2 está encerrada**, com C01–C10 aprovados após o PR #13 e sua revisão independente. A **02.7-A está encerrada**, com P01–P13 aprovados após o PR #15 e a revisão final. A **02.3 está encerrada**, com L01–L15 aprovados após o PR #17 e a revisão independente final. A **02.4 está encerrada**, com O01–O15 aprovados após o PR #19 e a revisão final. A **02.5 está encerrada**, com R01–R15 aprovados após o PR documental #21 e a revisão final. A **02.6 — Parcelamentos e recorrências** está encerrada, com A26-01–A26-20 aprovados após o PR documental #23 e a revisão independente final. [Evidências da 02.6](REGISTRO_TECNICO.md#parcelamentos-e-recorrências-da-026) [Evidências da 02.5](REGISTRO_TECNICO.md#reserva-geral-e-metas-da-025) [Evidências da 02.4](REGISTRO_TECNICO.md#orçamento-e-planejamento-mensal-da-024) [Evidências da 02.3](REGISTRO_TECNICO.md#carteira-pessoal-da-023) A **02.7-B — Backup e restauração segura** está encerrada, com B01–B24 aprovados após o PR documental #25 e a revisão independente final. A **02.8 — Modernização da interface** teve integração funcional pelo PR #26 e documental pelo PR #27. A **02.9 — Relatórios e inteligência determinística** foi integrada funcionalmente pelo PR #28, com 183 testes e 48 etapas oficiais aprovados. A consolidação documental foi integrada pelo PR #29, com AC29-18 aprovado na revisão independente final. [Evidências da 02.9](REGISTRO_TECNICO.md#relatórios-e-inteligência-determinística-da-029) [Evidências da 02.7-B](REGISTRO_TECNICO.md#backup-e-restauração-segura-da-027-b) [Plano de modernização](PLANO_MODERNIZACAO.md) · [Encerramento da 02.2](REGISTRO_TECNICO.md#situação-de-saída) · [Evidências da 02.7-A](REGISTRO_TECNICO.md#fundação-da-persistência-local-da-027-a)
- **02.10 funcionalmente integrada pelo PR #30 e aprovada na revisão independente pós-merge.** O encerramento formal da etapa e da fase 02 aguarda a integração documental autorizada e a revisão independente final, conforme D100. [Registro técnico](REGISTRO_TECNICO.md#validação-integrada-e-encerramento-da-0210) [Plano da 02.10](PLANO_MODERNIZACAO.md#0210--validação-integrada-e-encerramento)
- **Sequência aprovada:** 02.1 → 02.2 → 02.7-A → 02.3 → 02.4 → 02.5 → 02.6 → 02.7-B → 02.8 → 02.9 → 02.10.
- A fase 02 prepara as fronteiras para isolamento futuro por usuário. A fase 03 segue sem início. Seu escopo prevê avaliar o demonstrador fictício, Firebase Spark e sincronização e implementar autenticação Google e autorização dos usuários conforme [D39–D43](DECISOES.md#arquitetura-multiusuário). Android permanece complementar após estabilização web. Nível 1 de Inteligência pode aparecer antes da fase 06 quando fizer parte de uma entrega aprovada.

Fases são revisáveis com aprovação. Use critérios verificáveis de saída para registrar avanço.
