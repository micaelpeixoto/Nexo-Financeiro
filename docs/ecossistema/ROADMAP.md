# Roadmap do Ecossistema Nexo

| Fase | Escopo | Critério de saída |
|---|---|---|
| 00 | Preparação e documentação | Ambiente acessível; documentação revisada e incorporada com aprovação |
| 01 | Auditoria técnica | Inventário, riscos, regras, testes e build web de referência registrados; limitações explícitas |
| 02 | Aprimoramento do Financeiro | Plano aprovado; regressões e integridade dos dados validadas |
| 03 | Web App e avaliação do Firebase | Viabilidade Spark, autenticação, regras de acesso, migração, backup e offline avaliados e testados |
| 04 | Vendas | Fluxos de venda, fiado, estoque, lucro e reposição validados |
| 05 | Integração | Transferências e retiradas sem duplicidade, com separação de caixas |
| 06 | Inteligência | Nível 1 consolidado; nível 2 condicionado à viabilidade; nível 3 futuro |
| 07 | Compras | Decidir se módulo independente agrega valor |
| 08 | Automação de builds e atualizações | Processo reproduzível e seguro, incluindo avaliação Android |

## Estado e ordem de trabalho

- **Fase 00 concluída.** A documentação inicial foi integrada pelo [PR #1](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/1). O backup de código da fase 00 foi validado.
- **Fase 01 concluída tecnicamente.** As auditorias foram consolidadas na [auditoria técnica](AUDITORIA_TECNICA.md). O workflow de validação web foi integrado pelo [PR #2](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/2), e a documentação consolidada foi aprovada e integrada pelo [PR #3](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/3), na referência oficial `5939ed47a1e101aa3d27e27034e8629c5cb775f6`. A verificação posterior confirmou a integridade da main. O encerramento administrativo depende da revisão, aprovação e integração desta atualização final e da conferência da main após seu merge.
- **Fase 02 ainda não iniciada.** O [plano de modernização](PLANO_MODERNIZACAO.md) registra a sequência aprovada das dez subetapas, com a 02.7 dividida em persistência inicial e backup e restauração. O plano também define dependências, validação progressiva da interface e critérios de aceite. Autorização para planejar não autoriza implementação.
- A fase 03 avalia o demonstrador fictício, Firebase Spark, login e sincronização. Android permanece complementar após estabilização web. Nível 1 de Inteligência pode aparecer antes da fase 06 quando fizer parte de uma entrega aprovada.

Fases são revisáveis com aprovação. Use critérios verificáveis de saída para registrar avanço.
