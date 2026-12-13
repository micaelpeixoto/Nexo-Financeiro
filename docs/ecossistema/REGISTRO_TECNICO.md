# Registro técnico

## NEXO-001 — acesso Cloud
Segundo relato do Codex, ambiente padrão iniciado sem cópia; Git direto falhou no proxy. Integração gerenciada, autorizada pelo usuário, disponibilizou /workspace/Nexo-Financeiro, branch local work, 227 arquivos rastreados. Resolvido na sessão atual; persistência em novas sessões não validada. Sem alterações enviadas ao GitHub.

## NEXO-002 — levantamento documental
Referência informada pelo Codex: 3c5fab9a33809068dceecec31bccc0f02eaf1271; branch work sem upstream; árvore limpa. Seis Markdown, nenhum AGENTS.md encontrado. Guia Android descreve Room/Compose, módulo configurado usa React em WebView. Divergências de SDK, Gradle, Kotlin, JVM; wrapper JAR não localizado, scripts sem permissão de execução. Build web também sincroniza e substitui assets Android. Modelo de dados e regras financeiras incompletos; exclusão de categoria com destino opcional merece investigação; orçamento inclui comprometidos e sobra em dias úteis/corridos. Alegações de threads e extensões futuras não confirmadas. Nenhum teste/build executado no levantamento.

## NEXO-003 — referência de testes
Uma análise preliminar anterior relatou 18 testes. Na cópia de trabalho do commit registrado em NEXO-002, foram contados 17 casos declarados. A divergência segue sem causa esclarecida. O arquivo encontrado nas cópias e no histórico acessível é o mesmo. Os 17 casos executados constituem a referência verificável. Retomar a comparação somente se surgirem novas evidências.

## NEXO-004 — histórico Gemini
Relatório recuperado de prints, transcrição automatizada não integralmente revisada. Histórico anterior à compactação indisponível. Usar como referência de preferências, não evidência definitiva do código.

## NEXO-005 — proxy e publicação alternativa

Git direto no Cloud e acesso ao registry falharam na conexão pelo proxy na porta `8080`. Houve `EPERM` no teste do terminal, mesmo com política Cloud reportada como irrestrita. Desativar temporariamente o AdGuard no dispositivo não mudou o resultado. A causa exata do caminho terminal–proxy não foi isolada. A integração GitHub funcionou por outro canal, sem mudança de rede ou permissões, e publicou os cinco documentos do [PR #1](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/1). Árvore e bytes foram conferidos antes do merge. O commit local original `328cbdd7e942f2b4112a1e144b5f374d4d421a8b` foi restaurado com histórico completo a partir do Git bundle da fase 00. O hash SHA-256 do bundle é `87af7dcf02666c157cd85e4e5c40248b88ae6227620dfe85ee979b9bcd0eea5b`.

## NEXO-006 — Bun e lockfile v2

O [primeiro run do Actions](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46234586271) inicializou as ferramentas, mas Bun 1.3.10 rejeitou o formato com `Unknown lockfile version` sob instalação congelada. O lockfile permaneceu intacto. A segunda execução trocou somente o pin para Bun 1.4.0, cuja versão estável introduziu o formato v2. A instalação, tipos, testes e build passaram. [Notas do Bun 1.4](https://bun.sh/blog/bun-v1.4) · [Execução aprovada](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46235025639)

## Linha de base web validada

| Verificação | Resultado observado no runner Ubuntu 24.04 |
|---|---|
| Node.js e Bun | Node.js 24.22.3 e Bun 1.4.0 |
| Instalação | 184 pacotes com `bun install --frozen-lockfile` |
| TypeScript | 7.0.2, `tsc --noEmit` aprovado |
| Testes | 17 executados e aprovados via tsx 4.23.15, zero reprovados ou ignorados |
| Build | Vite 8.3.7 aprovado, saída externa ao checkout e sem sincronização Android |
| Integridade | Lockfile e assets Android preservados |
| Integração | [PR #2](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/2), merge `6efc5e9ddd24a0a8e6960389f0c233eb662bf995` |

A execução aprovada ocorreu no commit `5360ec9458eec4e0a50847ffb0f1d18d5396d59c` do PR antes do merge. A divergência da faixa opcional de esbuild do Vite não causou falha observada. Avisos: `__dirname` não é compatível com o carregador nativo previsto para uma versão futura do Vite, a saída externa não é esvaziada automaticamente, e Setup Bun declara Node 20 mas rodou em Node 24. Houve também avisos de depreciação de APIs do Node. [Log do job](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46235025639/job/141259045326)

## Limitações abertas

No Cloud, a suíte rodou com adaptador temporário de imports e Node 24, com 17 aprovados. Bun e ferramentas de build do projeto estavam ausentes. A abertura de socket local e a renderização headless foram bloqueadas. A inspeção do APK foi estática. Build Android, assinatura, atualização sobre a instalação antiga, interface mobile renderizada, PWA e Firebase seguem sem validação. Consulte a [auditoria consolidada](AUDITORIA_TECNICA.md).

## Consolidação documental e encerramento técnico da fase 01

O proprietário autorizou expressamente a integração do [PR #3](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/3), executada pelo arquiteto por meio da integração GitHub. A main anterior estava em `6efc5e9ddd24a0a8e6960389f0c233eb662bf995`. O commit documental aprovado é `e564b7d038958faaa8092b2247b0b656bcd12414`, e o merge passou a ser a referência oficial em `5939ed47a1e101aa3d27e27034e8629c5cb775f6`.

- **Validação automática anterior ao merge.** A [execução do PR #3](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46277563944) terminou com sucesso. Passaram a instalação congelada, TypeScript, 17 testes via tsx, build Vite isolado e as verificações de integridade do lockfile e dos assets Android. O run validou o commit do PR, antes da integração.
- **Verificação independente do arquiteto, conforme relatada pelo proprietário.** O conteúdo integrado corresponde ao aprovado nos oito documentos, com 340 linhas adicionadas e 22 removidas. Código funcional, dependências, lockfile, workflows e documentos legados foram preservados.
- **Verificação posterior do Codex.** A integração GitHub confirmou o PR fechado como merged, a main no SHA esperado e o merge com os dois pais previstos. As árvores do commit aprovado e do merge têm o mesmo identificador, `58ef4025e11576974aa774b34fb9444c98ab2654`. A comparação com a main anterior confirmou somente os oito documentos, com 340 adições e 22 remoções.

## Padronização da execução no repositório

O proprietário aprovou o retorno do fluxo centralizado no Codex. Codex é o executor habitual de implementação, testes, branches, commits, publicação, PRs e merges autorizados. ChatGPT planeja, orienta e revisa de forma independente e usa sua integração GitHub para leitura, salvo exceção expressa. O proprietário aprovou a formalização em [AGENTS.md](../../AGENTS.md) e delegou ao Codex a atualização final do roadmap e deste registro. O merge exige autorização própria após a revisão independente.

A fase 01 foi encerrada técnica e administrativamente após a integração e a conferência do [PR #4](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/4). A implementação da fase 02 permanece sem início.

## NEXO-007 — Backup da fase 01 e recuperação da base oficial

**Impedimento observado pelo Codex.** O Git no terminal Cloud falhou ao conectar ao proxy na porta `8080` (NEXO-005). A causa raiz de rede continua em aberto. A ferramenta Cloud não expôs a configuração efetiva completa das montagens. A revisão automática rejeitou o provisionamento parcial pelo risco de remover montagens existentes.

**Geração relatada pelo proprietário.** No Android, o proprietário instalou o Termux e usou Git 2.56.1 para consultar a `main` oficial, clonar o histórico completo, verificar o histórico e a integridade e gerar o Git Bundle. Restaurou o bundle de forma independente no celular, copiou-o para o armazenamento acessível do Android e o enviou ao ChatGPT e ao Codex. Segundo o proprietário, o ChatGPT também validou o bundle de forma independente. A cópia no Google Drive foi adiada pelo proprietário e não condiciona o desenvolvimento.

| Item | Valor conferido pelo Codex |
|---|---|
| Arquivo | `NEXO_BACKUP_FASE_01.bundle` |
| Tamanho | 7.381.101 bytes |
| SHA-256 | `24a78b77a9f9dc10b974618039041d6e124513a7451b2571dd4d54febf48d8f9` |
| Referência | `refs/heads/main` |
| Commit | `076de29c34d9def083363c0aa7e252fbe6b1fe3a` |
| Árvore | `c603d4411c1f08c14e031baaf04089f416da57de` |
| Histórico alcançável | 18 commits e 347 objetos Git |

**Recuperação executada pelo Codex.** Conferiu tamanho e SHA-256 do anexo. `git bundle list-heads` anunciou apenas `refs/heads/main`, e `git bundle verify` passou em repositório vazio, confirmando histórico completo sem pré-requisitos externos. O Git recusou a primeira importação diretamente para a branch selecionada. A recuperação usou `fetch` do bundle para `FETCH_HEAD` e posicionou a `main` local nesse commit. A cópia independente `/workspace/Nexo-Financeiro-modernizacao` ficou limpa. `git fsck --full --no-dangling` passou, todos os objetos alcançáveis estavam presentes e o repositório não era raso. O processo dispensou conexão direta do terminal ao GitHub e preservou as seis cópias históricas.

O bundle cobre o código e o histórico oficial alcançável pela `main`. Outras branches e tags não são anunciadas separadamente. A proteção dos dados financeiros pessoais depende do backup JSON independente. O bundle da fase 00 permaneceu íntegro, com o SHA-256 registrado em NEXO-005. Os bundles permanecem fora do GitHub.

## Fundação modular da 02.1

Integrações confirmadas pelo GitHub. Horários de Brasília.

| PR | Entrega | Integração | Commit de merge | Árvore |
|---|---|---|---|---|
| [#6](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/6) | CI da V2 | 29/11/2026, 22:30:41 | `1535df844904422a4142e221fe4d45f70b964726` | `ab8d3466ca3caca4e05a0639aaa9f2b698672167` |
| [#7](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/7) | Piloto automatizado de navegador | 29/11/2026, 23:34:26 | `7a059349013b01be405bc15ef09fd0746e24991d` | `6029a53ba9893c2b8d67e679464407dbc6c84448` |
| [#8](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/8) | Fundação isolada (02.1-A) | 30/11/2026, 08:01:04 | `b6b0a8c6f2299e8110227b3f99b56e92e7108d7c` | `1fc7784efeace547e3163e9a7c3d816adca9b873` |
| [#9](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/9) | Fronteiras e contratos (02.1-B) | 30/11/2026, 08:56:20 | `fb53922ecef8ec1b7ff98825231c97d725ad3c7a` | `7e4151e3f49af1baea530cb1696f947b5f022219` |
| [#10](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/10) | Validação estrutural e coexistência (02.1-C) | 30/11/2026, 16:09:58 | `9e5af46b11b48b4e3aaf9c2ec043762e7160e5c5` | `508eec10859e9053f3317fd4cbec7f2dd2c08e57` |
| [#11](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/11) | Consolidação da fundação (02.1-D) | 30/11/2026, 16:59:37 | `a9d59a25dbceb64e3bc16d4d3f4850cf8961d3bb` | `42cc892c1ce2670eb7659b553a00fc9db3c4e652` |

### Ocorrências e respostas

- **Cloud e publicação.** NEXO-005 permanece aberto quanto à causa raiz do proxy 8080. As atualizações remotas autorizadas usaram a integração GitHub com verificação de árvores e proteção do HEAD. No Cloud, Chromium e bind local retornaram `EPERM` em tentativas anteriores. A ausência de Bun e de executores locais limitou builds e testes. O CI em runner hospedado forneceu a prova real. Para a consolidação, os objetos oficiais ausentes foram recuperados em clone separado a partir dos metadados do GitHub, com verificação exata de cada SHA e `git fsck`.
- **PRs #6 e #7.** O CI web foi ampliado para a V2 e ganhou o piloto automatizado. As execuções [46334611451](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46334611451) e [46340189720](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46340189720) aprovaram o que cabia àquele estágio, com a fundação ausente.
- **PR #8.** A primeira execução apresentou leitura prematura do DOM. A correção espera a montagem e ajusta a legibilidade da navegação responsiva. O timeout em `Target.createTarget` também ocorreu durante a validação. A [execução 46348625019, tentativa 2](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46348625019/attempts/2), aprovou os seis cenários. O sucesso naquela tentativa não estabeleceu a causa raiz do timeout.
- **PR #9.** A [execução 46411094734](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46411094734) aprovou o CI vigente. Os oito testes estruturais da prova de contratos foram executados separadamente no Node local e na revisão independente. Duas experiências controladas de mutação detectaram a retirada da verificação de titularidade e a fixação indevida do contexto. A revisão independente também registrou seis capturas idênticas pixel a pixel em relação à 02.1-A.
- **PR #10.** O timeout reapareceu no piloto em [46447278019](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46447278019). A prontidão explícita do CDP passou a consultar `Browser.getVersion` e `Target.getTargets` com prazo próprio. A verificação de caches agora usa eventos de rede, origem, caminho e metadados recentes. A execução [46460758395](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46460758395) mostrou que hashes por recurso em memória podem divergir do hash global persistido pelo Vite 8.3.7. A prova corrigida exige carregamento real do recurso correspondente e registra os dois hashes. As promessas passaram a ser tratadas antes da limpeza, com checkpoints e separação de erros principais e secundários. Após o escalonamento anterior a SIGKILL, o fechamento por `Browser.close` passou a anteceder os sinais. A limpeza verifica a saída do processo e a ausência de membros ativos na sessão. SIGKILL externo e processos que saiam da sessão seguem fora dessa garantia.
- **Avisos não bloqueantes.** As execuções registraram avisos do Vite e de depreciação do Node 20 em Actions. A aprovação final comprova o comportamento observado na execução, sem estabelecer estabilidade permanente do Chrome.

### Validação final e evidências

A [execução 46488605005](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46488605005), tentativa 1, [job 142094768333](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46488605005/job/142094768333), aprovou a árvore `508eec10859e9053f3317fd4cbec7f2dd2c08e57` no merge temporário `0f62b9278b9312cf7f9682f5841ff639536bc98d`. O merge definitivo `9e5af46b11b48b4e3aaf9c2ec043762e7160e5c5` tem a mesma árvore. A aprovação foi vinculada por identidade de conteúdo, sem disparo manual de CI após a integração.

- **Execução real.** Ubuntu 24.04.5, Node 24.22.3, Bun 1.4.0, Vite 8.3.7 e Chrome 158.0.8127.36. Instalação congelada, TypeScript, seis caminhos obrigatórios, 17/17 testes legados, 8/8 testes estruturais e dois builds isolados aprovados. Lockfile e assets Android preservados.
- **Navegador real.** 6/6 cenários em 320, 360 e 390 px, com fontes externas permitidas e bloqueadas. Coexistência simultânea por origem e socket, caches separados, marcadores fictícios isolados em localStorage e IndexedDB após recarga e independência operacional nas duas direções. Chrome encerrado por `Browser.close` com código 0 e perfil removido.
- **Controles locais e aceite.** A revisão G01/G02 registrou 55/55 testes controlados e estruturais, incluindo regressões. As suítes se sobrepõem aos resultados do CI e não constituem 80 casos únicos. Os 16/16 critérios da 02.1-C foram aceitos pelo proprietário após revisão independente e conferência financeira. A 02.1-D apenas consolida as evidências já produzidas.
- **Artefato final.** [15410673512](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46488605005/artifacts/15410673512), limite combinado de 10.000.000 bytes e retenção de três dias. Contém 15 arquivos, 205.330 bytes antes da compactação e 158.170 bytes compactados. Expiração no GitHub em 03/12/2026 às 15h50min52s, horário de Brasília. SHA-256 informado pelo GitHub: `8e1fbc62b91482f14d4a1105bea19a3e79a2fdfbf64eeadbd65baf5886587196`. O proprietário confirmou que preservou o artefato final. Os bytes armazenados no dispositivo seguem sem verificação independente.

Comandos já usados pela validação, a partir da raiz da cópia. Usar saídas temporárias para evitar o script de build que sincroniza assets Android.

```sh
bun install --frozen-lockfile
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc --listFilesOnly
./node_modules/.bin/tsx --test src/utils/calculations.test.ts
node --test --test-isolation=none --test-reporter=tap v2/src/modules/financeiro/application/read-sample.test.ts
out=$(mktemp -d)
./node_modules/.bin/vite build --outDir "$out/legado"
./node_modules/.bin/vite build --config vite.v2.config.ts --outDir "$out/v2"
git diff --exit-code HEAD -- bun.lock android/app/src/main/assets
```

O [workflow](../../.github/workflows/validate-web.yml) contém os comandos do piloto e do teste de coexistência, o controle de caminhos do TypeScript e a verificação de arquivos Android não rastreados.

### Conferência financeira

Em 30/11/2026, o proprietário confirmou por relato consumo bruto anterior de US$ 0,07 e atualizado de **US$ 0,09**, com **US$ 0,09 em descontos**, **US$ 0,00 cobráveis** e custo adicional de **R$ 0,00**. A referência anterior de US$ 0,08 foi retificada. Os demais indicadores permaneceram inalterados segundo o proprietário. A rodada não teve novas capturas do painel. A meta de custo adicional zero permanece e serviços pagos exigem autorização.

### Backup planejado da fundação

O procedimento previsto em D46 foi executado. A 02.1-D foi integrada pelo PR #11 e passou por revisão independente pós-merge. A [execução 46498244080](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46498244080), tentativa 1, [job 142128859894](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46498244080/job/142128859894), validou a mesma árvore do merge definitivo. O [artefato 15413989773](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46498244080/artifacts/15413989773) tem 158.178 bytes compactados e SHA-256 informado pelo GitHub `845824abbb2764137cf8d84bcb73493a1fa308e9f07e75e10e60efc7d4d23e86`. O proprietário confirmou sua preservação permanente. A cópia armazenada pelo proprietário ficou fora da verificação de bytes do Codex.

O proprietário confirmou a geração de `NEXO_BACKUP_FUNDACAO_02_1.bundle` pelo Termux, a restauração em repositório vazio, `git bundle verify`, `git fsck`, a verificação dos commits e árvores restaurados e a preservação de cópias idênticas. Os metadados informados são 7.432.915 bytes e SHA-256 `f919c697933280e93bfe79257cc42180f6ff9680323d279418b0a9d4c5b6c447`.

| Referência preservada | Commit | Árvore |
|---|---|---|
| `refs/heads/main` | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` | `16d72ae425641322095e96774fb5e96eecfdf867` |
| `refs/heads/modernizacao/nexo-v2` | `a9d59a25dbceb64e3bc16d4d3f4850cf8961d3bb` | `42cc892c1ce2670eb7659b553a00fc9db3c4e652` |

O Codex verificou na cópia Git íntegra o histórico alcançável pelas duas referências (35 commits e 436 objetos Git). A conferência dos bytes e da restauração do terceiro bundle permanece atribuída ao proprietário. A revisão pós-merge do Nikola, ChatGPT, é uma evidência separada sobre a integração documental. O proprietário aprovou E01–E04 e aceitou T01–T10, encerrando a fundação 02.1 e autorizando o planejamento da 02.2. O bundle preserva código e histórico Git. Os dados financeiros pessoais exigem o backup JSON independente previsto em D31.

## Núcleo financeiro da 02.2

### Implementação, revisão e correção R01

- **F01–F10.** Implementação local autorizada em três blocos. A desenvolveu dinheiro e operações monetárias. B implementou calendário civil com entrada e exibição brasileiras conforme F05 reformulada. C implementou a prévia de parcelamento, o contrato e o adaptador em memória com dados fictícios. [Arquitetura implementada](ARQUITETURA.md#núcleo-financeiro-implementado-na-022) · [Decisões D47–D51](DECISOES.md#núcleo-financeiro-e-operações-monetárias)
- **Revisão inicial e J01–J05.** Nikola identificou R01, uma fragilidade defensiva do contrato experimental. O adaptador em memória já separava os contextos fictícios, sem vazamento real observado. Faltava informação no retorno para o caso de uso rejeitar uma prévia de outro usuário entregue por um adaptador incorreto. O contrato agora expõe `ownerId` e a leitura confere esse campo antes de acessar `input`. Ausência, titularidade inválida ou incompatível, entrada inválida e falha do adaptador permanecem distinguíveis. Foram alterados somente `installment-preview.ts`, `installment-preview.test.ts` e `in-memory-installment-previews.ts`. O diff complementar foi +68/−13. O diff acumulado foi de oito arquivos, +611/−1. Dinheiro, calendário, workflow original da 02.2 e demais arquivos protegidos permaneceram intactos durante R01.
- **P01–P05, M01–M06 e K01–K06.** O proprietário autorizou a publicação da implementação corrigida, a integração funcional após CI e revisão independente e, após a revisão pós-merge, a preparação exclusivamente local desta consolidação. A saída documental segue D51.

| Pacote | Bytes | Entradas | SHA-256 |
|---|---:|---:|---|
| `NEXO_02_2_REVISAO.zip` | 32.040 | 15 | `c22218ef7677aca2732add53046e353f6f076b2786c81a1b465cb93de3ea59f4` |
| `NEXO_02_2_REVISAO_CORRIGIDA.zip` | 19.724 | 10 | `fbcade5e3f0579407a3363ee1264bd45d2a1c94e68075ff9db2d55c667849978` |

| Patch | SHA-256 |
|---|---|
| Original | `b145ab4b928855c2bdd6b45babf3a2d0e5567ae55d3f3502d520aa76d66bd109` |
| Complementar R01 | `bf30ec92290615821653bbdc2f4ca4a97ec12c555e7438a1267781c6104cdb05` |
| Acumulado | `d1e6e86c4d198fd34775804713d1955d8cfe53ac56104486fec706a4ed8b5eb7` |

Os relatórios locais do Codex registraram a reaplicação do original seguido do complementar e a reaplicação independente do acumulado. Ambas reproduziram byte a byte a implementação corrigida. A revisão independente de Nikola aprovou R01 e a publicação. Os controles complementares relatados na revisão são evidências separadas da execução oficial.

**Validação local anterior ao CI.** No Node 24.22.3 o Codex registrou 24/24 testes da versão original, depois 27/27 da versão corrigida e 8/8 estruturais. Os 17 testes legados passaram em ambiente temporário por executor alternativo, com adaptação local de imports de tipo e extensões. A execução local com Bun, TypeScript oficial, `tsx`, os builds e o navegador ficou limitada pela disponibilidade das ferramentas e pelas restrições do Cloud. NEXO-005 permanece aberto quanto à causa raiz do proxy 8080. A integração GitHub foi a alternativa operacional autorizada.

### Integração funcional do PR nº 12

O [PR nº 12](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/12) foi integrado a `modernizacao/nexo-v2` em 30/11/2026 às 21h20min48s, horário de Brasília.

| Referência | SHA |
|---|---|
| Commit local correspondente | `e2adbc1e95c318110a419498fae911243d6b11f5` |
| Commit remoto aprovado e segundo pai | `c4e04bc66b7bcd96ab48dd53fc274589f82fdc9c` |
| Base oficial e primeiro pai | `a9d59a25dbceb64e3bc16d4d3f4850cf8961d3bb` |
| Merge definitivo | `a7997871c4554fdc7428c6301ba7aed290408c39` |
| Árvore aprovada, testada e integrada | `401339ff10c027ef28b1823901da3269341a56ae` |

O Codex verificou árvores e pais, além da equivalência de conteúdo entre o commit remoto aprovado, o merge temporário do CI e o merge definitivo. A revisão independente confirmou as comparações de conteúdo disponíveis no GitHub. A `main` e a branch de origem `feat/02-2-nucleo-financeiro` foram preservadas.

### Validação oficial da 02.2

A [execução 46541979788](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46541979788), tentativa 1, [job 142282744228](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46541979788/job/142282744228), testou o merge temporário `88d2716fd3eed194c85d70f5c9653bb0e95af3e1`, árvore `401339ff10c027ef28b1823901da3269341a56ae`. O ambiente usou Ubuntu 24.04.5, Node 24.22.3, Bun 1.4.0, TypeScript 7.0.2, Vite 8.3.7 e Chrome 158.0.8127.36.

- **Testes permanentes.** 17/17 legados por `tsx`, 8/8 estruturais e 27/27 da 02.2, totalizando 52. O teste de parcelamento percorreu 600 combinações determinísticas internas. Os testes de data confirmaram equivalência entre São Paulo e Auckland. Os testes do contrato cobriram isolamento e rejeição de proprietário incompatível.
- **Tipos, builds e navegador.** Instalação congelada, TypeScript, 13 caminhos obrigatórios e dois builds isolados aprovados. Seis cenários visuais aprovados. Coexistência, caches separados, isolamento de marcadores fictícios em localStorage e IndexedDB e independência operacional nos dois sentidos aprovados. O Chrome encerrou por `Browser.close` com código 0. Lockfile e Android preservados.
- **Duração e avisos.** Duração informada de 27 segundos, sem base comparativa para inferir otimização. Avisos de depreciação do Node 20 em Actions e diagnósticos de D-Bus foram registrados como não bloqueantes na execução. A estabilidade futura da infraestrutura permanece sujeita às condições de execução.
- **Artefato.** [15437156825](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46541979788/artifacts/15437156825), 15 arquivos, 205.328 bytes antes da compactação e 158.172 bytes compactados. Expiração em 03/12/2026 às 21h03min58s, Brasília. SHA-256 informado pelo GitHub `852a4e1a07b7f116eec66146d0653595af9b1dc59ae9916a70d390b584b52a7d`. O proprietário confirmou a preservação permanente dos artefatos dos PRs nº 11 e nº 12. A conferência dos bytes das cópias armazenadas ficou fora desta rodada.

### Conferência financeira da 02.2

A última conferência histórica de novembro registrou US$ 0,09 brutos, US$ 0,09 em descontos e US$ 0,00 cobráveis, sem confirmação do fechamento mensal definitivo. Em 30/11/2026, aproximadamente às 21h10 de Brasília, o painel já mostrava o período de dezembro. As capturas confirmaram consumo bruto e descontos inferiores a US$ 0,01, US$ 0,00 cobráveis pelo Actions, GitHub Free e Copilot Free a US$ 0,00 por mês, zero créditos adicionais de IA e nenhum próximo pagamento indicado. O painel exibia processamento de US$ 0 de US$ 12 incluídos e armazenamento de 0 GB de 0,5 GB incluídos. O indicador arredondado não comprova ausência de armazenamento físico. O custo adicional identificado foi R$ 0,00. A meta de custo adicional zero permanece, e serviços pagos exigem autorização.

### Situação de saída

C01–C10 estão aprovados e a 02.2 está encerrada. O [PR #13](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/13) integrou o commit documental `3cd95f2ba2caafe592ca427370f6dc8aea73bba9` em 02/12/2026 às 12h12min19s, horário de Brasília. O merge `6d47eb17351d9a2e8f2c4afb132c667d41697a3a`, o commit documental e o merge temporário testado `5f861da3191d2bfa531e6b0cfcb6b99669c5614e` têm a mesma árvore `fdc1d804756e6b3ff88a7ffd1499676c11ef309c`. O proprietário confirmou a conclusão da revisão independente pós-merge. [Plano e critérios](PLANO_MODERNIZACAO.md#022--núcleo-financeiro-e-operações-monetárias)

A [execução 46910004844](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46910004844), tentativa 1, [job 143562539009](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46910004844/job/143562539009), concluiu com sucesso. Duração do job de 48 segundos. O [artefato 15619905952](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46910004844/artifacts/15619905952) tem 15 arquivos, 205.330 bytes antes da compactação e 158.160 bytes compactados. Expiração em 05/12/2026 às 12h04min35s, Brasília. SHA-256 informado pelo GitHub: `c12ef2128d2518b3b2b63780692d63b699ed46fc851c8ce3b22a5428f7138d72`. A preservação permanente foi confirmada pelo proprietário. Esta conferência abrangeu os metadados e a medição nos logs.

### Recuperação G02 e retomada da sessão

A sessão original ficou temporariamente indisponível. Na recuperação G02, a sessão alternativa recuperou a base oficial e o pacote documental da 02.2 e concluiu um clone usando a permissão de rede fornecida pela ferramenta. O PR #13 já havia sido publicado pela sessão original, e a recuperação dispensou nova publicação. O proprietário escolheu retomar o trabalho na sessão original após seu retorno. G01 e G03 foram dispensadas por preferência do proprietário, mantendo-se a metodologia de desenvolvimento e preservação de backups e evidências já estabelecida. G02 foi concluída. A causa da indisponibilidade da sessão não foi determinada. [NEXO-005](#nexo-005--proxy-e-publicação-alternativa) permanece aberto quanto à causa raiz do problema de rede. O clone bem-sucedido é evidência da operação naquela sessão.

## Fundação da persistência local da 02.7-A

### Implementação, revisão e publicação

- **Planejamento e implementação local.** H01–H05, S01–S10 e I01–I10 autorizaram esta etapa após a aprovação de C01–C10. A implementação inicial adotou IndexedDB nativo, revisões e gravação transacional para prévias de parcelamento, acompanhados de testes de contrato e de integração em navegador. [Arquitetura implementada](ARQUITETURA.md#persistência-das-prévias-na-027-a)
- **Auditoria inicial e Q01–Q05.** R01 corrigiu a inferência de `schemaVersion` como `number` com tipagem explícita de `PersistedInstallmentPreview`, preservando o literal 1 e o fluxo transacional. R02 separou a cópia de comparação da entregue ao adaptador e passou a rejeitar respostas divergentes nos campos `totalCents`, `count` e `firstDueDate`. As alterações trataram fragilidades reproduzidas em teste fictício. A resposta divergente pode ser detectada após a confirmação e não provoca rollback compensatório.
- **Validação local e revisão independente.** Node 24.22.3 aprovou 47 testes da V2 e 17 legados em executor alternativo. A verificação focal passou em TypeScript 7.0.2 e 5.8.3. A revisão confirmou a reprodução de TS2345 na versão original, quatro testes de divergência que falhavam no fluxo anterior e a equivalência byte a byte das duas reaplicações de patch. No Cloud, a integração em Chromium ficou bloqueada antes do CDP pela configuração do sandbox SUID. A validação real foi executada posteriormente pelo CI hospedado.
- **Publicação e integração.** S01–S06 autorizaram o commit e a publicação da correção para validação oficial. O PR #14 publicou oito arquivos, +1.000/−6. A causa do atraso inicial entre a abertura do PR, o registro da execução e a atualização de seu estado global não foi determinada. T01–T05 autorizaram o merge funcional após o CI e a revisão independente. U01–U06 autorizaram esta preparação documental local após a revisão independente pós-merge.

| Material revisado | SHA-256 |
|---|---|
| `NEXO_02_7_A_REVISAO_CORRIGIDA.zip`, 32.538 bytes, 14 entradas | `4ce2d7435cc6db42fce054843945f6f4f5f9dba3df6a885d4f3b75c39d712be1` |
| Patch complementar, 3 arquivos, +91/−8 | `5e2e732020c1bac10be2131719c3d8049023df96a0677159f1c11345f5fa34da` |
| Patch cumulativo, 8 arquivos, +1.000/−6 | `77ae2174e06083fc57516fd3f31e78d50fac4a53a20067be83876d9ad30f7332` |

### Integração funcional do PR nº 14

O [PR #14](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/14) foi integrado a `modernizacao/nexo-v2` em 02/12/2026 às 15h34min39s, horário de Brasília. Os oito blobs corresponderam ao escopo revisado. A base, a branch de origem e a árvore do merge foram conferidas pelo GitHub. A `main` e a branch de origem foram preservadas.

| Referência | SHA |
|---|---|
| Commit local | `54be887c76a1187d62804b0c74b6eec7a2df3235` |
| Primeiro pai, base oficial | `6d47eb17351d9a2e8f2c4afb132c667d41697a3a` |
| Segundo pai, HEAD remoto aprovado | `56fa4990bdd258ebbbc9f0092ec5e1f122bc4aea` |
| Merge temporário testado | `f6848e17d121a1bbb9c70905aa2595191df8a216` |
| Merge definitivo | `d720703e941dcd765020cc9946c1c9b62cf3bb5f` |
| Árvore comum ao HEAD aprovado e aos dois merges | `cdbc91eae7308c81aea9045911df2630fa1e30ba` |

### Validação oficial da 02.7-A

A [execução 46938792758](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46938792758), tentativa 1, [job 143667392732](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46938792758/job/143667392732), concluiu com sucesso. Duração do job de 30 segundos. O runner usou Ubuntu 24.04.5, Node 24.22.3, Bun 1.4.0, TypeScript 7.0.2, Vite 8.3.7 e Chrome 158.0.8127.88.

- 30/30 etapas aprovadas, sem etapas ignoradas. Instalação congelada, TypeScript integral, os 16 caminhos obrigatórios, dois builds isolados, seis cenários visuais, coexistência, independência operacional, limpeza, lockfile e assets Android passaram.
- Os 64 testes permanentes foram 17 legados via `tsx`, 8 estruturais, 27 do núcleo financeiro e 12 do contrato de persistência. Os 18 cenários de IndexedDB abaixo foram executados em navegador e contabilizados separadamente.
- Avisos não bloqueantes envolveram Actions que ainda têm Node 20 como alvo, depreciação de `punycode`, uso experimental de `stripTypeScriptTypes` e compatibilidade futura de `__dirname` com o carregador nativo do Vite. A validação da árvore integrada se apoia na execução existente e na identidade da árvore; não houve reexecução manual.

| Nº | Cenário aprovado | Evidência registrada |
|---:|---|---|
| 1 | Registro inexistente | `missing` confirmou ausência para contexto novo. |
| 2 | Primeira gravação e leitura | `createRead` reproduziu a prévia na revisão 1 e conferiu os campos persistidos. |
| 3 | Atualização com incremento | `update` confirmou revisão 2 e releitura do registro gravado. |
| 4 | Conflito de criação | `creationConflict` rejeitou segunda criação e preservou a revisão 2. |
| 5 | Concorrência entre abas | `concorrência` registrou transações sobrepostas. Uma aba gravou a revisão 3 e a outra recebeu conflito. |
| 6 | Isolamento A/B | `isolation` conferiu registros separados e preservação do estado após mutação de uma cópia retornada. |
| 7 | Proprietário incompatível | `ownerMismatch` rejeitou a resposta antes de acessar sua entrada. |
| 8 | Valor, data, versão e revisão inválidos | `invalidRecords` rejeitou leitura e substituição dos registros de teste incompatíveis. |
| 9 | Limite seguro da revisão | `revisionLimit` rejeitou o incremento e preservou o registro. |
| 10 | Cancelamento após `put` | `transactionalAbort` registrou `put: success` e `transaction: abort` por indução. |
| 11 | Preservação após cancelamento | A releitura no mesmo cenário confirmou a revisão anterior, 3. |
| 12 | Confirmação após conclusão | `confirmOnlyOnComplete` registrou `complete → resolved` e a solicitação `strict`. |
| 13 | Encerramento e reabertura | `reopened` recuperou A e B em outro processo Chrome com o mesmo perfil e origem. |
| 14 | Indisponibilidade | `unavailable` confirmou o erro explícito com indisponibilidade induzida. |
| 15 | Quota | `quota` confirmou erro de quota induzido e registro anterior preservado. |
| 16 | Abertura bloqueada e mudança de versão | `blockedAndVersionChange` registrou `blocked`, `versionchange` e `abort` com a versão solicitada por indução. O roteiro também preservou os dados diante de versão ou esquema incompatível. |
| 17 | Encerramento e limpeza | Conexões fechadas, dois processos encerrados via `Browser.close` com código 0 e perfil temporário removido, sem erros na limpeza. |
| 18 | Preservação do armazenamento legado | `legacyPreserved` conferiu sentinelas fictícias na origem separada. O teste de coexistência também passou. |

O [artefato 15638741330](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/46938792758/artifacts/15638741330) contém 18 arquivos, com 220.316 bytes antes da compactação e 160.905 bytes compactados. O GitHub informa SHA-256 `97f5e48a71ab46ec080a422df119bedbba1b8a208cb32874e17ea763f7373d00` e expiração em 05/12/2026 às 15h21min03s, horário de Brasília. O proprietário confirmou preservação permanente e custo adicional de R$ 0,00 em 02/12/2026. A conferência desta rodada abrangeu metadados e logs.

### Critérios e limites da 02.7-A

| Critério | Estado e evidência |
|---|---|
| P01 — Isolamento do legado | Aprovado. Origens distintas e sentinelas preservadas. |
| P02 — Contrato assíncrono | Aprovado. Testes locais e 12/12 casos no CI oficial. |
| P03 — Confirmação transacional | Aprovado. Resolução após `complete`. |
| P04 — Preservação do estado anterior | Aprovado. Cancelamento após `put` preservou a revisão 3. |
| P05 — Versionamento | Aprovado. Esquema, versão e ciclo de vida da abertura validados. |
| P06 — Revisões e concorrência | Aprovado. Incrementos, conflitos concorrentes e limite seguro validados. |
| P07 — Isolamento por contexto | Aprovado para os registros locais dos contextos fictícios A/B. |
| P08 — Validação de dados | Aprovado. Testes de registros inválidos e de respostas divergentes. |
| P09 — Distinção de erros | Aprovado nos erros do contrato e eventos previstos no roteiro. |
| P10 — Persistência após reabertura | Aprovado com outro processo Chrome no mesmo perfil e origem. |
| P11 — Quota e indisponibilidade | Aprovado por indução controlada. |
| P12 — Regressões e coexistência | Aprovado. Tipos, 64 testes, builds e navegador. |
| P13 — Encerramento | Aprovado. A integração documental pelo PR #15 e a revisão final completaram o critério. |

O escopo validado cobre prévias e dados fictícios. O isolamento por contexto não fornece autenticação nem autorização de contas. A durabilidade `strict` solicitada não garante recuperação após perda de dados. Permanecem sem validação, neste marco, aplicativos em Android e dispositivos físicos, reabertura offline da aplicação, migração de dados reais e recuperação por backup. A 02.7-B fica responsável pelo backup JSON versionado e pela restauração segura. A 02.7-A foi encerrada após a revisão final do [PR #15](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/15), integrado em `59c1bff0c100ce66cdfc64e9c042f153d8848bdd`. Esse merge serviu de base para a 02.3.

## Carteira pessoal da 02.3

### Implementação, correções e publicação

| Marco | Evidência |
|---|---|
| Implementação original — Z01–Z05 e AA01–AA08 | Carteira, saldo inicial, lançamentos e baixas, reversões e IndexedDB v2 preservando as prévias. A revisão do Nikola confirmou os 14 blobs, a reaplicação e 58/58 testes da V2. |
| R01 — BB01–BB06 | Aplicou a referência inclusiva do saldo inicial, preservou a classificação temporal após a baixa e acrescentou a coleção de tentativas no IndexedDB v3. Reforçou a validação defensiva e a recuperação após recarga. A revisão local registrou 67 testes da V2 e 17 legados aprovados. |
| R02 — CC01–CC04 | Identificou operação e vínculos validados antes da confirmação, tratou confirmação concorrente sem duplicidade, esclareceu o saldo inicial e acrescentou ao CI o detector da carteira, seis caminhos TypeScript, sua suíte e a conferência dos cenários nativos. Passaram 69 testes da V2 e 17 legados, TypeScript e dois builds locais. No Chrome gerenciado passaram 43 chamadas à fixture, com conexões, fechamentos e recarga, além da conferência da interface em 320, 360 e 390 px. |
| Publicação — DD01–DD05 | Após revisão favorável do Nikola, a branch `feat/02-3-carteira-lancamentos` publicou a árvore R02 e abriu o [PR #16](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/16). O ZIP R02 tem SHA-256 `c63b2931c2e6f4b6dc0b87078f3c3d094e7ebdac91e535a41846bf6171636d40`. |
| Integração — EE01–EE05 | Após revisão independente favorável do Nikola e autorização do proprietário, o GitHub integrou o PR #16 por merge convencional. A comparação pós-merge confirmou os 15 blobs, dois pais e identidade com a árvore do CI. |

Nos ensaios locais, o Chromium do terminal abortou antes do CDP por configuração do auxiliar SUID. O Chrome gerenciado permitiu verificar IndexedDB real, recarga e concorrência entre abas. O CI oficial completou posteriormente os roteiros de coexistência, o reinício integral com o mesmo perfil e os seis cenários de largura e fontes. A alternativa operacional ao proxy de NEXO-005 permanece registrada no histórico. [Arquitetura integrada](ARQUITETURA.md#carteira-pessoal-implementada-na-023)

### Integração funcional do PR nº 16

| Referência | Valor |
|---|---|
| Merge definitivo | `31eb069129d2b4e1443547c639f7152606875770` |
| Base anterior e primeiro pai | `59c1bff0c100ce66cdfc64e9c042f153d8848bdd` |
| HEAD aprovado e segundo pai | `9aefccbb9814d021ea352c94739fbadeefbdb247` |
| Merge temporário testado | `9527421bb9d9c051a8e9628bd9ac72f00f428499` |
| Árvore aprovada, testada e integrada | `561d29ab3c323c1dbb077a1ed22689f9c8fab6ed` |
| Data da integração em Brasília | 04/12/2026 às 09h22min44s |
| Diff funcional | 15 arquivos, +1.697/−226 |
| main preservada | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` |

Somente `modernizacao/nexo-v2` avançou. A branch de origem e as referências anteriores conservaram seus SHAs. Dependências, lockfile, assets Android e legado permaneceram intactos. [PR integrado](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/16) · [Merge definitivo](https://github.com/micaelpeixoto/Nexo-Financeiro/commit/31eb069129d2b4e1443547c639f7152606875770)

### Validação oficial e evidências da 02.3

A execução **47331508308**, tentativa **1**, job **145036031048**, concluiu **33/33 etapas**, sem etapas ignoradas. Essa contagem corrige as 32 etapas informadas no relatório inicial de publicação. Foram aprovados a instalação congelada, TypeScript integral e **22 caminhos obrigatórios**, **86/86 testes** (69 da V2 e 17 legados), dois builds isolados e seis cenários visuais em 320, 360 e 390 px com fontes permitidas e bloqueadas. [Execução](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47331508308) · [Job e logs](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47331508308/job/145036031048)

Os **13/13 cenários nativos obrigatórios da carteira** cobriram migração dos esquemas anteriores, recusa de esquema incompatível, gravação, concorrência, aborto, tentativa persistida, recuperação e conflito. O Chrome reiniciou em outro processo com o mesmo perfil. A validação confirmou idempotência, preservação das prévias, coexistência e independência operacional do legado e da V2, integridade do lockfile e dos assets Android. Os processos encerraram com código zero e o perfil temporário foi removido.

O [artefato 15839574227](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47331508308/artifacts/15839574227) contém 18 arquivos, com 285.366 bytes antes da compactação e 220.896 bytes compactados. O SHA-256 `1a0c479e45c8e50db04e48419900012488d2fb788b2d0649ba77592134df4fef` coincide com o da cópia conferida na publicação e na integração. O proprietário confirmou a preservação permanente do artefato e o custo adicional efetivo de **R$ 0,00**.

### Critérios de saída da 02.3

| Critério | Estado e evidência |
|---|---|
| L01 — Carteira e saldo inicial | Aprovado. Saldo inicial separado da receita, referência inclusiva e proteção contra sobreposição. |
| L02 — Recebimentos e pilares | Aprovado. Salário, Extra e três pilares no domínio e na interface. |
| L03 — Exatidão monetária | Aprovado. Projeção e reversões em centavos inteiros. |
| L04 — Vencimento e data efetiva | Aprovado. Datas separadas no domínio, extrato e recuperação. |
| L05 — Baixas e atrasos | Aprovado. Distinção entre antecipação, pontualidade e atraso. |
| L06 — Desfazer baixa | Aprovado. Correção do efeito financeiro com preservação do original. |
| L07 — Cancelamento | Aprovado. Pendência cancelada com registro preservado e sem novo efeito financeiro. |
| L08 — Estornos e reembolsos | Aprovado. Vínculos, limites de reversão e ajuste entre meses exercitados. |
| L09 — Idempotência | Aprovado. Repetição e descarte em outra aba preservam uma única movimentação. |
| L10 — Persistência e concorrência | Aprovado. Migrações, transações, abortos, conflitos e reinício com o mesmo perfil. |
| L11 — Preservação das prévias | Aprovado. Registros verificados após migração e reabertura. |
| L12 — Conciliação | Aprovado. Saldo, extrato e efeitos das movimentações conciliados. |
| L13 — Responsividade | Aprovado. Seis cenários oficiais e recuperação conferida nas três larguras. |
| L14 — Regressões | Aprovado. 86 testes, TypeScript, builds, coexistência, lockfile e Android. |
| L15 — Integração, CI, revisão e documentação | Aprovado. Integração documental pelo PR #17 e revisão independente final concluídas. |

As evidências cobrem o escopo experimental com dados fictícios. Autenticação, autorização real, sincronização, migração de dados reais, recuperação por backup, reabertura offline da aplicação e validação em dispositivos físicos e Android permanecem sem validação nesta entrega. O reinício com o mesmo perfil exercitou persistência do banco e recarga no cenário do CI. A 02.3 foi encerrada após a revisão final do [PR #17](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/17), integrado em `d7e20c19cea66e69513f6fa7a835ee85d66c5532`. Esse merge serviu de base para a 02.4. [Plano e estado](PLANO_MODERNIZACAO.md#023--carteira-lançamentos-baixas-e-estornos)

### Preservação dos backups nesta consolidação

Os bundles das fases 00 e 01 estavam disponíveis no ambiente. O terceiro bundle da fundação permanece preservado conforme confirmação anterior do proprietário, com geração, restauração e validação registradas na 02.1, e estava indisponível localmente nesta sessão. A conferência desta consolidação se limita aos dois arquivos acessíveis.

## Orçamento e planejamento mensal da 02.4

### Implementação e revisão

- **JJ01–JJ08.** A implementação local introduziu os modos fixo e percentual, os indicadores e limites mensais, as vigências, a correção histórica explícita e o IndexedDB v4. A proposta original continha 13 arquivos, +874/−24, árvore `a27a21a1380074c1e3dd0f4a042de3dd16257919` e 100 testes locais aprovados.
- **KK01–KK05.** Após revisão independente, a R01 acrescentou F01, com releitura e validação de carteira e orçamento antes de apresentar indicadores ou ações, F02, com comparação integral na recuperação, e F03, com proteção contra confirmação histórica indevida na virada de mês. KK05 acrescentou o detector do orçamento, cinco caminhos TypeScript, a suíte própria e cinco cenários nativos obrigatórios. A R01 passou em 105 testes locais, dois builds, TypeScript e 48 chamadas à fixture em Chrome gerenciado. O auxiliar SUID impediu a execução dos roteiros oficiais no Chromium local. O CI oficial completou essa cobertura de navegador.
- **LL01–LL05.** Após a aprovação da R01 pelo Nikola, o [PR #18](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/18) publicou a árvore revisada a partir de `feat/02-4-orcamento`. O pacote corrigido tem SHA-256 `cec529086763eff0a8caa0091e10f249204771e5a84f2e21bc02c2a06bf6c53e`.
- **MM01–MM05.** O PR #18 foi integrado por merge convencional em 05/12/2026 às 17h56min16s, horário de Brasília. A comparação pós-merge confirmou os 14 blobs e o diff de +1.116/−24. O Nikola concluiu favoravelmente a revisão independente pós-merge.

| Referência | SHA |
|---|---|
| Base anterior e primeiro pai | `d7e20c19cea66e69513f6fa7a835ee85d66c5532` |
| HEAD aprovado e segundo pai | `b2ef2bf0f0ba35aa9e664c8630d8626d88f9ee48` |
| Merge temporário testado | `1db508b979a51861e43dea6b3c226f42cd4acfbe` |
| Merge definitivo | [89ea1eedad51a0d955794af080c97b250ffd1ee5](https://github.com/micaelpeixoto/Nexo-Financeiro/commit/89ea1eedad51a0d955794af080c97b250ffd1ee5) |
| Árvore comum ao HEAD, ao merge temporário e ao merge definitivo | `729975276418b598928dc97a31c9673658ee59fa` |
| main preservada | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` |

### Validação oficial da 02.4

A execução **47566932698**, tentativa **1**, durou **58 segundos**. O job **145820697135** durou **54 segundos**, com **36/36 etapas aprovadas**, zero reprovadas e zero ignoradas. Foram **105/105 testes** (88 da V2 e 17 legados), **27 caminhos TypeScript**, dois builds isolados, seis cenários visuais, **13/13 cenários obrigatórios da carteira** e **5/5 cenários obrigatórios do orçamento**. Coexistência e independência nos dois sentidos, IndexedDB real, reinício do Chrome com o mesmo perfil, limpeza, lockfile, assets Android e upload passaram. [Execução](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47566932698) · [Job e logs](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47566932698/job/145820697135)

| Cenário obrigatório do orçamento | Resultado |
|---|---|
| `migrateBudgetFromV3` | Aprovado. Migração para v4 preservou as prévias, a carteira e as tentativas anteriores. |
| `prepareBudgetAttempt` | Aprovado. Preparação preservou ID e conteúdo com histórico intacto. |
| `confirmBudgetFromOtherTab` | Aprovado. Segunda aba confirmou a operação, recusou divergência e limpou a tentativa atomicamente. |
| `repeatBudgetAndAbort` | Aprovado. A repetição preservou uma única gravação, a divergência gerou conflito e o aborto conservou o estado anterior. |
| `recoverBudgetAfterRestart` | Aprovado. Recuperação após reinício preservou a tentativa. A virada de mês bloqueou confirmação indevida e manteve válido o reconhecimento de operação já confirmada. |

O [artefato 15951554801](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47566932698/artifacts/15951554801) contém 18 arquivos, incluindo seis capturas. Foram 286.205 bytes antes da compactação e 220.804 bytes no ZIP. O SHA-256 `90adc7b9f5c2f5f64ed625dd414ce83e1827446d5bf08aae764c29b6eb4954d4` coincide com o da cópia local conferida. A expiração informada pelo GitHub foi 08/12/2026 às 17h42min52s, horário de Brasília. O proprietário confirmou expressamente a preservação permanente do artefato e o custo adicional efetivo de **R$ 0,00** junto à aprovação de MM01–MM05.

Os avisos de Node 20 nas Actions, APIs depreciadas, carregador Vite, D-Bus e `stripTypeScriptTypes` foram não bloqueantes. A validação abrangeu dados fictícios, navegador e persistência local. Dados reais, Android em execução, dispositivos físicos, autenticação, sincronização e recuperação completa por backup seguem fora do escopo validado.

O01–O15 estão aprovados. A 02.4 foi encerrada após a integração documental pelo [PR #19](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/19), merge `e66794b6a8c08338e8750770918f6462128c8b34`, e a revisão independente final. Esse merge serviu de base para a 02.5. [Plano e critérios](PLANO_MODERNIZACAO.md#024--orçamento-e-planejamento)

## Reserva geral e metas da 02.5

### Implementação e correções

- **RR01–RR08, implementação inicial.** Reserva geral, metas e compras financiadas passaram a compor a projeção do histórico da carteira. A etapa acrescentou a apuração mensal da reserva líquida e a migração para IndexedDB v5 com proteção contra gravações de clientes v4. A revisão inicial registrou 120 testes locais aprovados. [Arquitetura](ARQUITETURA.md#reserva-geral-e-metas-da-025) · [Decisões](DECISOES.md#reserva-geral-e-metas-da-025)
- **SS01–SS05, correção R01.** Ajustou o verificador de armazenamento para v5, manteve a cobertura do cliente v4, acrescentou releitura explícita e na troca de mês e detalhou a revisão de operações e o saldo residual. A cobertura passou a exercitar confirmação e descarte de outra aba, leitura inválida e recuperação da exibição. A primeira publicação do [PR #20](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/20) passou nas verificações financeiras, de persistência e nos 126 testes oficiais. As seis combinações visuais excederam o prazo na montagem e no foco de Metas.
- **UU01–UU05 e VV01–VV05, correção R02.** O piloto verificou que a abertura da aba auxiliar tornava o documento principal oculto e sem foco. `Page.bringToFront` restaurou ambos. Os 126 testes oficiais e os nove cenários nativos de reserva e metas passaram. O botão recebeu `keydown` e `keyup` confiáveis de Enter, mas a navegação não avançou nas seis combinações. O observador da R02 só registrava essas transições, deixando indeterminados a geração do caractere, o clique e o cancelamento na emissão anterior.
- **WW01–WW06 e XX01–XX05, correção R03.** Após preservar a evidência do índice e regularizá-lo nos dois caminhos autorizados, a R03 completou a sequência de Enter via CDP. O `keyDown` passou a levar `text` e `unmodifiedText` com `\r`, seguido por `keyUp` sem texto. O piloto registrou passivamente `keydown`, `keypress`, clique e `keyup`, além de foco, navegação e leitura da aplicação. O workflow passou a conferir a presença da suíte do piloto e a executar seus 11 testes na etapa existente. As correções R01, R02 e R03 identificam revisões da entrega. R01–R15 são critérios de aceite.

| Execução oficial | Job | Resultado |
|---|---|---|
| [47607352701](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47607352701) | `145948894612` | Falha visual inicial após aprovação financeira e de persistência. |
| [47615299510](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47615299510) | `145973958900` | Foco restaurado, com timeout de navegação visual. Persistência nativa e testes aprovados. |
| [47717877954](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47717877954) | `146298350744` | Sucesso integral da R03 na tentativa 1. |

### Validação oficial e integração da 02.5

O CI da R03 aprovou **39/39 etapas sem ignoradas** e **137/137 testes** (106 da V2, 17 legados, três do verificador e 11 do piloto). Passaram os sete detectores, a instalação congelada, TypeScript com **30 caminhos obrigatórios**, dois builds isolados, coexistência e independência nos dois sentidos, regressões acumuladas de persistência, carteira e orçamento, migração e bloqueio de cliente v4, reinício completo do Chrome com o mesmo perfil, limpeza, integridade do lockfile e dos assets Android e limite e upload das evidências. A execução durou 67 segundos e o job, 64 segundos. [Logs do job](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47717877954/job/146298350744)

| Largura | Fontes permitidas | Fontes bloqueadas |
|---|---|---|
| 320 px | Aprovado, 11 Enters e 11 cliques | Aprovado, 11 Enters e 11 cliques |
| 360 px | Aprovado, 11 Enters e 11 cliques | Aprovado, 11 Enters e 11 cliques |
| 390 px | Aprovado, 11 Enters e 11 cliques | Aprovado, 11 Enters e 11 cliques |

Os diagnósticos oficiais mostram **66 Enters e 66 cliques nativos confiáveis**, sem duplicidade ou cancelamento. O `keypress` teve código 13 e o clique gerado pelo teclado teve `detail: 0`. As combinações alcançaram Metas, foco no título, leitura validada, formulário habilitado, revisão, confirmação, consulta, recuperação e bloqueio após leitura inválida, sem transbordamento horizontal.

| Cenário | Verificação | Resultado |
| --- | --- | --- |
| `independentReserveContexts` | Isolamento entre contextos | Aprovado |
| `prepareV4Client` | Preparação do cliente v4 e dos registros anteriores | Aprovado |
| `upgradeReserveFromV4` | Migração v4 → v5 | Aprovado |
| `rejectV4StaleWrite` | Rejeição da gravação obsoleta do cliente v4 | Aprovado |
| `abortAndBlockReserveUpgrade` | Aborto e bloqueio da atualização | Aprovado |
| `prepareReservePurchase` | Preparação de compra com meta | Aprovado |
| `confirmReservePurchaseFromOtherTab` | Confirmação em outra aba | Aprovado |
| `prepareReserveRecovery` | Preparação da recuperação | Aprovado |
| `recoverReserveAfterRestart` | Recuperação após reinício completo | Aprovado |

O [PR #20](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/20) foi integrado por merge convencional em **07/12/2026 às 08h22min58s**, horário de Brasília, após revisão independente e autorização YY01–YY05. O diff final teve **18 arquivos, +1.896/−102**. Os 18 blobs conferiram e só `modernizacao/nexo-v2` avançou.

| Referência | SHA |
|---|---|
| Base anterior e primeiro pai | `e66794b6a8c08338e8750770918f6462128c8b34` |
| HEAD aprovado e segundo pai | `888ceaea484559a4b75f6a1eafeb23e933e4848a` |
| Merge temporário efetivamente testado | `47ec878351bebbe9d6e07d4a99351afeecb40c9c` |
| Merge definitivo | [75e8def7c0b2a682730fa6c26b95b6038aaacb8d](https://github.com/micaelpeixoto/Nexo-Financeiro/commit/75e8def7c0b2a682730fa6c26b95b6038aaacb8d) |
| Árvore comum ao HEAD, ao merge testado e ao definitivo | `03013d6ce122e13eff87bc914cb7cdb54973fbe2` |
| Main preservada | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` |

### Artefatos e limites das evidências

| Artefato | SHA-256 conferido na cópia local |
|---|---|
| [15969648569](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47607352701/artifacts/15969648569) | `9eab4bbd7b5d0e0a1d91df9cd637ad6e2b6a24f2eb6afed8c217717650002a8e` |
| [15973087189](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47615299510/artifacts/15973087189) | `f82f0eef89775cc34aa272cdfd978463f25c98d573632139461592833000e7f6` |
| [16015974133](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/47717877954/artifacts/16015974133) | `a485b729eb10fe78c907b0fbcec1c5bb47ce2f79138542dc6b87a666c555d1c5` |

O artefato da R03 contém 24 arquivos, 1.224.380 bytes antes da compactação e 599.551 bytes no ZIP. O GitHub informou expiração em 09/12/2026 às 20h44min11s, horário de Brasília. As cópias locais foram conferidas por SHA-256. A preservação permanente dos três artefatos e o custo adicional efetivo de **R$ 0,00** nas três execuções foram confirmados pelo proprietário.

O Chromium local interrompeu-se na inicialização por restrição do auxiliar SUID. O teste complementar em Chrome gerenciado confirmou uma ativação de botão HTML com Enter. O resultado integral da sequência CDP e dos seis cenários vem do CI oficial. Avisos de Node 20 nas Actions, APIs depreciadas, Vite, D-Bus e `stripTypeScriptTypes` foram não bloqueantes. Os ensaios cobriram navegador, persistência local e contextos fictícios. Dados reais, dispositivos físicos, Android em execução, autenticação, sincronização, reabertura offline da aplicação e recuperação completa por backup seguem sem validação nesta entrega.

### Critérios de saída da 02.5

| Critério | Resultado no escopo verificado |
|---|---|
| R01 | Aprovado. Aporte preserva o patrimônio |
| R02 | Aprovado. Resgate preserva o patrimônio |
| R03 | Aprovado. Proteção do saldo de origem |
| R04 | Aprovado. Aporte e saldo da meta |
| R05 | Aprovado. Realocação preserva o indicador |
| R06 | Aprovado. Compra atômica e vínculos validados no IndexedDB |
| R07 | Aprovado. Destino e saldo residual validados na revisão de encerramento |
| R08 | Aprovado. Indicadores atualizados depois da consulta no piloto oficial |
| R09 | Aprovado. Percentual indisponível sem receita |
| R10 | Aprovado. Centavos e limites |
| R11 | Aprovado. Confirmação por outra aba sem expor confirmação repetida |
| R12 | Aprovado. Recuperação visual e recuperação nativa após reinício |
| R13 | Aprovado. Migração v4 → v5, bloqueio do cliente antigo e aborto seguro |
| R14 | Aprovado. Contextos de reserva independentes |
| R15 | Aprovado após integração documental autorizada pelo PR #21 e revisão independente final. |

R01–R15 estão aprovados. A 02.5 encerrou após o [PR documental nº 21](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/21), merge `87dd66c9c8364e815d7229176c1f10c1c1bfd220`, e a revisão independente final. [Plano e estado](PLANO_MODERNIZACAO.md#025--reserva-geral-e-metas)

## Parcelamentos e recorrências da 02.6

### Planejamento, implementação e correções

O planejamento CCC01–CCC05 definiu a projeção por período, o histórico único da carteira, o calendário civil e a matriz A26-01–A26-20. A implementação DDD01–DDD08 integrou parcelas e recorrências de despesas à carteira, ao orçamento, à reserva e às metas. O IndexedDB passou da versão 5 para a 6 preservando as quatro coleções e os registros compatíveis.

| Revisão | Ocorrência e resposta |
|---|---|
| R01, EEE01–EEE05 | F01 passou a preparar a tentativa no IndexedDB antes de abrir a revisão, habilitando recarga e recuperação com a mesma identidade. F02 completou a revisão dos alvos, valores e intervalos, além do histórico e dos vínculos no extrato. F03 ampliou o piloto com recuperação, concorrência, edição, cancelamento e encerramento acionados pela interface. |
| R02, FFF01–FFF04 | F04 protegeu os resultados de preparação, confirmação, descarte, erro e finalização quando a conexão de origem é substituída. Testes controlados reproduziram a chegada da revisão 2 após a revisão 3. O Chrome gerenciado demonstrou recuperação de uma confirmação já persistida no IndexedDB sem repetir a escrita. |

A publicação GGG01–GGG05 abriu o [PR nº 22](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/22). Após revisão independente do Nikola e autorização HHH01–HHH05, o PR foi integrado por merge convencional em **08/12/2026 às 16h32min34s, horário de Brasília**.

### Referências da integração e validação oficial

| Referência | SHA |
|---|---|
| Base anterior e primeiro pai | `87dd66c9c8364e815d7229176c1f10c1c1bfd220` |
| HEAD funcional aprovado e segundo pai | `95012fdd13cec7699b48fb38b6b3f3ecf90ef907` |
| Merge temporário efetivamente testado | `b4bf17999235779362b2de2588428bdcb080b323` |
| Merge definitivo | `2259ec3b6f4c8e159d136e38f726e2930ea745b0` |
| Árvore aprovada, publicada, testada e integrada | `32d859330819247c48a8aa25534220346afd8185` |
| Main preservada | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` |

O diff funcional contém **19 arquivos, +1.854/−104**. O HEAD, o merge temporário e o definitivo têm conteúdo idêntico. Nikola conferiu os 19 blobs, os pais do merge, a árvore e a preservação das referências preexistentes. Somente `modernizacao/nexo-v2` avançou. [Merge definitivo](https://github.com/micaelpeixoto/Nexo-Financeiro/commit/2259ec3b6f4c8e159d136e38f726e2930ea745b0)

- **CI oficial.** Execução **48125257495**, tentativa **1**, job **147686390613**. Duração de 79 segundos e tempo de runner de 76 segundos. **42/42 etapas** aprovadas, zero reprovadas e zero ignoradas. **166/166 testes** aprovados, incluindo 149 da V2 e verificadores e 17 legados. TypeScript integral com 33 caminhos obrigatórios, instalação congelada e dois builds isolados. [Execução](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48125257495) · [Job e logs](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48125257495/job/147686390613)
- **Navegador.** Seis combinações de 320, 360 e 390 px com fontes permitidas e bloqueadas, cada qual com 34 Enters e 34 cliques nativos no fluxo de séries. Total de **204 Enters e 204 cliques nativos confiáveis** na sequência `keydown → keypress (13) → click → keyup`, com foco e sem duplicidade, cancelamento ou transbordamento horizontal.
- **Persistência e regressões.** Nove cenários nativos da 02.6 cobriram preparação do cliente v5, migração e bloqueio de escrita antiga, upgrade bloqueado ou abortado, tentativa separada, confirmação entre abas, aborto de baixa e preparação e recuperação após reinício completo do Chrome com o mesmo perfil. Coexistência, independência operacional, limpeza, lockfile e assets Android passaram nas verificações oficiais.
- **Histórico ambiental.** O auxiliar SUID bloqueou a execução integral do Chromium local. Os ensaios complementares em Chrome gerenciado foram focais. O CI oficial executou e aprovou os cenários que ficaram pendentes localmente. Os registros conservam avisos não bloqueantes das Actions direcionadas a Node 20, APIs depreciadas, configuração legada do Vite, `stripTypeScriptTypes` e D-Bus/UPower.

### Artefato, preservação e saída da 02.6

O [artefato 16195249939](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48125257495/artifacts/16195249939) contém **36 arquivos**, **1.424.428 bytes compactados** e **2.962.443 bytes descompactados**. A integridade do ZIP foi conferida e o SHA-256 local coincidiu com o digest informado pelo GitHub, `609ce63bf8e66d428315c23791fa7f4cd2c2d029ca6bdb8027e600dd0eb372c7`. A expiração registrada é **11/12/2026 às 15h02min49s**, em Brasília. O proprietário confirmou expressamente a preservação permanente do artefato e o custo adicional efetivo de **R$ 0,00**.

Os bundles das fases 00 e 01 estavam acessíveis e passaram em `git bundle verify`. O bundle da fundação 02.1 estava indisponível nesta sessão. Os pacotes de revisão e os artefatos históricos acessíveis foram preservados.

A validação cobre navegador e armazenamento local com dados fictícios. A conferência de Android abrange a integridade dos assets. Autenticação, criptografia, sincronização remota, restauração completa, migração de dados reais, reabertura offline da aplicação e uso em dispositivos físicos permanecem fora das evidências da 02.6.

**A26-01–A26-20 estão aprovados.** A integração documental do PR nº 23 ocorreu em 08/12/2026 às 17h28min02s, em Brasília, no merge `53d36d0175e4b534ddc6c8c8539899523e311475`. A revisão independente final do Nikola completou A26-20 conforme D79 e encerrou a 02.6. [PR nº 23](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/23) · [Estado e critérios](PLANO_MODERNIZACAO.md#026--parcelamentos-e-recorrências)

**Pendência técnica do piloto do PR nº 23.** Na primeira tentativa, F01 apareceu em 320 px durante a leitura da revisão individual e F02 em 360 e 390 px com fontes bloqueadas, durante a seleção por teclado. A segunda tentativa passou na mesma árvore. A hipótese de leitura prematura e os timeouts de seleção permanecem registrados. A causa definitiva segue indeterminada, mesmo após a aprovação dos cenários no CI posterior da 02.7-B. [Execução documental](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48149659629) · [Job da segunda tentativa](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48149659629/job/147782530109)


## Backup e restauração segura da 02.7-B

### Implementação e correções da R01

NNN01–NNN07 autorizaram o backup JSON v1, o IndexedDB v7, os fluxos de prévia, exportação e restauração, os testes locais e a extensão do CI. OOO01–OOO04 autorizaram a R01 após a revisão independente. A diretriz D80 orienta a prioridade e a proporcionalidade das verificações. [Arquitetura implementada](ARQUITETURA.md#backup-e-restauração-segura-da-027-b) · [Decisões D81–D86](DECISOES.md#backup-e-restauração-segura-da-027-b)

| Ocorrência | Correção e evidência |
| --- | --- |
| F01, P0 | Ampliou os limites do formato para históricos multianuais. A fixture de dez anos com 24.013 operações foi exportada e relida integralmente. O IndexedDB real verificou exportação, restauração e recuperação da cópia preventiva com 6.013 operações. |
| F02, P1 | Separou a validação da cópia preventiva da exportação do estado ativo íntegro. O teste nativo preservou o registro incompatível e bloqueou sua recuperação e substituição. O download pela interface foi confirmado com cópia incompatível e 6.013 operações válidas. |

### Integração funcional e CI

A publicação PPP01–PPP04 abriu o PR nº 24. Após revisão independente e autorização QQQ01–QQQ05, o merge convencional foi integrado em **10/12/2026 às 20h53min54s BRT**. A conferência pós-merge confirmou os 18 blobs e o diff de +1.288/−56. Somente `modernizacao/nexo-v2` avançou. [PR nº 24](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/24)

| Referência | SHA |
| --- | --- |
| Base anterior e primeiro pai | `53d36d0175e4b534ddc6c8c8539899523e311475` |
| HEAD aprovado e segundo pai | `714fbec733e924f41d1c52e7d434b9cf5d486088` |
| Merge temporário testado | `438daf9a980686f8c2fd752f24c1bc1c2a35e428` |
| Merge definitivo | `83a8833a129e4cac41a30c7f66545526272741f5` |
| Árvore aprovada, testada e integrada | `15acda7c47226c8c30f92dbc405f57d5229b5c3d` |
| Main preservada | `586c79d23eae66bdb9129f9427618bd9b70a7fdb` |

O **CI 48317526005**, tentativa 1, job **148350846653**, aprovou **173/173 testes**, **45/45 etapas**, **6/6 combinações visuais** e **12/12 cenários nativos da 02.7-B**. Passaram 38 caminhos TypeScript, dois builds isolados, coexistência, migração v6→v7, rejeição de clientes antigos, testes de concorrência e recuperação no mesmo perfil após reinício completo do Chrome. A integridade do lockfile e dos assets Android foi conferida. A identidade integral da árvore permitiu reutilizar o CI após o merge. O bloqueio SUID do Chromium local permaneceu uma limitação do ambiente local. [Execução oficial](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48317526005) · [Job e logs](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48317526005/job/148350846653)

### Evidências, limites e saída

O artefato **16292166632** contém 42 arquivos e 1.854.169 bytes compactados. O SHA-256 da cópia baixada e reconferida na integração coincide com o digest oficial, `62e480cea52283b4be12c49263580faa346ef39cb0cb070427fa97f6f03a8ab4`. O proprietário confirmou a **preservação permanente** e o **custo adicional efetivo de R$ 0,00**. Os pacotes anteriores foram preservados. Os bundles das fases 00 e 01 passaram em `git bundle verify` na integração. O bundle da fundação 02.1 permanece preservado segundo o proprietário, com geração e restauração registradas na 02.1. A cópia desse bundle não estava acessível para conferência local. [Artefato oficial](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48317526005/artifacts/16292166632)

O backup local cobre somente os registros financeiros descritos para a 02.7-B e foi validado em navegador com dados fictícios. A cópia preventiva usa o mesmo armazenamento local e a recuperação depende dos dados ainda acessíveis ou de um JSON previamente exportado. O SHA-256 verifica integridade. Criptografia, autenticação, sincronização, migração de dados reais, reabertura offline da aplicação e uso em dispositivos físicos não foram validados nesta etapa.

**B01–B23 estão aprovados pelo Nikola** após a revisão pós-merge. **B24 foi concluído** com a integração documental pelo PR #25 em `6cbcdaf4a508727967cbcea402d44b39ef2e8e9b` e a revisão independente final. B01–B24 estão aprovados conforme D86. [Estado e critérios de saída](PLANO_MODERNIZACAO.md#027--persistência-local-e-backup)

## Modernização da interface da 02.8

| Revisão | Resultado |
| --- | --- |
| R01 | Recuperou a paleta Carmim, Obsidiana e Branco Nítido, o contraste e o botão circular branco de adição. |
| R02 | Consultou os componentes originais e refinou logotipo, cartões, filtros, formulários e cores semânticas do Extrato. |
| R03 | Avançou no reaproveitamento da apresentação original. A fidelidade visual foi reprovada pelo proprietário. |
| R04 | Partiu do JSX, CSS e ativos originais, adaptados aos contratos da V2. Corrigiu avisos e recuperação ocultos pelos detalhes do lançamento (F01). |
| R05 | O Gemini elaborou a revisão visual sobre a R04. O Nikola conferiu a reaplicação e os nove arquivos. O proprietário aprovou a composição em prévia interativa e a confirmou em Android físico. A integração técnica preservou F01, corrigiu os totais do Extrato (F02), as datas do calendário (F03) e os seletores e esperas do piloto (F04). |
| R06 | Simplificou termos e ajuda, reorganizou Reserva e Metas, centralizou transferências no Extrato e levou os limites diários gerais ao Início. |
| R07 | Compartilhou a consulta mensal, separou histórico, previsão e disponibilidade, deslocou o saldo inicial para Mais e vinculou os atalhos de séries aos lançamentos. |
| R08-01 | Ajustou o cartão Reserva e Metas à meta mensal de economia. Na fixture, R$ 695,00 guardados sobre meta de R$ 90,00 equivalem a 772,22% de cumprimento, R$ 605,00 acima da meta e 154,44% das receitas líquidas. |
| R08-02 | O CI comprovou em seis combinações o fechamento de Nova meta por Escape, a devolução de foco e a preservação dos dados. O piloto parou no foco dos detalhes da primeira parcela. |
| R08-03 | Corrigiu o foco na reativação de uma ocorrência já selecionada. Parcelamentos e recorrências passaram nas seis combinações. O fluxo visual de backup parou após a restauração, na avaliação do botão da aba ativa pelo CDP. |
| R08-04 | Converteu o resultado do seletor do piloto em booleano. As seis combinações concluíram o backup e conferiram o saldo restaurado. |

O [PR nº 26](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/26) foi integrado em **11/12/2026 às 18h12min29s**, horário de Brasília. Base `6cbcdaf4a508727967cbcea402d44b39ef2e8e9b`, HEAD `509e586ce4244cfdce6b587b46584ce0f245cd00`, merge temporário `4c4436483f440d022fa25ae4b0536e8110436aa5` e merge definitivo `923a148482402eb29d25ae922f5bd9b5b825794e`. A árvore publicada, testada e integrada é `8ed83393084cd66f3d60e10860f8747f87c0c0f8`. O diff funcional abrange 23 arquivos, +2.431/−414. A main permaneceu em `586c79d23eae66bdb9129f9427618bd9b70a7fdb`.

O [CI 48873879090](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48873879090), tentativa 1, job 150297296599, aprovou **175/175 testes, 45/45 etapas, 78/78 estágios nativos e 6/6 combinações visuais**. O APK experimental serviu à aprovação visual em Android físico com dados fictícios e armazenamento separado. A validação oficial do CI foi em navegador. Autenticação, sincronização, migração de dados reais e publicação de produção permanecem fora do escopo.

| Execução | Artefato | SHA-256 |
| --- | --- | --- |
| 48828337993 | [16547125771](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48828337993/artifacts/16547125771) | `bd87fe31cfca0a4b5a72704813374c35cf212b66345a60afc8b1d5cf49f3116c` |
| 48859029760 | [16562607645](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48859029760/artifacts/16562607645) | `306db77232c168f72c0147b010f7b56667290d2267ddc616895028035f6005fa` |
| 48863594131 | [16563013073](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48863594131/artifacts/16563013073) | `a615333c0e85a546310fb000bc43e0c7cd917d4335813579878db77698c1a265` |
| 48873879090 | [16569545716](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/48873879090/artifacts/16569545716) | `e19124e0588d34e521bf763784a57075cc9dbf8cb966fcfb5a315d9b0a5d13c5` |

As quatro cópias locais dos artefatos foram preservadas. O CI aprovado foi reutilizado pela identidade da árvore. O custo incremental previsto foi R$ 0,00, com cobrança efetiva sem conferência nesta rodada.

A V2 permanece sem PIN. O tutorial completo, o manual ilustrado, as boas-vindas e o ajuste da quebra de valores do cartão Lazer foram destinados à 02.10. A 02.8 recebeu integração documental pelo PR #27 em `267f891c8f4c7218ea9dd122cc8d5ae190852b2f`, base oficial da 02.9. [Decisões](DECISOES.md#modernização-da-interface-da-028) · [Plano](PLANO_MODERNIZACAO.md#028--modernização-da-interface)

## Relatórios e inteligência determinística da 02.9

| Entrega | Resultado |
| --- | --- |
| REL01–REL10 | Planejamento e implementação das três visões, períodos, CSV e cinco regras da Inteligência do Momento. Dívidas anteriores à abertura permaneceram elegíveis aos alertas. Despesas negativas ficaram à esquerda do zero no gráfico. |
| REL13–REL17 | A R01 unificou a leitura do Início e da Inteligência, corrigiu o seletor das três visões, reforçou a proteção do CSV concorrente e acrescentou a cobertura do CI. Foi gerado APK experimental com armazenamento isolado e dados fictícios. |
| REL18–REL20 | O Gemini forneceu o patch visual de dois arquivos, conferidos byte a byte com a entrega antes dos ajustes. O Codex integrou o patch, corrigiu os sinais e cores semânticas e retirou o mínimo artificial de 4% das barras dos pilares. A aparência aprovada foi preservada. |
| REL22–REL30 | Publicação e integração funcional autorizadas pelo proprietário. O Codex publicou e integrou a árvore aprovada e reuniu as evidências para revisão independente do Nikola. |
| REL31–REL35 | Consolidação local dos cinco documentos para revisão independente. A publicação e a integração documental exigem autorização própria. |

O [PR nº 28](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/28) foi integrado em **12/12/2026 às 14h10min48s**, horário de Brasília. Base `267f891c8f4c7218ea9dd122cc8d5ae190852b2f`, HEAD `e2ab5918d08ab7de564801e9452dd3fa40e5b6f8`, merge temporário `b15753ff1ed722fd3b03c176789bc59d82f924d7` e [merge definitivo](https://github.com/micaelpeixoto/Nexo-Financeiro/commit/a8425b2f321b6642fe5d752a4dabaac405d8ddc3) `a8425b2f321b6642fe5d752a4dabaac405d8ddc3`. A árvore `24370301b64cdcca573dea770a692830f06c7275` coincide integralmente entre HEAD, merge temporário e definitivo. O diff funcional contém 14 arquivos, +2.094/−66. A main, a branch de origem, os backups e as demais branches e tags foram preservados.

### Validação e critérios da 02.9

O [CI 49001172669](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/49001172669), tentativa 1, job 150718022219, aprovou **48/48 etapas, 183/183 testes, 42 caminhos TypeScript obrigatórios, dois builds, 6/6 combinações visuais acumuladas e 4/4 cenários nativos de relatórios**. Passaram também as verificações acumuladas de persistência, coexistência, backup, lockfile e assets Android. O CI foi reutilizado pela identidade da árvore. O aviso de descontinuação do Node.js 20 em duas ações foi não bloqueante. [Job e logs](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/49001172669/job/150718022219)

| Cenário nativo | Resultado |
| --- | --- |
| `reportsReadBeforeChange` | Leitura e exportação iniciais aprovadas. |
| `reportsChangeOtherTab` | Alteração de pendência em outra aba aprovada. |
| `reportsRejectStaleExport` | CSV antigo rejeitado após mutação 1 → 2. Nova consulta exportada sem gravação. |
| `reportsExportLongHistory` | 24.013 operações de origem, 1.220 linhas no recorte e efeito de −R$ 20.487,34 conciliado. |

O [artefato 16628521580](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/49001172669/artifacts/16628521580) tem 42 arquivos, 1.987.155 bytes compactados e 4.534.752 descompactados. Sua cópia local teve ZIP e SHA-256 reconferidos. O digest é `254ca985df5ea8b3c5609fda2510d8b8e1ae8fbf7b41e6021d3ed4cab9e2d1aa`. A expiração registrada no GitHub é 15/12/2026 às 14h02min53s, horário de Brasília. A consolidação reutilizou o CI, com R$ 0,00 de custo adicional nesta rodada.

Os 198 testes locais pertencem a um recorte mais amplo que o CI. No Chrome gerenciado, as três visões e a Inteligência do Momento foram verificadas em 320, 360 e 390 px com fontes permitidas e bloqueadas. Também foram verificados filtros, foco, sinais, barras proporcionais, valores extremos e CSV conciliado. O Chromium CLI local encerrou na inicialização. Os quatro cenários nativos foram depois aprovados no CI oficial. A medição de desempenho da renderização de histórico extenso permanece sem evidência.

AC29-01–AC29-16 têm evidências no escopo executado. AC29-17 ficou fora da entrega autorizada. O PR documental #29 foi integrado em `cc13e2e1daa86fe8893807847cb56d3360ec03ce`. O Nikola aprovou AC29-18 na revisão independente final e a 02.9 foi encerrada. [Critérios de saída](PLANO_MODERNIZACAO.md#029--relatórios-e-inteligência-determinística) · [Decisões](DECISOES.md#relatórios-e-inteligência-determinística-da-029)

### Pendências destinadas à 02.10

- Tutorial completo, manual ilustrado e boas-vindas. Ajuste de quebra de valores monetários do cartão Lazer em telas estreitas.
- Investigar os timeouts do backup visual na primeira tentativa do CI documental da 02.8. A segunda tentativa passou sem correção da causa. Preservar também o histórico de intermitências anteriores do piloto, incluindo o PR #23, sem presumir causa comum.
- Realizar validação final em Android físico com dados fictícios. O APK experimental R01 da 02.9 teve pacote, assinatura, isolamento e bytes do build conferidos. A instalação da 02.9 em aparelho físico e o download de CSV pelo WebView permanecem pendentes. Gerar APK quando a alteração justificar avaliação no dispositivo e preservar os pacotes existentes. [Plano da 02.10](PLANO_MODERNIZACAO.md#0210--validação-integrada-e-encerramento)

## Validação integrada e encerramento da 02.10

### Planejamento, implementação e revisões

| Rodada | Entrega |
| --- | --- |
| VAL01–VAL07 | Planejamento da auditoria integrada, orientação de uso, correção do cartão Lazer, investigação do piloto, avaliação de desempenho e roteiro de Android. Definição de AC210-01–AC210-18. |
| VAL08–VAL11 | Aprovação de AC29-18 registrada. Auditoria local com dados fictícios e testes dirigidos de conciliação, isolamento, persistência, recuperação e backup. Achados classificados pelas prioridades de D80. |
| VAL12–VAL16 | Ajuste do piloto para aguardar a devolução do foco após cancelar a recuperação da cópia preventiva. Boas-vindas, tutorial, manual ilustrado e correção de valores monetários nos cartões. |
| VAL17–VAL22 | Integração do refinamento visual do Gemini, com identidade aprovada, sete capítulos, cinco imagens WebP e textos alternativos preservados. Navegação direta, Escape e retorno ao acionador verificados. Comparativo de desempenho e APK experimental isolado, assinado para desenvolvimento. |
| VAL23–VAL26 | Cartões de movimentação do Extrato acionáveis, com indicador discreto e identificadores nos detalhes. Conferência de foco, vínculos e totais preservados. Renderização, filtros e paginação medidos no Chrome gerenciado com histórico extenso. |
| VAL27–VAL30 | Inclusão de `wallet-views.test.ts` no workflow, preservando as etapas anteriores. Publicação do PR #30 e conferência da árvore, do CI e do artefato. |
| VAL31–VAL34 | Integração funcional por merge convencional e reutilização do CI pela identidade integral da árvore. Artefato preservado e integração aprovada pelo Nikola na revisão pós-merge. |

O proprietário informou funcionamento correto do APK VAL22 em Android físico e solicitou refinamento no Extrato. A confirmação física é geral e refere-se ao VAL22. Os ajustes posteriores foram verificados no Chrome gerenciado. A documentação disponível do parecer físico tem alcance geral, inclusive para a persistência, o download de CSV e o teclado virtual. As verificações específicas do CSV e do backup no navegador integram as evidências técnicas.

### Integração, CI e preservação

- [PR #30](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/30) integrado em 13/12/2026 às 09h15min02s (Brasília). Merge definitivo `a9c0f053573452d656c1b56208f359a5cdb0f399`, pais `cc13e2e1daa86fe8893807847cb56d3360ec03ce` e `162be51f4539c117bf7ead1604e9e2d207e36f1f`. Merge temporário testado `392bce9e02a176764fa6b4ab1be60e8895fda48a`. Árvore publicada, testada e integrada `d8e89c128e67c626d3001bdb1331b867fb0202f3`. Diff de 21 arquivos, +1.201/−47, com preservação da `main` e das demais referências.
- [CI 49099388722](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/49099388722), tentativa 1, job 151033780312. 50/50 etapas, 193/193 testes, 43 caminhos TypeScript obrigatórios, dois builds isolados, seis combinações visuais em 320, 360 e 390 px e 82 registros nativos aprovados. O piloto confirmou o clique em Início após o cancelamento nas seis combinações. A suíte local executou 202 testes em uma seleção mais ampla.
- [Artefato 16670491024](https://github.com/micaelpeixoto/Nexo-Financeiro/actions/runs/49099388722/artifacts/16670491024), 42 arquivos, 1.989.462 bytes compactados e 4.541.110 descompactados. SHA-256 `d5b2efd0e4c2b7fc19a09eee08c3154397c22aeae67d65b3fbd22127498f7e2e`. Cópia preservada fora da retenção do GitHub. A expiração original foi registrada para 16/12/2026 às 07h40min19s (Brasília). A consolidação reutiliza o CI aprovado, com custo adicional de R$ 0,00 na rodada documental.

### Desempenho, limites e saída

A comparação VAL19 usou 13 e 24.013 operações fictícias. No cenário extenso, a mediana de restauração e validação foi de 361,4 ms na base e 371,1 ms na candidata. A exportação com releitura ficou em 47,6 ms e 53,5 ms, respectivamente. O CSV de referência conciliou 1.220 linhas e efeito de −R$ 20.487,34, resultado também confirmado no CI oficial. A avaliação complementar do Chrome gerenciado verificou a paginação de 24, 48 e 72 linhas, filtros e três larguras com fontes permitidas ou bloqueadas, sem transbordamento. As medições de interface incluem a espera pelo agendamento de quadros. A medição de desempenho do WebView em aparelho permanece em aberto.

As evidências de intermitência do PR #23 e dos timeouts de backup do PR #27 permanecem arquivadas. A investigação encontrou divergências de foco e alvo em evidências específicas. A causa definitiva das falhas históricas continua indeterminada. A primeira tentativa do CI do PR #30 passou nas seis combinações. O Chromium pela linha de comando teve limitação local; as validações dirigidas usaram o Chrome gerenciado e o piloto completo passou no runner oficial.

A fase 02 está funcionalmente concluída. A integração funcional e o parecer pós-merge estão concluídos. AC210-18, a 02.10 e o encerramento formal da fase 02 aguardam integração documental autorizada e revisão independente final. [Plano da 02.10](PLANO_MODERNIZACAO.md#0210--validação-integrada-e-encerramento)
