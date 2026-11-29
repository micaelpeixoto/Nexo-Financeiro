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
