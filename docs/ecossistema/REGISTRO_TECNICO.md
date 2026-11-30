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

Após a integração documental, gerar preferencialmente pelo Termux o `NEXO_BACKUP_FUNDACAO_02_1.bundle`. Conferir os HEADs oficiais pós-integração e gerar o bundle explicitamente com as refs locais verificadas `refs/heads/main` e `refs/heads/modernizacao/nexo-v2` e todo o histórico alcançável por ambas. Registrar SHA-256 e `git bundle verify`. Restaurar independentemente em um repositório vazio, executar `git fsck` e comparar os dois HEADs e as respectivas árvores com as referências oficiais. Copiar o bundle para armazenamento acessível no Android. Google Drive permanece opcional. Preservar os dois bundles anteriores.

O terceiro bundle segue pendente. Ele preserva código e histórico Git. Os dados financeiros exigem o backup JSON independente previsto nas decisões do projeto.
