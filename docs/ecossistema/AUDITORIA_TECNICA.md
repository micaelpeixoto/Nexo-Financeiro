# Auditoria técnica consolidada — fase 01

Base oficial da consolidação: `6efc5e9ddd24a0a8e6960389f0c233eb662bf995`. Entre esta base e a anterior, o PR #2 acrescentou apenas o workflow web. A fase 00 foi concluída com o PR #1. O encerramento oficial da fase 01 exige revisão documental concluída, PR aprovado, integração à main e verificação posterior da integridade da main.

**Evidência estática** descreve o Git, as configurações e o código inspecionado. **Execução** descreve comandos que realmente rodaram. **Pendente** indica comportamento a verificar. As decisões aprovadas ficam em [DECISOES.md](DECISOES.md). O histórico e os resultados reproduzíveis ficam em [REGISTRO_TECNICO.md](REGISTRO_TECNICO.md).

## 01.1 — Arquitetura e dependências

- **Evidência estática.** React e TypeScript são empacotados por Vite. O Android carrega a interface web em WebView e fornece uma ponte de arquivos e notificações. Não foram observados Room e telas financeiras nativas no módulo configurado, embora apareçam no guia histórico. [Entrada React](../../src/main.tsx#L1) · [WebView](../../android/app/src/main/java/com/nexusplanilhas/app/MainActivity.kt#L152) · [Guia legado](../ANDROID_STUDIO_GUIA.md#L18)
- **Alta.** A coordenação de tela, regras e persistência converge em App e no estado monolítico. Extrair regras testáveis e limitar dependências por módulo. **Média.** GenAI, Express, dotenv e Motion ficaram sem consumidores diretos identificados. esbuild direto está fora da faixa opcional do Vite. Validar usos e ferramentas antes de qualquer remoção. [Estado](../../src/App.tsx#L68) · [Tipos](../../src/types/index.ts#L196) · [Dependências](../../package.json#L13)
- **Direção aprovada.** Prioridade web, reaproveitamento seletivo e Android complementar. A leitura estática não comprovou que uma dependência possa ser removida sem regressão.

## 01.2 — Integridade, persistência e segurança

- **Alta.** Excluir uma conta deixa referências para o ID antigo e permite remover a última conta. A exclusão de categoria com destino ausente pode deixar lançamentos órfãos. Aportes registram despesa e progresso em estados separados, com risco de divergência após editar ou excluir a despesa. [Exclusões](../../src/App.tsx#L687) · [Aportes](../../src/App.tsx#L601)
- **Alta.** A importação aceita objetos parciais com validação mínima e pode substituir o estado antes da confirmação de gravação. O armazenamento escolhe entre cópias por horário e pode gravar dados iniciais antes da hidratação. Corridas, perda após fechamento e recuperação de anexos são hipóteses a reproduzir. [Importação](../../src/utils/export.ts#L65) · [Hidratação](../../src/utils/storage.ts#L96) · [Gravação](../../src/utils/storage.ts#L291)
- **Alta.** O PIN usa Base64 reversível e protege a interface. O estado de bloqueio nasce da cópia inicial e não é recalculado após hidratação. O JSON exportado inclui configurações. **Média.** Envelopes têm código e campos residuais. [PIN](../../src/components/SettingsView.tsx#L132) · [Abertura](../../src/App.tsx#L91) · [Modelo residual](../../src/types/index.ts#L119)
- **Direção aprovada.** Preservar os dados, validar restauração integralmente, usar backup preventivo e migrar manualmente depois de validar a nova versão. Não reativar envelopes. Retirada do PIN condicionada à autenticação e à segurança local. Nenhum caso de armazenamento, perda ou reabertura foi executado nesta subetapa.

## 01.3 — Lógica financeira e testes

- **Alta.** Orçamento percentual do legado inclui receitas pendentes e fallback de renda. A configuração única pode alterar a leitura histórica. A linha virtual de saldo anterior pode compor receitas no extrato. Aportes como despesas distorcem a leitura de patrimônio. [Base](../../src/utils/calculations.ts#L242) · [Histórico](../../src/App.tsx#L406) · [Saldo no extrato](../../src/components/TransactionsView.tsx#L94)
- **Média.** Recorrência semanal e anual são oferecidas, mas o gerador usa meses. Parcelamento tem atalhos fixos e a suíte não caracteriza centavos residuais nem edição de série. Recomenda-se reaproveitar o calendário e cálculos puros validados, com novos testes em centavos. [Recorrências](../../src/App.tsx#L290) · [Parcelas](../../src/utils/calculations.ts#L1110) · [Teste legado](../../src/utils/calculations.test.ts#L120)
- **Execução.** 17 casos aprovados com Node 24 e carregador temporário de imports em cópia isolada. A suíte cobre casos do legado, entre eles fallback de renda e cartão. A divergência histórica entre 17 e 18 segue sem causa esclarecida. A execução oficial via tsx veio na 01.5.1.
- **Direção aprovada.** Data efetiva, orçamento por recebimentos efetivos, transporte sem nova receita, centavos inteiros e reserva como movimentação patrimonial. Os testes legados não validam essas novas regras.

## 01.4 — Interface e experiência

- **Evidência estática.** Identidade carmim, escura e branca, barra inferior, botão central e formatação brasileira oferecem base para reaproveitamento. **Alta.** Projeção ocupa o destaque de saldo e a baixa não coleta data efetiva. **Média.** Restauração sem prévia, semântica desigual de modais, áreas de toque e texto pequeno exigem revisão. [Paleta](../../src/index.css#L26) · [Painel](../../src/components/DashboardView.tsx#L177) · [Baixa](../../src/components/TransactionsView.tsx#L591)
- **Adendo de relatórios.** O resumo realizado, o gráfico por mês, a distribuição por categoria e a planilha podem alimentar Resumo Financeiro, Evolução Financeira e Demonstrativo Financeiro. O CSV muda de conjunto conforme a aba. A evolução pode recalcular o mês inteiro no filtro diário. Retirar futuramente a retrospectiva, imagem e relatórios específicos de contas e cartões. Nenhuma dependência npm foi confirmada como exclusiva dos dois modais. Confete ainda é usado em Metas. [Relatórios](../../src/components/ReportsView.tsx#L133) · [Imagem e CSV](../../src/utils/export.ts#L87)
- **Direção aprovada.** Saldo livre primeiro, Metas na barra, Reserva e Metas na tela, períodos definidos e CSV preservado. A interface não foi renderizada; legibilidade, toque, teclado, contraste e acessibilidade seguem pendentes.

## 01.5 — Web, PWA e Android

- **Execução limitada.** Cloud Debian 13.7, Node 24.22.3, npm 11.19.1 e runtime OpenJDK 21.0.13. Bun, ferramentas locais do projeto, Gradle e SDK Android não estavam disponíveis. O teste de wrapper falhou pelo JAR ausente. Sockets locais e Chromium headless ficaram bloqueados. A suíte alternativa passou novamente com 17 casos.
- **Web/PWA, gravidade média.** O fonte web não liga um manifesto nem registra service worker. IndexedDB e localStorage guardam dados, com reabertura offline ainda não provada. Fontes externas, origem, atualizações, HTTPS e instalação exigem validação. [Entrada web](../../index.html#L11) · [Vite](../../vite.config.ts#L6)
- **Android, gravidade alta para distribuição.** Wrapper incompleto, daemon configurado para JVM 25, release com assinatura de debug e APK sem proveniência comprovada. A comparação estática encontrou 123 arquivos comuns idênticos em assets/www, oito exclusivos do APK e dois marcadores exclusivos do checkout. Integridade do ZIP não prova assinatura, build ou atualização segura. [Gradle](../../gradle/gradle-daemon-jvm.properties#L12) · [Assinatura](../../android/app/build.gradle.kts#L23)
- **Direção aprovada.** Actions com runner padrão, Pages só para demonstrador fictício, avaliar Firebase Hosting clássico no Spark, Android após estabilidade web. Sem Firebase, publicação, build Android ou validação mobile nesta auditoria.

## 01.5.1 — GitHub Actions

- **Execução.** Run inicial falhou com Bun 1.3.10 e lockfile v2. A segunda execução, com Bun 1.4.0, instalou 184 pacotes com lockfile congelado e aprovou, TypeScript 7.0.2, 17 testes via tsx e Vite 8.3.7 isolado. Lockfile e assets Android passaram nos dois controles de integridade. [Run inicial](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46234586271) · [Run aprovado](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46235025639)
- **Bloqueio resolvido da linha de base.** NEXO-006 foi contornado com troca apenas do pin. **Manutenção.** Avisos do carregador Vite e da ação Setup Bun permanecem não bloqueantes. A divergência de esbuild não falhou no build observado.
- **Resultado autorizado.** O proprietário aprovou o merge do PR #2. O run bem-sucedido foi no commit do PR e validou a versão atual do código web. Não comprova APK, PWA ou comportamento em aparelho. [Workflow](../../.github/workflows/validate-web.yml#L9) · [PR #2](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/2)

## 01.6 — Arquitetura e expansão

- **Comparação analítica.** Repositórios separados isolam publicações à custa de operação duplicada. Monorepo melhora coordenação, mas ainda tem múltiplos apps. App modular oferece um fluxo web e de autenticação para o uso pessoal, exigindo fronteiras verificáveis.
- **Alta.** Sincronizar saldos inteiros por última escrita, misturar caixa com carteira ou repetir operações de integração pode comprometer dados. Usar contratos, IDs estáveis, validação, confirmação e transações para operações vinculadas. Cache remoto, regras de segurança e cotas devem ser validados no piloto.
- **Direção aprovada.** As doze decisões estão em D18–D29. Validação local precede o Firestore. As projeções de consumo são estimativas. Nenhuma integração Firebase, teste de regras ou hipótese de concorrência foi executada. [Arquitetura](ARQUITETURA.md)

## Divergências históricas preservadas

Os seis documentos legados mantêm seu conteúdo. O guia Android mistura arquiteturas e versões de SDK, Gradle e Java. O modelo de dados menciona envelopes fora do fluxo atual. As regras antigas de orçamento e carteira descrevem parte do comportamento observado, com diferenças no comprometido, na sobra por dia e no tratamento de aportes. As diretrizes de desempenho mencionam uso de threads para exportação sem comprovação. O roadmap legado é referência de intenções. Para comportamento futuro, usar [DECISOES.md](DECISOES.md).

## Pontos para aprovação

- **R1.** Concluir a revisão integral do pacote e do diff. O proprietário autorizou os refinamentos finais, o commit, a publicação da branch e a abertura do PR. O merge depende de revisão independente e nova autorização expressa.
- **R2.** A sequência da fase 02 e a divisão da 02.7 estão aprovadas. Revisar separadamente os detalhes restantes do plano e autorizar o início da fase 02 após a integração documental. [Plano](PLANO_MODERNIZACAO.md)
