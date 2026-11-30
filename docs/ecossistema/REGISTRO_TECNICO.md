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
