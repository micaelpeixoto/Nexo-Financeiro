# Arquitetura do Ecossistema Nexo

## Direção aprovada

Um aplicativo web com módulos internos. A escolha reduz a quantidade de repositórios, sessões, builds e publicações a administrar pelo celular. Um monorepo com apps independentes é opção se surgirem necessidades concretas de implantação separada. Repositórios independentes são adequados quando houver também governança separada. A reconstrução seletiva é a estratégia aprovada para o Financeiro. O aplicativo original permanece como referência e continua disponível durante a modernização. [D18–D29 e D35–D38](DECISOES.md)

```mermaid
flowchart TD
  A[Aplicativo web] --> F[Financeiro pessoal]
  A --> V[Vendas e caixa comercial]
  A --> I[Inteligência]
  I --> L[Contratos de consulta]
  L --> F
  L --> V
  F --> X[Operações vinculadas]
  V --> X
  F --> P[Armazenamento por módulo]
  V --> P
  X --> P
  P --> B[Backup JSON independente]
  P -. avaliação posterior .-> S[Firestore Spark]
```

## Fundação web implementada na 02.1

| Área | Implementação na árvore integrada do PR #10 |
|---|---|
| Legado | Aplicativo original preservado. O desenvolvimento validado usa `127.0.0.1:3000` e o cache `node_modules/.vite`. |
| Entrada V2 | `v2/index.html` e `v2/src/app/main.tsx` compõem a entrada independente. `vite.v2.config.ts` define `127.0.0.1:3001` com porta estrita e cache `v2/.vite-cache`. |
| Fundação visual | `v2/src/app/Foundation.tsx` e `styles.css`. Layout responsivo validado em 320, 360 e 390 px com fontes externas permitidas e bloqueadas. |
| Fronteiras | `v2/src/app/` compõe a entrada. Em `v2/src/modules/financeiro/`, `domain/sample.ts` contém `Sample` e a função pura de seleção. `application/read-sample.ts` recebe `UserContext` e `SampleReader` e coordena a consulta. `application/read-sample.test.ts` valida as fronteiras com um leitor de teste. |

A validação real comprovou a separação entre as origens web, a coexistência e o isolamento de marcadores fictícios em localStorage e IndexedDB. Na fundação 02.1, os marcadores foram usados apenas para validação. A 02.7-A integrou a persistência experimental das prévias de parcelamento. A 02.3 acrescentou a carteira pessoal no mesmo banco da V2, preservando a origem separada do legado. Autenticação, autorização real por UID e integração Firebase seguem para a fase 03. `UserContext` é um parâmetro fictício de teste de contratos e não oferece proteção de acesso. [Resultados e limitações](REGISTRO_TECNICO.md#fundação-modular-da-021)

## Núcleo financeiro implementado na 02.2

| Caminho | Implementação integrada pelo PR #12 |
|---|---|
| [`v2/src/shared/money/money.ts`](../../v2/src/shared/money/money.ts) | Tipos marcados `Cents` e `PositiveCents`. `cents` e `positiveCents` validam em tempo de execução. `addCents`, `subtractCents` e `compareCents` operam em centavos inteiros. `parseBRLCents` converte texto com exatidão e `formatBRL` exibe BRL. `splitInstallments` usa quociente inteiro e entrega um centavo a mais às primeiras parcelas conforme o resíduo. |
| [`v2/src/shared/dates/civil-date.ts`](../../v2/src/shared/dates/civil-date.ts) | Tipo marcado `CivilDate` e validação por `civilDate`. `parseBrazilianDate` e `formatBrazilianDate` convertem entre DD/MM/AAAA e AAAA-MM-DD. `compareCivilDates`, `isLeapYear` e `daysInMonth` seguem o calendário gregoriano. `monthlyDueDate` usa a data original com o deslocamento em meses. Ajusta ao último dia de meses curtos e volta ao dia original quando possível, independentemente de fuso. |
| [`v2/src/modules/financeiro/application/installment-preview.ts`](../../v2/src/modules/financeiro/application/installment-preview.ts) | `saveInstallmentPreview` valida e calcula a prévia antes de gravar por `InstallmentPreviewStore.save`. `readInstallmentPreview` usa `find` com o `UserContext` existente. `undefined` indica ausência. Um `StoredInstallmentPreview` traz `ownerId` e `input`. A leitura verifica o proprietário antes de acessar a entrada e, se compatível, revalida valor, quantidade e datas. A aplicação rejeita respostas incompatíveis e propaga falhas do adaptador. |
| [`v2/src/modules/financeiro/infrastructure/in-memory-installment-previews.ts`](../../v2/src/modules/financeiro/infrastructure/in-memory-installment-previews.ts) | `inMemoryInstallmentPreviews` implementa o contrato com um mapa independente por instância e uma prévia por contexto fictício. A gravação cria uma entrada validada e a leitura devolve novas cópias do registro e de sua entrada. |

As funções compartilhadas independem de React, Firebase e APIs de armazenamento. Os contratos da 02.1-B permanecem vigentes. A prévia da 02.2 demonstrou o contrato síncrono em memória. A 02.7-A preservou esse contrato e integrou um contrato assíncrono de persistência para a mesma prévia experimental. A 02.3 passou a usar essas funções na carteira pessoal experimental. O controle de acesso de produção pertence à fase 03. [Registro técnico](REGISTRO_TECNICO.md#núcleo-financeiro-da-022)

## Limites e organização

- **Financeiro** controla carteira pessoal, recebimentos, gastos, orçamentos, reserva, metas, recorrências e relatórios pessoais. **Vendas** controla clientes, produtos, estoque, compras para revenda, venda, dívida, custo, lucro, caixa e reposição. Um módulo não acessa diretamente as tabelas do outro.
- **Inteligência** lê resumos por contratos. Regras determinísticas funcionam sem API. IA generativa e assistência integrada ficam condicionadas às avaliações aprovadas. Compras e Hub separado seguem em avaliação.
- **Comum**: identidade e interface, BRL e centavos, datas civis, identificadores, sessão, adaptadores de armazenamento, entrega de notificações e ferramentas de testes. **Por módulo**: regras, consultas, esquema, validações, critérios de alerta, relatórios e testes de domínio.
- Regras de domínio não importam React, Firebase ou outro módulo. Um coordenador de integração chama operações explícitas. Adaptadores implementam contratos de persistência. Evitar ciclos e o compartilhamento do `DatabaseState` legado. Cada informação tem uma tela principal de consulta.

Estrutura conceitual futura do Financeiro:

```text
src/
  app/                               entrada, composição e navegação
  modules/financeiro/domain/         regras financeiras e tipos do domínio
  modules/financeiro/application/    casos de uso, consultas e contratos mínimos
  modules/financeiro/presentation/   telas, componentes e estados de interface
  infrastructure/                    adaptadores de armazenamento e plataforma
  shared/                            elementos reutilizados por consumidores reais
```

A apresentação chama os casos de uso. Os casos de uso aplicam as regras do domínio e usam contratos para acessar a persistência. O domínio é independente de React, Firebase, APIs de plataforma e outros módulos. Criar diretórios e abstrações à medida que surgirem consumidores reais. A fundação usa origem web e armazenamento separados, com dados fictícios. Integrações Firebase e Android, Vendas e demais módulos ficam para suas etapas.

## Matriz de reaproveitamento

Classificação técnica baseada na auditoria estática anterior à reconstrução. Cada linha indica um candidato e seu critério de validação. Decisões condicionadas, inclusive PIN e Android, permanecem em avaliação. A auditoria original conserva seu contexto histórico. [Evidências da fase 01](AUDITORIA_TECNICA.md)

| Caminho ou grupo | Classe e fundamento | Risco e validação |
|---|---|---|
| `index.html`, `src/main.tsx`, `vite.config.ts` | **Reaproveitar/adaptar.** React e Vite oferecem uma entrada conhecida. Ajustar a composição e a saída ao ambiente paralelo. | Verificar entrada e carregamento sob demanda com build Vite isolado e assets Android intactos. |
| `src/App.tsx` e hooks | **Reescrever** a composição que hoje reúne navegação, estado, efeitos e casos de uso. **Adaptar** hooks de estado visual local conforme o consumidor. | Validar abertura, navegação, formulários e ordem dos efeitos sem replicar estado global monolítico. |
| `src/types/index.ts` | **Reescrever.** O `DatabaseState` é referência do formato legado. O novo modelo precisa de carteira única, datas efetivas e vínculos explícitos. | Conferir IDs, estornos, séries e integridade do esquema e dos vínculos. |
| `src/utils/calculations.ts` — dinheiro, orçamento, saldos e metas | **Reescrever.** Receitas pendentes e fallback entram na base percentual antiga. O aporte legado cria despesa e altera progresso. | Validar centavos inteiros, recebimentos efetivos, transporte sem receita, reserva líquida e conservação do patrimônio em realocações. |
| `calculations.ts` — calendário, parcelas, filtros e sugestões | **Adaptar** calendário, filtros pertinentes e ideias de sugestões determinísticas. **Reescrever** distribuição de parcelas, recorrências e indicadores incompatíveis. | Cobrir fuso, fim de mês, ano bissexto, centavos residuais e edição de futuras pendentes. |
| `src/utils/i18n.ts` | **Reaproveitar/adaptar.** Preservar BRL e datas brasileiras, com conversão de centavos no limite da apresentação. | Conferir zero, negativos, separador decimal e datas civis. |
| `Navigation`, `Header`, `CategoryIcon`, `InfoTipButton`, `DatePresetBar`, `src/index.css` | **Reaproveitar/adaptar.** Preservar navegação útil, iconografia e identidade carmim, escura e branca. Ajustar filtros, foco e espaçamentos. | Verificar fontes indisponíveis, contraste, teclado, toque e áreas seguras em 320, 360 e 390 px. |
| `DashboardView`, `TransactionsView`, `TransactionFormModal`, `TransactionDetailModal`, `BudgetsView`, `GoalsView` | **Adaptar** elementos visuais aproveitáveis e **reescrever** comandos e apuração. Telas atuais calculam parte dos indicadores localmente. | Conciliar saldo livre, baixas, estornos, histórico de orçamento e destino de saldo residual de metas. |
| `ReportsView`, `CalendarView` | **Adaptar** tabela, evolução e navegação de datas. **Reescrever** apuração conforme as regras novas. | Conciliar tabela, gráficos e CSV sob os mesmos filtros. Separar saldo inicial, recebimentos, despesas, aportes e resgates. |
| `SettingsView`, `OnboardingModal`, `DetailedGuideModal` e demonstração | **Adaptar.** Reaproveitar configuração, orientação e redefinição protegida onde forem úteis. | Verificar confirmação de ações destrutivas e isolamento da demonstração. Atualizar ajuda para carteira única. |
| `src/utils/storage.ts` | **Reescrever.** Hoje o estado completo pode ser gravado em IndexedDB e localStorage em momentos distintos. A 02.7-A passou a usar IndexedDB como base local da V2, inicialmente para prévias de parcelamento. | Validar confirmação, versões, falha, quota, duas abas, reabertura e recuperação em armazenamento separado. |
| `src/utils/export.ts` | **Adaptar** CSV e mecânica de download. **Reescrever** restauração e validação de esquema. **Descartar da nova versão** a geração de imagens. | Testar prévia, vínculos, cópia preventiva, cancelamento e restauração íntegra de dados fictícios. |
| `notifications.ts`, `SecurityLockModal` e PIN em `SettingsView` | **Adaptar** notificações. **Indeterminado** para o mecanismo de segurança novo. O PIN legado usa Base64 reversível. | Testar deduplicação e permissões. Retirada do PIN depende da validação de autenticação, autorização e proteção local. |
| `EnvelopesModal`, `CategoriesAccountsView`, `YearWrappedModal`, `ShareMonthModal`, anexos, contas e cartões | **Descartar da nova versão** nas partes cuja retirada foi aprovada. Preservar código de referência e dados no original. | Conferir que o legado permanece consultável e que os fluxos novos independem desses cadastros. |
| `SubscriptionsModal` | **Indeterminado.** Verificar se as recorrências já atendem à necessidade. | Avaliar detecção e falsos positivos com exemplos fictícios. |
| `package.json`, `bun.lock`, `calculations.test.ts`, `validate-web.yml` | **Reaproveitar/adaptar.** Manter a linha de base web e os 17 testes legados como referência. Criar testes de aceitação separados. | Confirmar usos antes de retirar dependências candidatas. Ampliação do workflow exige autorização específica. |
| `android/`, Gradle e `scripts/sync-android-assets.mjs` | **Reaproveitar** como referência do legado. **Indeterminado** para reaproveitamento no novo APK. | Após estabilização web, validar build, assinatura, atualização preservando dados, arquivos e notificações no aparelho. |

A revisão estática apontou código residual de envelopes, duplicação na troca de status e cálculos repetidos entre telas. O efeito em desempenho exige medição. Dependências sem importação direta identificada também exigem verificação de scripts, plugins e usos transitivos antes de eventual retirada. [Plano de medição](PLANO_MODERNIZACAO.md#otimização-e-validação)

## Contratos financeiros

As operações desta seção descrevem contratos planejados para etapas posteriores.

| Ação | Regra conceitual |
|---|---|
| Aporte pessoal e devolução de capital | Movem carteira e caixa e ajustam capital aportado. Devolução não é lucro nem Salário ou Extra. |
| Comprar estoque | Aumentar quantidade e custo, com saída de caixa quando pago. Calcular custo médio ponderado a partir de quantidade e custo anteriores mais a entrada. |
| Vender | Reconhecer venda e custo na entrega. À vista aumenta caixa; fiado aumenta o recebível. Fixar o custo da venda para preservar o histórico, mesmo com compras futuras. |
| Receber fiado | Aumentar caixa e reduzir o recebível uma vez, por pagamento parcial ou integral. Não repetir receita ou custo. |
| Apurar lucro | Receita líquida menos custo vendido dá lucro bruto. Abater despesas operacionais para o resultado líquido gerencial. Caixa, lucro e estoque são indicadores distintos. |
| Retirar lucro | Limitar ao caixa e ao lucro disponível; alertar sobre compromissos e reposição. Retirada efetiva entra em Extra e na base percentual pessoal. Reinvestimento no negócio não é nova receita pessoal. |
| Estorno | Vincular ao original. Ajustar caixa ou dívida conforme o caso. Repor estoque somente se a devolução for aproveitável, conciliando o custo com a venda original. |

A operação vinculada tem ID estável, dados e estado. Reenvio com o mesmo ID e conteúdo devolve o resultado existente; ID igual com conteúdo diferente gera conflito. Consultar a operação e as revisões relevantes, validar caixa, estoque ou recebível e confirmar os efeitos juntos. Falha deixa o estado anterior ou permite recuperar o resultado já confirmado. Não executar efeitos externos dentro de uma transação que possa ser repetida.

Para verificação futura, partir de R$ 1.000 pessoais, aportar R$ 300, comprar 10 unidades a R$ 20, vender duas à vista por R$ 70 e três fiadas por R$ 120, receber R$ 50 e pagar R$ 15 de custo operacional. Esperado: caixa R$ 205, recebível R$ 70, estoque de cinco unidades a R$ 100, lucro bruto R$ 90 e líquido R$ 75. Retirar R$ 40 de lucro e devolver R$ 50 de capital deixa carteira em R$ 790, caixa em R$ 115 e apenas R$ 40 elegíveis como Extra. Repetir o recebimento com o mesmo ID mantém os valores. Testar devolução aproveitável e não aproveitável separadamente.

## Persistência das prévias na 02.7-A

- **Contrato assíncrono.** `PersistentInstallmentPreviewStore.find(context)` lê um registro ou retorna `undefined` quando ausente. `save(context, input, expectedRevision)` grava sob revisão esperada e produz o registro confirmado. `close()` encerra a conexão. Os casos de uso validam o contexto fictício e recalculam as parcelas a partir da entrada persistida. [Contrato e casos de uso](../../v2/src/modules/financeiro/application/persistent-installment-preview.ts)
- **Banco e registro.** O banco `nexo-v2` usa versão inicial 1 e armazenamento independente do legado. O object store `installment-previews` tem chave `ownerId`. `PersistedInstallmentPreview` contém `ownerId`, `schemaVersion` literal 1, revisão inteira segura positiva e `input` com total em centavos, quantidade de parcelas e primeiro vencimento. Esse era o esquema experimental inicial. A evolução para a carteira preservou o store e o formato das prévias. [Adaptador de IndexedDB](../../v2/src/modules/financeiro/infrastructure/indexeddb-installment-previews.ts)
- **Concorrência e conclusão.** Revisão esperada zero permite criar apenas um registro ausente. Uma revisão positiva deve corresponder à atual e o incremento deve permanecer seguro. A comparação e a gravação ocorrem na mesma transação `readwrite`. A promessa resolve em `complete`, após o sucesso do `put`. Cancelar antes da conclusão rejeita a operação e preserva o registro anterior no cenário validado. O adaptador solicita `strict` e recorre à assinatura padrão se a opção causar `TypeError`. Isso não garante durabilidade absoluta.
- **Defesa e ciclo de vida.** Valida proprietário antes do conteúdo, além de versão, revisão e entrada. A gravação guarda uma cópia da solicitação para conferir o total, a quantidade e o primeiro vencimento retornados. Uma divergência gera `integrity` e não autoriza rollback compensatório de uma transação já concluída. Esquemas e registros incompatíveis são rejeitados sem substituição destrutiva. `blocked` rejeita a abertura e `versionchange` fecha a conexão. O código distingue ausência em leitura e os erros `invalid-data`, `incompatible-version`, `conflict`, `integrity`, `unavailable`, `blocked`, `closed`, `quota` e `storage-failure`.
- **Limites atuais.** As provas usam prévias e contextos fictícios. A V2 ainda não possui persistência de todos os fluxos, autenticação, sincronização ou migração de dados reais. A reabertura demonstrada preservou o perfil e a origem do Chrome. Operação offline, dispositivos físicos, Android em execução e recuperação por backup seguem sem validação neste marco. [Cenários oficiais](REGISTRO_TECNICO.md#validação-oficial-da-027-a)

## Carteira pessoal implementada na 02.3

- **Domínio e interface.** A carteira local de cada contexto fictício usa centavos inteiros e datas civis do núcleo 02.2. Salário e Extra classificam recebimentos. Despesas, Lazer e Reserva e Metas classificam saídas. Esse último pilar serve à classificação dos lançamentos nesta etapa. A tela oferece saldo livre, formulário, extrato e detalhes com ações explícitas. [Domínio](../../v2/src/modules/financeiro/domain/wallet.ts) · [Interface](../../v2/src/modules/financeiro/presentation/WalletPanel.tsx)
- **Saldo e movimentações.** O saldo inicial, separado das receitas, representa o início da data de referência. A apuração inclui as movimentações efetivas desse dia. O sistema exige confirmação para corrigir o saldo inicial e rejeita referência futura ou que sobreponha movimentações existentes. O vencimento pode anteceder a referência quando a data efetiva for válida. Vencimento e baixa ficam separados, e antecipação, pontualidade e atraso são derivados das datas. Pendências e cancelamentos preservam o lançamento sem efeito no saldo.
- **Histórico e reversões.** As baixas são integrais. Desfazer uma baixa corrige seu efeito original e preserva o registro. A ação exige baixa ativa sem reversões vinculadas. Estornos e reembolsos preservam os vínculos, respeitam o saldo reversível da baixa e produzem efeito na própria data efetiva. Saldo e indicadores são calculados pelo histórico. Os ajustes ficam separados de Salário e Extra.
- **IndexedDB v3.** O banco `nexo-v2` preserva `installment-previews`, acrescenta `wallets` a partir da versão 2 e `wallet-attempts` na versão 3. As três coleções usam `ownerId` como chave. A abertura compartilhada verifica a estrutura e aborta upgrades incompatíveis. O registro de carteira reúne operações, versão, titularidade e revisão. Os adaptadores preservam a conclusão transacional e os tratamentos da 02.7-A. [Banco e migrações](../../v2/src/modules/financeiro/infrastructure/nexo-database.ts)
- **Recuperação e concorrência.** A tentativa guarda ID, operação, data de envio e revisão esperada em coleção separada. A aplicação valida a titularidade, o esquema, o histórico, as revisões e os vínculos antes de apresentar a ação recuperada. Confirmar exige ação explícita. O contrato compara ID, conteúdo e revisão na transação, reconhece confirmações anteriores e bloqueia conflitos. Descartar uma tentativa confirmada em outra aba preserva a movimentação. [Contrato](../../v2/src/modules/financeiro/application/wallet-store.ts) · [Adaptador](../../v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts)
- **Fronteiras validadas.** Legado e V2 funcionaram simultaneamente em origens separadas e mantiveram independência operacional nos dois sentidos. As evidências cobrem dados e contextos fictícios, preservação das prévias e armazenamento isolado. Autenticação, autorização de produção, sincronização, migração real, recuperação por backup, reabertura offline da aplicação, dispositivos físicos e Android em execução seguem fora da validação. [Validação da carteira](REGISTRO_TECNICO.md#carteira-pessoal-da-023)

## Orçamento e planejamento mensal da 02.4

- **Domínio.** O motor calcula Despesas, Lazer e Reserva e Metas em centavos inteiros. O modo fixo usa valores não negativos. O percentual exige soma exata de 100% em centésimos de ponto percentual, aceita zero por pilar e distribui centavos pelo método dos maiores restos, com desempate na ordem dos pilares. Os modos são independentes. A base percentual usa recebimentos líquidos efetivos do mês, descontados seus estornos pela data efetiva e com piso zero. Saldos inicial e anterior, pendências e estimativas ficam fora da base. [Motor de orçamento](../../v2/src/modules/financeiro/domain/budget.ts)
- **Indicadores.** Planejado é o teto. Realizado reúne despesas efetivadas no mês, líquidas das reversões do pilar original. Comprometido reúne despesas pendentes por vencimento. Restante é a diferença do planejado menos realizado e comprometido. Baixas evitam dupla contagem e atrasos de meses anteriores aparecem separadamente. Saldo livre é um indicador da carteira. Os limites orientativos por dia útil e corrido incluem hoje quando aplicável, truncam frações de centavo e ficam indisponíveis quando faltam configuração ou dias. O excesso reduz a orientação de gasto a zero. O teto fixo acima da base gera alerta e permite confirmação.
- **Aplicação e apresentação.** O contrato valida registros, operações e respostas. A apresentação relê carteira e orçamento na consulta e na revisão, recuperação ou confirmação. Só disponibiliza totais e ações após validação. A vigência pode ser mensal ou contínua. Prevalece o início aplicável mais recente e, com mesmo início, a revisão aplicável mais recente. Uma vigência contínua preserva as configurações futuras. Mudanças históricas mostram o alcance e exigem confirmação explícita e justificativa. A configuração fica no histórico e os indicadores refletem a carteira validada. [Contrato](../../v2/src/modules/financeiro/application/budget-store.ts) · [Interface](../../v2/src/modules/financeiro/presentation/BudgetPanel.tsx)
- **Infraestrutura.** Na 02.4, o IndexedDB v4 acrescentou `budgets`, com chave de titular e histórico versionado, mantendo `installment-previews`, `wallets` e `wallet-attempts`. A abertura valida o esquema anterior e rejeita incompatibilidades sem substituição destrutiva. O adaptador mantém tentativas separadas das confirmações, compara revisões na transação e confirma em `transaction.complete`. Operações idênticas são reconhecidas mesmo após revisões posteriores. O mesmo identificador com conteúdo divergente gera conflito. [Esquema](../../v2/src/modules/financeiro/infrastructure/nexo-database.ts) · [Adaptador](../../v2/src/modules/financeiro/infrastructure/indexeddb-budgets.ts)
- **Recuperação.** A confirmação de tentativa pendente consulta a data civil também na transação. Se o mês se tornou histórico, ficam disponíveis o descarte consciente e uma nova correção com justificativa e outro identificador. Uma operação já confirmada continua reconhecível. O isolamento exercitado usa contextos fictícios. Autenticação real, sincronização e restauração completa pertencem às etapas próprias. [Evidências da 02.4](REGISTRO_TECNICO.md#orçamento-e-planejamento-mensal-da-024)

## Reserva geral e metas da 02.5

- **Domínio.** A carteira projeta em centavos inteiros o patrimônio e sua distribuição entre saldo livre, reserva geral e metas. Os totais provêm do histórico confirmado. Aportes, resgates e realocações entre reserva e metas movimentam saldos internos. Compras diretas ou baixas integrais de despesas financiadas por uma meta aparecem uma vez no extrato e no realizado do pilar original, pela data efetiva. A baixa reduz a meta e o patrimônio, sem novo débito do saldo livre. Reversões vinculadas recompõem o destino aplicável e ajustam o realizado na data da reversão. [Projeção da reserva](../../v2/src/modules/financeiro/domain/reserve.ts) · [Carteira](../../v2/src/modules/financeiro/domain/wallet.ts) · [Orçamento](../../v2/src/modules/financeiro/domain/budget.ts)
- **Aplicação e apresentação.** A consulta explícita e a mudança de mês releem o registro e a tentativa da carteira. O painel só exibe saldos, indicadores e ações após validação. A revisão resolve vínculos e valores pelo histórico e mostra origem, destino, data, saldos resultantes e saldo residual no encerramento. O indicador mensal usa os aportes do saldo livre menos as devoluções a ele, com percentual sobre recebimentos líquidos efetivos positivos. A confirmação é explícita e reconhece operações já confirmadas em outra aba. [Contrato](../../v2/src/modules/financeiro/application/wallet-store.ts) · [Painel](../../v2/src/modules/financeiro/presentation/ReservePanel.tsx)
- **Infraestrutura.** O IndexedDB v5 conserva `installment-previews`, `wallets`, `wallet-attempts` e `budgets`, com as chaves e os índices anteriores. A abertura valida o esquema, encerra a conexão em `versionchange` e rejeita versão antiga depois da migração. A carteira e as tentativas são lidas no mesmo escopo transacional. Confirmar compara titularidade, revisão e conteúdo canônico, grava a operação completa atomicamente e responde após `transaction.complete`. O descarte remove apenas a tentativa correspondente. A aplicação reconhece a repetição idêntica sem duplicar o efeito e rejeita conteúdo divergente com o mesmo ID. [Banco](../../v2/src/modules/financeiro/infrastructure/nexo-database.ts) · [Adaptador](../../v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts)
- **Evidências.** O CI verificou a navegação, a atualização e a recuperação entre abas, a migração v4 → v5 e o bloqueio de cliente v4, com contextos fictícios. [Registro técnico](REGISTRO_TECNICO.md#reserva-geral-e-metas-da-025)

## Parcelamentos e recorrências da 02.6

- **Histórico e identidade.** A carteira registra eventos de criação, edição, cancelamento e encerramento na mesma sequência de operações confirmadas do titular. Cada série tem um ID e cada ocorrência deriva seu ID do ordinal estável da série. A regra de criação é versionada. Cada operação coletiva avança uma revisão, e sua abrangência fica no histórico. [Domínio de séries](../../v2/src/modules/financeiro/domain/series.ts) · [Projeção da carteira](../../v2/src/modules/financeiro/domain/wallet.ts)
- **Centavos e calendário.** O parcelamento divide um total em até 120 parcelas, com ao menos um centavo por parcela. As primeiras recebem os centavos residuais e a soma inicial é exata. As recorrências de despesa são mensais ou anuais, com valor por ocorrência e término nominal opcional e inclusivo. A projeção resolve o período consultado a partir da âncora civil, usa o último dia em meses curtos e retoma o dia de origem quando possível. Consultas e páginas de atrasos derivam pendências sem gravar ocorrências por antecipação.
- **Alterações e rastreabilidade.** A edição individual mantém ID e ordinal e pode alterar valor, descrição e vencimento vigente. As operações coletivas usam ordinal e data de corte e preservam exceções individuais nas edições e nos cancelamentos coletivos. O encerramento suprime ocorrências futuras elegíveis e cancela apenas as exceções explicitamente abrangidas. Ocorrências com histórico de baixa, inclusive baixa desfeita, conservam a proteção na série. A revisão mostra intervalos, termos anteriores e propostos, totais definidos e motivos de preservação. O extrato apresenta os eventos e os vínculos de baixa e reversão. [Interface](../../v2/src/modules/financeiro/presentation/SeriesPanel.tsx)
- **Efeitos financeiros.** Carteira e orçamento usam a mesma resolução de ocorrências. As pendências elegíveis integram o comprometido pelo vencimento vigente. Baixas entram no realizado pela data efetiva e ajustes pela data da reversão. A primeira baixa de uma ocorrência virtual fixa seu vínculo na mesma operação. Pagamentos por meta e reversões vinculadas reaproveitam D69, com contabilização única no pilar e no patrimônio. Os totais nominais de séries com término definido são separados do realizado. Recorrências abertas exibem os totais conhecidos e deixam os demais indefinidos.
- **Persistência e confirmação.** O IndexedDB v6 conserva `installment-previews`, `wallets`, `wallet-attempts` e `budgets`. O upgrade valida a estrutura sem regravar registros compatíveis, fecha conexões em `versionchange` e rejeita a abertura por cliente v5 após a migração. Registros novos de série usam esquema 3 na carteira e nas tentativas. A revisão apresenta uma tentativa já persistida separadamente. Confirmação ou descarte exige ação explícita. A recuperação relê validade, titularidade, revisão e conteúdo da mesma tentativa, reconhece confirmações já persistidas e bloqueia conflitos. Mudanças de data que alteram o alvo exigem nova revisão. [Banco](../../v2/src/modules/financeiro/infrastructure/nexo-database.ts) · [Contrato da carteira](../../v2/src/modules/financeiro/application/wallet-store.ts)
- **Respostas assíncronas.** O painel aplica preparação, confirmação, descarte, erros e finalização à sessão de conexão que os iniciou, enquanto ela estiver vigente. O efeito de uma transação já concluída fica no histórico e é recuperado por leitura da sessão atual. Mudanças de tela preservam a escolha de navegação e foco do usuário. [Painel da carteira](../../v2/src/modules/financeiro/presentation/WalletPanel.tsx)
- **Escopo validado.** Os fluxos foram verificados em navegador com dados e contextos fictícios. Autenticação, criptografia, sincronização remota, restauração completa e execução em Android pertencem a outros escopos. [Evidências](REGISTRO_TECNICO.md#parcelamentos-e-recorrências-da-026)

## Persistência, identidade e sincronização

**Sequência aprovada:** validar localmente primeiro, depois avaliar Firestore Spark. O IndexedDB é a base local da V2, com contrato transacional e revisões. A implementação atual cobre as prévias da 02.7-A, a carteira da 02.3, o orçamento da 02.4, a reserva e as metas da 02.5 e as séries da 02.6, com backup e restauração seguros da 02.7-B no IndexedDB v7. Os contratos de Vendas e das operações vinculadas serão definidos conforme seus consumidores.

**Disponibilidade offline.** Na fase 02, a persistência local tem como destino o dispositivo. O escopo já validado abrange as prévias experimentais da 02.7-A e a carteira da 02.3, o orçamento da 02.4, a reserva e as metas da 02.5 e as séries da 02.6 em Chrome. Consultas offline após fechar e reabrir dependem de a aplicação conseguir reabrir e de o armazenamento persistente estar disponível e validado. Na futura integração Firebase, o cache remoto começa em memória e não garante consultas após reabertura. Avaliar cache remoto em disco somente em aparelho confiável. Rascunhos persistentes são armazenados separadamente e não alteram saldos oficiais, estoque ou dívidas. Confirmar operações sincronizadas online, com ação do usuário e revalidação. Após perda de resposta, usar o mesmo ID para consultar ou retomar. O Firestore usa última escrita em mudanças sobre um documento e suas transações falham offline. [Offline](https://firebase.google.com/docs/firestore/manage-data/enable-offline) · [Transações](https://firebase.google.com/docs/firestore/manage-data/transactions)

### Identidade, autorização e isolamento

Na fase 03, o login Google autentica a identidade e o UID do Firebase identifica cada usuário. Ter uma conta autenticada não concede acesso ao Nexo. Apenas contas previamente autorizadas pelo proprietário podem operar. As regras de segurança do banco aplicam negação por padrão e verificam autorização e titularidade para leituras, listagens e gravações. A interface pode refletir essas regras. Usuários comuns não podem modificar a lista de autorizações.

O escopo de cada UID inclui Financeiro, Vendas, clientes, estoque, fiados, reservas, metas, preferências, análises, recomendações, backups e armazenamento local. Carteira pessoal e caixa comercial permanecem separados dentro desse escopo. Operações vinculadas entre módulos exigem o mesmo UID em todos os recursos envolvidos. Transferências, consultas e operações entre UIDs são proibidas.

O proprietário administra autorizações inicialmente pelo Firebase, sem painel administrativo. A interface normal não concede acesso aos dados de outros usuários, inclusive ao proprietário. Administradores privilegiados da infraestrutura Firebase têm capacidades administrativas que não são limitadas pelas regras comuns de segurança do aplicativo. A fase 03 definirá e validará coleções, regras, provisionamento e revogação. Este modelo conceitual deixa o esquema do banco em aberto. [Condições de segurança](https://firebase.google.com/docs/firestore/security/rules-conditions)

Cache, rascunhos, estado em memória e armazenamento persistente devem ficar isolados por usuário. Ao sair ou trocar de conta, encerrar consultas e limpar a visão em memória, garantindo que a próxima sessão não leia o cache ou os rascunhos da anterior. A revogação deve bloquear novos acessos ao banco quando aplicada. Ela não recolhe arquivos já exportados nem garante remoção imediata de dados em dispositivos desconectados. Definir a política de retenção e limpeza na fase 03. A retirada do PIN do legado continua condicionada à validação remota e local. A V2 permanece sem PIN, conforme [D90](DECISOES.md#modernização-da-interface-da-028).

### Critérios de aceite da fase 03

- Permitir que uma conta autorizada leia e grave apenas os próprios dados.
- Bloquear leitura e escrita entre UIDs, listagens fora do escopo, acesso sem autenticação e acesso de contas autenticadas sem autorização.
- Bloquear autoautorização e alterações da lista por usuários comuns. Verificar revogação, inclusive reconexão e tentativa de novo acesso.
- Verificar isolamento de cache, rascunhos e armazenamento local após logout, troca de conta e reabertura.
- Testar exportação e restauração no contexto correto e rejeitar restaurações incompatíveis com esse contexto.
- Aceitar operações entre módulos do mesmo usuário quando válidas e rejeitar vínculos entre UIDs. Testar regras e invariantes no emulador.

**Custo.** Firebase Spark permanece candidato em projeto separado da barbearia. As cotas gratuitas são finitas e compartilhadas por todos os usuários do projeto. A referência da 01.6 para Firestore é de um banco gratuito por projeto, 1 GiB armazenado, 50.000 leituras/dia, 20.000 gravações/dia, 20.000 exclusões/dia e 10 GiB/mês de saída. A estimativa fictícia de 650 leituras e 160 gravações/dia serve como referência histórica. Medir o consumo agregado de consultas, índices, reconexões e armazenamento, além das cotas de Hosting e Auth, antes de ampliar o acesso. A meta é R$ 0,00 adicional, sem Blaze ou serviços pagos. [Cotas](https://firebase.google.com/docs/firestore/quotas)

## Backup integrado e migração

### Backup e restauração segura da 02.7-B

- **Aplicação.** O JSON v1 contém a seção financeira, o contexto local, a data de exportação e o SHA-256 da representação canônica. As chaves dos objetos são ordenadas e a sequência das listas é preservada. A validação confere formato, versão, titularidade, valores, IDs e vínculos. O arquivo representa carteira, orçamento e prévia persistida, incluindo lançamentos confirmados ainda sem baixa e excluindo tentativas não confirmadas. A R01 limita o arquivo a 8 MiB UTF-8, 500.000 nós, profundidade 24, 32.000 operações de carteira e 2.400 alterações de orçamento. [Formato e validação](../../v2/src/modules/financeiro/application/backup.ts)
- **Infraestrutura.** O IndexedDB v7 conserva `installment-previews`, `wallets`, `wallet-attempts` e `budgets` e acrescenta `backup-control` por contexto. O upgrade valida a estrutura, encerra conexões em `versionchange` e bloqueia a abertura pelo cliente v6. A geração protege leituras e gravações contra sessões antigas mesmo com revisões coincidentes. A sequência de mutações detecta alterações entre a prévia e a confirmação. [Banco](../../v2/src/modules/financeiro/infrastructure/nexo-database.ts)
- **Restauração.** A prévia apresenta os dados e efeitos sem gravar. A confirmação explícita revalida estado, contexto e concorrência. A transação guarda a cópia preventiva, substitui o estado financeiro e avança a geração atomicamente. A confirmação aguarda a conclusão da transação e a conferência por releitura. O recibo permite reconhecer restauração já concluída. A recuperação da cópia repete as mesmas verificações. A exportação do estado ativo íntegro permanece disponível se somente a cópia estiver incompatível. A cópia inválida é preservada, com recuperação e substituição bloqueadas. [Adaptador transacional](../../v2/src/modules/financeiro/infrastructure/indexeddb-backup.ts) · [Painel](../../v2/src/modules/financeiro/presentation/BackupPanel.tsx)
- **Escopo e privacidade.** O SHA-256 confere integridade e o JSON permanece legível. Autenticidade e confidencialidade exigem mecanismos próprios. O isolamento por contexto local foi validado com dados fictícios, sem autenticação de contas. A cópia preventiva depende do mesmo armazenamento local. A perda desse armazenamento pode exigir uma exportação externa acessível. Backups financeiros reais devem ficar fora do GitHub. [Evidências](REGISTRO_TECNICO.md#backup-e-restauração-segura-da-027-b)

### Evolução e migração

O formato tem seção por módulo para permitir evolução. Restauração parcial e backup integrado entre módulos futuros dependem de validação própria. Vínculos entre seções exigirão consistência e aviso explícito. Sincronização remota e backup têm finalidades distintas.

Preservar o aplicativo legado e seu backup final. Após validação do novo app, escolher data de corte e cadastrar manualmente saldo inicial, pendências, parcelas futuras, reserva e metas. Conferir totais e evitar duplicidade entre a abertura e lançamentos já contabilizados nela.

## Propostas para aprovação ou validação posterior

- **A1.** Refinar nomes, fronteiras e interfaces antes das respectivas implementações. A arquitetura modular e IndexedDB como base local já estão aprovados.
- **A2.** Definir a política de arredondamento do custo médio, reversões, lucro disponível e conflitos de rascunhos.
- **A3.** Aprovar o piloto, as regras de proteção do cache, o contrato final de backup e o procedimento de restauração parcial antes de ativar sincronização. A data de corte permanece posterior à validação.

## Modernização da interface da 02.8

A camada de apresentação da V2 reaproveita a composição visual original e a identidade aprovada na R05. A navegação inferior por ícones mantém nomes acessíveis e o botão central de adição. Ajuda contextual, gestão de foco e feedback de gravação, falha e recuperação acompanham os fluxos de lançamento, metas e backup.

A consulta mensal usa projeções da V2 e separa realizado, previsto e disponível. Extrato e calendário distinguem vencimento e data efetiva. O Extrato apresenta transferências internas separadamente dos totais de receita e despesa e permite acessar parcelamentos e recorrências pelos detalhes dos lançamentos. O cartão Reserva e Metas compara a economia realizada com a meta mensal, preservando as despesas do pilar em informação separada.

Interfaces reutilizam os contratos financeiros e o IndexedDB v7. O menu Mais reúne saldo inicial, calendário, ajuda, demonstração isolada e backup. O backup continua acessível caso a leitura da carteira falhe. O teste visual em Android físico usou APK experimental com armazenamento separado. [Decisões da 02.8](DECISOES.md#modernização-da-interface-da-028) · [Evidências](REGISTRO_TECNICO.md#modernização-da-interface-da-028)

## Relatórios e inteligência determinística da 02.9

Em **Mais → Relatórios**, as três visões consultam a mesma projeção. O Resumo apresenta receitas e despesas líquidas, resultado, valor guardado e participação dos pilares. A Evolução agrupa os resultados por mês em gráfico bilateral e tabela de valores. O Demonstrativo separa realizado, pendente e transferência, com filtro por seção e exportação do recorte completo. Resultado do período e saldo livre continuam grandezas distintas. [Apresentação](../../v2/src/modules/financeiro/presentation/ReportsPanel.tsx) · [Apuração e CSV](../../v2/src/modules/financeiro/application/reports.ts)

O realizado usa data efetiva e respeita D57. Períodos anteriores à referência são identificados como sem cobertura realizada, e meses cobertos sem movimentos exibem zero. As pendências seguem o vencimento, e as transferências têm efeito zero no resultado. A reserva usa os movimentos efetivos do saldo livre conforme D70. O percentual guardado fica indisponível quando a receita líquida é zero ou negativa. Os agregados usam centavos inteiros com `bigint`. Proporções visuais usam escala comum e a tabela mantém o valor assinado mesmo quando a barra é pequena demais para aparecer.

O adaptador lê carteira, orçamento e versão em uma transação de leitura do IndexedDB v7. Antes de gerar o CSV, a aplicação verifica titular, geração, mutação e dia civil. O CSV preserva valores numéricos com sinal e trata campos textuais que poderiam ser interpretados como fórmulas. A restauração continua pelo fluxo próprio de backup JSON. [Leitura conjunta](../../v2/src/modules/financeiro/infrastructure/indexeddb-reports.ts)

A Inteligência do Momento compartilha com o Início a leitura, a data civil, o orçamento e as projeções. As regras locais selecionam até três cartões e indicam seus destinos no Extrato, Orçamento ou Metas. Dívidas pendentes anteriores à referência da abertura podem aparecer nos alertas. A consulta e as sugestões não gravam operações, e a etapa preserva os contratos e o esquema do banco. [Regras de inteligência](../../v2/src/modules/financeiro/application/moment-insights.ts) · [Decisões](DECISOES.md#relatórios-e-inteligência-determinística-da-029)

## Validação integrada e encerramento da 02.10

A V2 integra boas-vindas, tutorial e manual ilustrado na camada de apresentação. O menu Mais permite reabrir a orientação e acessar a demonstração isolada. O guia tem sete capítulos, índice, navegação direta e cinco imagens WebP com textos alternativos. A preferência local de boas-vindas fica separada da carteira, dos orçamentos e dos backups. O refinamento visual do Gemini seguiu a divisão de responsabilidades de D95.

No Extrato, linhas acionáveis levam aos detalhes das movimentações. Os identificadores e vínculos são consultáveis nos detalhes, com as ações existentes de séries e o retorno de foco ao acionador. O ajuste dos cartões de orçamento conserva moeda, sinal e centavos. As alterações são de apresentação e preservam as regras financeiras, o IndexedDB v7, o isolamento da demonstração e a restauração segura.

O piloto aguarda a devolução do foco após cancelar a recuperação da cópia preventiva e verifica o alvo do clique nativo em Início. A execução oficial cobre persistência, coexistência e seis combinações visuais. A avaliação física refere-se ao APK VAL22. O refinamento posterior do Extrato foi verificado no Chrome gerenciado. [Registro técnico](REGISTRO_TECNICO.md#validação-integrada-e-encerramento-da-0210)
