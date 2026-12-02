# Registro de decisões

## Aprovadas
- D01: ecossistema pessoal modular; Financeiro, Vendas, Compras sob avaliação e Inteligência.
- D02: meta R$ 0,00 adicional; Firebase Spark se adequado, separado da barbearia; nenhum serviço pago sem autorização.
- D03: preservar identidade e três pilares financeiros; simplicidade; histórico do Gemini apenas referência; liberdade de melhorar ou substituir implementação mediante alinhamento.
- D04: desenvolvimento prioritariamente móvel, incremental, com GitHub e Codex, aprendizado e validação.
- D05: preservar dados e backups; separar finanças pessoais e comerciais, sem duplicidade.
- D06: Vendas sem validade, códigos de barras ou fiscal inicialmente; estoque, fiado e reposição simples.
- D07: três níveis de inteligência aprovados como direção: regras inicialmente, generativa condicionada, agente futuro.
- D08: priorizar a base web e manter Android nos planos (P02 aprovada).
- D09: manter `AGENTS.md` na raiz e os quatro documentos globais em `docs/ecossistema/`, preservando os seis documentos anteriores (P03 aprovada).

## Consolidação aprovada — fases 01.2 a 01.7

### Governança e produto

- **D10 — Fluxo de trabalho.** Desenvolvimento incremental pelo celular, GitHub para versionamento e Codex para implementação e testes. Revisão antes do merge. Propostas relevantes que dependem de aprovação devem aparecer separadas ao final de cada relatório, identificadas para aprovação individual ou conjunta.
- **D11 — Navegação e identidade.** Preservar carmim, escuro e branco e a direção do protótipo aprovado. Destacar saldo livre. Manter **Metas** na navegação e **Reserva e Metas** como título da tela. Cada informação terá um local principal de consulta. Validar legibilidade, acessibilidade e telas pequenas.
- **D12 — Simplificação.** Carteira pessoal única, sem gerenciamento de contas, transferências bancárias pessoais, cartões, faturas ou categorias personalizadas. Retirar anexos permanentes na modernização. Envelopes foram retirados do fluxo e não serão reativados. Retirar o PIN somente depois de validar autenticação Google, regras de acesso e proteção local. Preservar legados e backups.

### Regras do Financeiro

- **D13 — Lançamentos.** Recebimentos visíveis em Salário e Extra. Despesas, Lazer e Reserva e Metas são os três pilares. Separar vencimento de data efetiva e contabilizar o realizado pela data efetiva. Sugerir a data atual, permitir alteração e preservar o vencimento e a identificação de atrasos. Permitir desfazer baixa sem excluir o lançamento. Vincular reembolsos e estornos ao original, sem classificá-los como Salário ou Extra.
- **D14 — Orçamento.** Manter os modos fixo e percentual, sem híbrido. Percentuais personalizados totalizam 100% e usam somente recebimentos efetivos do mês. O saldo anterior fica livre e fora da receita e da base percentual. O orçamento fixo pode superar os recebimentos do mês, com alerta e sem bloqueio obrigatório. Aplicar a configuração somente ao mês escolhido ou a partir dele para os meses seguintes. Preservar as configurações históricas, salvo correção intencional autorizada pelo usuário. Exibir limites diários úteis e corridos. Dias úteis iniciais são segunda a sexta, sem calendário de feriados. Limite orçamentário e dinheiro disponível são indicadores distintos.
- **D15 — Reserva e metas.** Aportar do saldo livre à reserva geral ou à meta, resgatar da reserva geral para o livre e realocar entre reserva geral e metas. Movimentos internos preservam o patrimônio, que soma saldo livre, reserva geral e valores em metas sem duplicidade. Escolher o destino do saldo restante ao concluir ou cancelar uma meta. Registrar o gasto efetivo com recursos da meta uma única vez. Não aportar automaticamente a sobra mensal. O indicador mensal de reserva soma novos aportes menos resgates para o saldo livre e exclui realocações internas. Sem recebimentos, o percentual efetivamente guardado fica indisponível e o valor líquido permanece visível.
- **D16 — Valores e séries.** Usar centavos inteiros. Parcelar despesas com quantidade personalizada, atalhos opcionais e soma exata. Recorrências mensais e anuais, sem semanal. Permitir editar uma ocorrência ou as futuras pendentes, preservando pagamentos realizados.
- **D17 — Relatórios e complementos.** Consolidar Resumo Financeiro, Evolução Financeira e Demonstrativo Financeiro. Períodos: mês atual, mês passado, ano e personalizado. Usar percentual efetivamente guardado no lugar de “economizado”. Preservar CSV e backup JSON independente. Retirar retrospectiva anual, relatórios em imagem e relatórios específicos de contas e cartões na modernização. Preservar e aprimorar calendário e demonstração, simplificar notificações, aprimorar sugestões determinísticas, atualizar tutorial e manter redefinição protegida. Perfil poderá integrar o login Google. Assinaturas seguem em avaliação.

### Arquitetura, Vendas e integração — 12 decisões da 01.6

| ID | Decisão aprovada |
|---|---|
| D18 | Aplicativo web único, com módulos internos. |
| D19 | Validar localmente antes de avaliar Firestore Spark. |
| D20 | Permitir consultas offline conforme a disponibilidade dos dados. Consultar após fechar e reabrir depende de armazenamento persistente disponível e validado. Manter rascunhos persistentes. A primeira confirmação de operação sincronizada exige conexão, ação do usuário e revalidação. Rascunhos não alteram saldo, estoque ou dívida. |
| D21 | A fase 02 usa persistência local, com IndexedDB como candidato inicial. Na futura integração Firebase, iniciar o cache remoto em memória. Persistência desse cache em disco só após validação em aparelho confiável. |
| D22 | Estoque com custo médio ponderado e preservação do custo histórico de cada venda. |
| D23 | Reconhecer venda fiada e custo na entrega. Recebimentos posteriores reduzem a dívida e aumentam o caixa sem registrar a venda novamente. |
| D24 | Vincular estorno ao original. Repor estoque somente em devolução aproveitável. |
| D25 | Limitar retirada de lucro simultaneamente ao caixa e ao lucro disponível e alertar sobre reposição e compromissos. |
| D26 | Classificar retirada efetiva de lucro como Extra na carteira pessoal e incluí-la na base percentual. Devolução de capital é movimentação patrimonial distinta, sem nova receita. |
| D27 | Backup integrado como principal. Restauração parcial condicionada à consistência dos vínculos. |
| D28 | Preservar o app antigo e um backup final independente. Migrar manualmente os dados necessários, com corte definido após validação do novo app. Conversor completo de backups antigos não é requisito inicial. |
| D29 | Estrutura modular com contratos explícitos. Preservar atomicidade, idempotência, isolamento dos dados pessoais e comerciais e cálculos determinísticos. |

### Infraestrutura e preservação

- **D30 — Entrega.** GitHub Actions é a referência de validação web confirmada. Pages apenas para demonstrador fictício. Avaliar Firebase Hosting clássico e Firestore no Spark, em projeto separado da barbearia, com autenticação Google e autorização conforme D39–D43. Não ativar Blaze. Android é complementar após estabilização da web.
- **D31 — Recuperação.** Backup em JSON versionado e independente da sincronização, com validação estrutural e semântica, prévia e cópia preventiva. Preservar a base anterior em caso de falha. O JSON pode conter informações financeiras sensíveis. Validação de integridade verifica consistência, e a criptografia permanece em avaliação. Não publicar backups financeiros reais no GitHub. Na migração manual, reconciliar saldo inicial, pendências, parcelas futuras, reserva e metas, eliminando sobreposição entre saldo inicial e registros cadastrados.
- **D32 — Planejamento.** A divisão em dez subetapas e a sequência do [plano](PLANO_MODERNIZACAO.md) estão aprovadas. A 02.7 se divide em persistência inicial (02.7-A) e backup e restauração (02.7-B). IndexedDB é o candidato inicial de armazenamento local. A interface e a usabilidade serão validadas progressivamente em cada implementação.

- **D33 — Regras de borda do Financeiro.** Preservar a soma das parcelas em centavos inteiros, distribuindo centavos residuais a partir das primeiras parcelas. Preservar o dia de referência original de cada série de parcelas. Nos estornos entre meses, manter a operação original e registrar o ajuste na data efetiva. Registrar correções históricas intencionais sem introduzir um sistema complexo de auditoria. Impedir resgates superiores à reserva disponível e impedir a duplicidade da operação.
- **D34 — Revisão e autorização.** Refinar os detalhes arquiteturais restantes antes das respectivas implementações. Concluir a revisão integral da documentação antes de solicitar autorização para commit, publicação e PR. A aprovação do planejamento não autoriza a implementação nem a ampliação do workflow.

## Reconstrução seletiva

- **D35 — Estratégia.** Adotar reconstrução seletiva em substituição à refatoração incremental do aplicativo legado. Preservar identidade visual e funcionalidades úteis. Avaliar código por qualidade, utilidade e compatibilidade, usando as classes reaproveitar, adaptar, reescrever, descartar da nova versão e indeterminado. Reconstruir modelo de dados, núcleo financeiro, composição, persistência e estruturas incompatíveis com as regras aprovadas. As funcionalidades cuja retirada foi aprovada ficam fora da nova versão, observadas suas condições de retirada. [Matriz de reaproveitamento](ARQUITETURA.md#matriz-de-reaproveitamento)
- **D36 — Desenvolvimento paralelo.** Preservar o aplicativo original durante o desenvolvimento. Após concluir a atualização documental e obter autorização de implementação, usar `modernizacao/nexo-v2` no mesmo repositório como destino dos PRs intermediários de implementação. A `main` permanece protegida de mudanças funcionais prematuras. A integração definitiva exige validação e autorização específica. Isolar origem web, armazenamento e dados fictícios. A migração manual segue D28 e D31. O fluxo de responsabilidades de D10 e [AGENTS.md](../../AGENTS.md) permanece vigente.
- **D37 — Revisão da 02.1.** Substituir o objetivo de reorganizar o aplicativo existente pela fundação modular paralela, em quatro entregas: 02.1-A fundação isolada, 02.1-B fronteiras arquiteturais, 02.1-C ambiente de validação e 02.1-D consolidação. D32 continua vigente quanto à ordem geral, à divisão da 02.7, a IndexedDB como candidato e à validação progressiva. As decisões financeiras anteriores continuam válidas.
- **D38 — Validação objetiva.** Preservar os testes legados como referência e criar testes de aceitação para as regras novas. Comparar indicadores em funcionalidades, ferramentas e volumes de dados fictícios equivalentes, sem metas arbitrárias de redução de código. Preservar a validação visual em 320, 360 e 390 px. A meta de custo adicional continua em R$ 0,00. Ampliação do workflow depende de autorização específica. [Indicadores e critérios](PLANO_MODERNIZACAO.md#otimização-e-validação)

## Arquitetura multiusuário

- **D39 — Identidade independente (U01).** Preparar o Nexo para múltiplos usuários de uso individual, identificados pelo UID do Firebase.
- **D40 — Acesso restrito (U02).** Admitir somente contas Google previamente autorizadas pelo proprietário. Esta decisão substitui expressamente a restrição anterior de D30 ao UID exclusivo do proprietário. Autenticação e autorização são verificações distintas. As regras de segurança do banco negam por padrão.
- **D41 — Isolamento integral (U03).** Separar por usuário dados financeiros e comerciais, preferências, análises, recomendações, backups e armazenamento local. Integrar módulos somente no contexto do mesmo UID e manter separadas as finanças pessoais e comerciais de cada usuário.
- **D42 — Administração inicial (U04).** Gerir autorizações pelo Firebase. Usuários comuns não podem modificar a lista de autorizações. Na interface normal, a condição de proprietário não concede acesso aos dados de outros usuários. O escopo exclui cadastro público, painel administrativo, compartilhamento financeiro, gestão de funcionários, negócios colaborativos, assinaturas e sistema complexo de permissões.
- **D43 — Fases e custo (U05).** A fase 02 prepara fronteiras para o isolamento futuro. A fase 03 define, implementa e valida autenticação e autorização. Manter Firebase Spark como candidato em projeto separado da barbearia, com meta de R$ 0,00 adicional. Avaliar o consumo real das cotas compartilhadas antes de ampliar o acesso. Blaze e serviços pagos permanecem fora do escopo.

## Consolidação da fundação modular

- **D44 — Uso proporcional dos níveis de IA.** ChatGPT usa Médio por padrão, Instant em tarefas simples e Alto em tarefas críticas. Codex usa Médio por padrão, Baixo em tarefas simples, Alto em tarefas críticas e Extra Alto apenas excepcionalmente, com justificativa. Nikola recomenda o nível antes das atividades relevantes. Manter prompts objetivos, evitar repetição desnecessária de contexto e solicitar autorização antes de adquirir créditos. A divisão de D10 permanece vigente.
- **D45 — Infraestrutura proporcional.** Manter testes, CI e evidências no rigor suficiente para proteger o projeto. Evitar complexidade ou consumo de recursos sem benefício demonstrável e manter a meta de custo adicional zero. Serviços pagos exigem autorização.
- **D46 — Encerramento da fundação.** Concluir a 02.1-D após integração documental autorizada, revisão final pós-merge e validação de um bundle contendo as referências oficiais da `main` e da `modernizacao/nexo-v2`. Preservar os dois bundles anteriores. A 02.2 exige autorização própria. [Procedimento planejado](REGISTRO_TECNICO.md#backup-planejado-da-fundação)

## Núcleo financeiro e operações monetárias

- **D47 — Representação monetária.** Usar `Number` em centavos inteiros, com limite absoluto de 99.999.999.999 centavos (R$ 999.999.999,99). Validar operandos e resultados como inteiros seguros. Valores genéricos admitem zero e negativos. Lançamentos exigem pelo menos um centavo. A conversão textual usa vírgula decimal e até duas casas decimais. Rejeitar entradas inválidas e separadores de milhares, sem arredondamento silencioso. Máscaras pertencem às interfaces futuras. Bibliotecas monetárias exigem necessidade demonstrada e autorização. As restrições de reservas e retiradas comerciais permanecem nas respectivas etapas.
- **D48 — Parcelamentos.** Permitir uma quantidade inteira personalizada de uma a 120 parcelas, cada uma com pelo menos um centavo. Distribuir os centavos residuais a partir das primeiras parcelas e preservar exatamente o total. Juros automáticos e financiamentos complexos ficam fora desta entrega. D16 e D33 continuam vigentes.
- **D49 — Datas brasileiras.** Receber e apresentar DD/MM/AAAA. Usar AAAA-MM-DD internamente, com validação de data civil gregoriana e sem dependência de fuso horário. Preservar o dia original de referência dos vencimentos. A faixa técnica é 0001 a 9999, sem nova restrição de negócio. A criação, edição e cancelamento completos de séries ficam para a etapa correspondente.
- **D50 — Contratos e isolamento defensivo.** Usar funções puras compartilháveis, contratos explícitos e adaptadores proporcionais aos consumidores reais. Validar a titularidade antes de acessar ou processar os dados retornados. Distinguir ausência, resposta incompatível, valores inválidos e falha do adaptador. Isolar contextos fictícios e evitar compartilhamento indevido de estado mutável. O adaptador em memória é experimental e fica restrito a essa prova de contrato. Persistência real, autenticação e autorização de produção ficam para etapas próprias.
- **D51 — Encerramento da 02.2.** Exigir implementação aprovada, revisão independente, CI oficial aprovado, integração funcional autorizada e integração e revisão final da consolidação documental. Preservar os três bundles existentes, sem gerar um quarto nesta rodada. A 02.7-A exige planejamento e autorização próprios. [Estado e critérios de saída](PLANO_MODERNIZACAO.md#022--núcleo-financeiro-e-operações-monetárias)

## Fundação da persistência local

- **D52 — Persistência local.** Adotar IndexedDB como base da persistência local da V2, com banco `nexo-v2`, versão inicial 1 e armazenamento independente do legado. A implementação atual usa o object store `installment-previews`, com chave `ownerId`, e se limita às prévias de parcelamento.
- **D53 — Integridade transacional.** Confirmar gravações somente após a conclusão da transação. Usar revisões inteiras seguras para detectar conflitos e impedir sobrescritas concorrentes. Solicitar durabilidade `strict` quando suportada, preservando a alternativa de compatibilidade implementada. A solicitação não garante durabilidade absoluta.
- **D54 — Validação defensiva.** Validar titularidade, versão, revisão, entrada e resposta do adaptador. Rejeitar registros incompatíveis sem substituição destrutiva. Uma divergência detectada na resposta após a gravação não implica cancelamento da transação já concluída. Não executar rollback compensatório automático.
- **D55 — Escopo das evidências.** Reconhecer os testes reais de IndexedDB com dados fictícios. O isolamento por contexto tem escopo distinto de autenticação e autorização reais. Registrar quota e indisponibilidade induzidas e as limitações de durabilidade, validação em dispositivos físicos e Android, reabertura offline da aplicação e recuperação de dados.
- **D56 — Encerramento da 02.7-A.** Exigir implementação aprovada, CI oficial, integração funcional autorizada, revisão independente pós-merge, integração documental autorizada e revisão final. Preservar os três bundles existentes, sem gerar outro nesta rodada. A 02.3 exige planejamento e autorização próprios. [Estado e critérios de saída](PLANO_MODERNIZACAO.md#027--persistência-local-e-backup)

## Questões para revisão

- **P01 — Hub e Compras.** Manter em avaliação até existir uma necessidade demonstrada. A arquitetura de app único foi decidida em D18.
- **P04 — Detalhes de produto e operação.** Provedor de IA, regras específicas de migração, configuração final de sincronização e detalhes de apresentação ou reversão ainda precisam de validação. A direção aprovada consta em D19–D31.
- A aprovação das regras recentes não altera retroativamente os documentos legados. Consulte as divergências no [relatório técnico](AUDITORIA_TECNICA.md) e as propostas numeradas ao final do [plano](PLANO_MODERNIZACAO.md).
