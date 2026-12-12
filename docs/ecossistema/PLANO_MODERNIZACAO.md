# Plano de modernização — fase 02

## Estado e dependências

As fases 00 e 01 estão encerradas. A fase 02 está em andamento em `modernizacao/nexo-v2`. A 02.1 está concluída com T01–T10 aceitos. A 02.2 está encerrada com C01–C10 aprovados. A 02.7-A está encerrada, com P01–P13 aprovados após a integração documental pelo PR #15 e a revisão final. A 02.3 está encerrada, com L01–L15 aprovados após integração documental pelo PR #17 e revisão final. A 02.4 está encerrada, com O01–O15 aprovados após o PR documental #19 e a revisão final. A 02.5 está encerrada, com R01–R15 aprovados após o PR documental #21 e a revisão independente final. A 02.6 está encerrada, com A26-01–A26-20 aprovados após a integração documental pelo PR #23 e a revisão independente final do Nikola. A 02.7-B está encerrada, com B01–B24 aprovados após o PR documental #25 e a revisão final. A 02.8 teve integração funcional pelo PR #26 e documental pelo PR #27. A 02.9 foi integrada funcionalmente pelo PR #28 e está em consolidação documental local. A 02.10 permanece sem início. Firebase, migração de dados reais e publicação de produção continuam sujeitos a autorização própria.

**Organização aprovada:** manter a numeração e antecipar apenas a fundação da 02.7. A 02.1 estabelece a fundação paralela e usa contratos experimentais de leitura, testes e amostras fictícias. A 02.2 usa um adaptador em memória para provar regras. Antes de expor gravações nas subetapas 02.3 a 02.6, uma entrega 02.7-A valida persistência local, versionamento e recuperação mínima. A 02.7-B completa exportação e restauração após estabilizar o esquema usado nessas operações. Interface, usabilidade, acessibilidade e testes são validados progressivamente em cada entrega. A 02.8 e a 02.10 integram a experiência.

Sequência de entrega aprovada: **02.1 → 02.2 → 02.7-A → 02.3 → 02.4 → 02.5 → 02.6 → 02.7-B → 02.8 → 02.9 → 02.10**.

### Proteções comuns

- Cada PR intermediário de implementação terá base em `modernizacao/nexo-v2`, diff explícito, revisão do arquiteto e autorização antes do merge. A integração definitiva à `main` exige autorização específica. Usar a linha de base do Actions para comparação.
- Trabalho isolado com dados fictícios. Preservar cópias do legado e backups. Usar origem web e armazenamento separados. Perfis isolados podem complementar essa separação.
- Evitar mudanças de dependência, workflow, implantação ou limpeza do legado misturadas a mudanças de regra. Solicitar ampliação do workflow quando houver novos arquivos de testes. A suíte legada de 17 casos permanece referência, mesmo onde seu comportamento não será adotado.
- Tratar regras pendentes como decisões abertas. Os critérios abaixo não autorizam implementação.

## 02.1 — Fundação modular paralela da reconstrução seletiva

| Entrega | Escopo | Evidência de aceite | Estado |
|---|---|---|---|
| 02.1-A — Fundação isolada | Entrada web, estrutura mínima, identidade visual básica e ambiente independente do legado. | Entrada separada e verificação de que a nova aplicação não lê nem grava o armazenamento legado. | Concluída |
| 02.1-B — Fronteiras arquiteturais | Separar composição, domínio e caso de uso. Usar contratos mínimos e um leitor de teste. | Domínio executável sem React, Firebase ou APIs de plataforma. Os testes delimitam a consulta pelo contexto fictício do usuário. [Arquitetura](ARQUITETURA.md) | Concluída |
| 02.1-C — Ambiente de validação | Separar testes legados e novos, preparar dados fictícios e avaliar execução web com saída de build isolada. | CI aprovado para tipos, testes, builds, navegador e coexistência. Lockfile e assets Android verificados. [Registro técnico](REGISTRO_TECNICO.md#validação-final-e-evidências) | Concluída |
| 02.1-D — Consolidação | Revisar arquitetura, segurança do isolamento e preparação do núcleo monetário. | Integração documental autorizada, revisão independente pós-merge e [backup restaurado e verificado](REGISTRO_TECNICO.md#backup-planejado-da-fundação). T01–T10 aceitos. | Concluída |

Reaproveitar React, Vite, formatação e elementos visuais conforme a [matriz](ARQUITETURA.md#matriz-de-reaproveitamento). O núcleo monetário foi integrado na 02.2. A 02.7-A integrou a fundação da persistência local para prévias de parcelamento. Firebase, autenticação e gerenciamento de contas ficam fora da fase 02. Usar contextos fictícios para preparar e verificar as fronteiras de isolamento. Android e demais módulos ficam fora da 02.1. Os [critérios de autorização e isolamento no Firebase](ARQUITETURA.md#critérios-de-aceite-da-fase-03) serão validados na fase 03.

## 02.2 — Núcleo financeiro e operações monetárias

- **Implementação integrada.** Operações exatas em centavos, conversão e formatação BRL, divisão de uma a 120 parcelas, datas civis com entrada e exibição brasileiras e vencimentos mensais ancorados. Uma prévia experimental exercita o contrato e o adaptador em memória por contexto fictício. [Decisões D47–D51](DECISOES.md#núcleo-financeiro-e-operações-monetárias) · [Arquitetura implementada](ARQUITETURA.md#núcleo-financeiro-implementado-na-022)
- **C01–C07.** Aprovados quanto à representação em centavos, rejeição de entradas e resultados inválidos, exatidão da conversão e do total das parcelas, calendário independente de fuso, funções puras e isolamento defensivo do contrato.
- **C08–C09.** CI oficial aprovado com 52 testes permanentes, TypeScript, builds isolados, piloto visual e coexistência. Legado, `main`, dependências, lockfile e Android preservados. [Validação oficial](REGISTRO_TECNICO.md#validação-oficial-da-022)
- **C10 — Aprovado.** O PR #13 integrou a consolidação documental e a revisão independente pós-merge confirmou o encerramento da 02.2. C01–C10 estão concluídos. [Registro do encerramento](REGISTRO_TECNICO.md#situação-de-saída)

## 02.3 — Carteira, lançamentos, baixas e estornos

- **Objetivo e escopo.** Carteira única com Salário, Extra e três pilares, saldo inicial, vencimento e data efetiva, atraso, desfazer baixa e reversões vinculadas.
- **Dependência e início.** A 02.7-A foi encerrada antes do início desta entrega. O PR #16 integrou a implementação experimental com dados fictícios e preservou a regra de registrar o ajuste entre meses na data efetiva, com vínculo ao original.
- **Reaproveitar ou modificar.** A V2 implementou formulário, extrato e detalhes na interface própria, com ações explícitas e histórico. O fluxo experimental usa as categorias aprovadas da carteira.
- **Risco e dados.** Duplicar renda, alterar mês errado ou perder referência. Usar IDs estáveis e fixtures com vencimentos e baixas em meses distintos.
- **Aceite, testes e saída.** Saldo inicial não soma receita; baixa, desfazer e estorno mantêm o original e reconciliam totais; estornos não entram em Salário ou Extra. O CI oficial passou com 86 testes e 13 cenários nativos obrigatórios da carteira. L01–L15 estão aprovados após a integração documental pelo PR #17 e a revisão independente final. [Registro e matriz](REGISTRO_TECNICO.md#critérios-de-saída-da-023) · [Decisões da carteira](DECISOES.md#carteira-pessoal-e-movimentações-da-023)

## 02.4 — Orçamento e planejamento

- **Escopo integrado.** O PR #18 integrou os modos fixo e percentual, os três pilares, os indicadores mensais e os limites úteis e corridos. Inclui distribuição exata de centavos, vigência mensal e contínua, correção histórica explícita e persistência IndexedDB v4. [Arquitetura](ARQUITETURA.md#orçamento-e-planejamento-mensal-da-024) · [Decisões](DECISOES.md#orçamento-e-planejamento-mensal-da-024)
- **Dependências.** Reutiliza centavos e calendário da 02.2, persistência transacional da 02.7-A e histórico validado da carteira da 02.3.
- **Aceite e evidências.** O01–O14 aprovados. Com R$ 350 de abertura e R$ 2.400 recebidos, os tetos 50/30/20 são R$ 1.200, R$ 720 e R$ 480. O CI aprovou 105 testes, 27 caminhos TypeScript, dois builds, seis cenários visuais e os cinco cenários nativos do orçamento. O15 foi concluído após a integração documental pelo PR #19 e a revisão independente final. [Registro e evidências](REGISTRO_TECNICO.md#orçamento-e-planejamento-mensal-da-024)
- **Limites.** As evidências abrangem navegador e dados fictícios. Android, dispositivos físicos, dados reais, autenticação, sincronização e restauração completa seguem fora do escopo validado.

## 02.5 — Reserva geral e metas

- **Escopo integrado.** O PR #20 integrou a reserva geral, metas com ciclo explícito, compras e baixas financiadas, reversões vinculadas e o indicador mensal de reserva líquida. Saldo livre, saldos guardados e patrimônio derivam do histórico da carteira. [Arquitetura](ARQUITETURA.md#reserva-geral-e-metas-da-025) · [Decisões](DECISOES.md#reserva-geral-e-metas-da-025)
- **Dependências.** Reutiliza centavos e datas civis da 02.2, o histórico e as tentativas da 02.3 e a apuração mensal da 02.4. Evolui o IndexedDB para v5 mantendo as coleções anteriores e bloqueando gravações do cliente v4 após a migração.
- **Aceite, testes e saída.** R01–R15 aprovados. O CI oficial passou com 137 testes, 30 caminhos TypeScript, dois builds, seis combinações visuais e nove cenários nativos da reserva. A etapa encerrou após o PR documental #21 e sua revisão independente final. [Registro e critérios](REGISTRO_TECNICO.md#critérios-de-saída-da-025)
- **Limites.** A validação usa dados fictícios em navegador. Dispositivos físicos, Android em execução, autenticação, sincronização, dados reais e restauração completa pertencem a validações próprias.

## 02.6 — Parcelamentos e recorrências

**Estado:** encerrada, com A26-01–A26-20 aprovados. O PR #22 integrou a implementação. O PR #23 integrou a consolidação documental e a revisão independente final do Nikola completou A26-20.

- **Escopo integrado.** Parcelamentos exatos, recorrências mensais e anuais, projeção por período, identidade estável, edição individual e coletiva, cancelamento e encerramento. O histórico preserva baixas, ajustes e exceções. Carteira, orçamento, reserva e metas compartilham os vínculos financeiros. [Arquitetura](ARQUITETURA.md#parcelamentos-e-recorrências-da-026) · [Decisões D73–D79](DECISOES.md#parcelamentos-e-recorrências-da-026)
- **Dependências implantadas.** Reutiliza centavos e calendário da 02.2, carteira e baixas da 02.3, apuração da 02.4 e pagamentos por meta da 02.5. O IndexedDB v6 preserva as coleções anteriores, separa tentativa e histórico e rejeita o cliente v5 após a migração.
- **Validação e saída.** O CI oficial aprovou 166 testes, 42 etapas, 33 caminhos TypeScript, dois builds, seis combinações visuais e nove cenários nativos da 02.6. A revisão independente pós-integração do PR #22 confirmou a árvore integrada. O escopo experimental cobre navegador e dados fictícios. [Registro técnico](REGISTRO_TECNICO.md#parcelamentos-e-recorrências-da-026)

## 02.7 — Persistência local e backup

- **02.7-A encerrada.** A integração documental do PR #15 e a revisão final completaram P13. P01–P13 estão aprovados no escopo das prévias experimentais e da recuperação transacional. [Registro técnico](REGISTRO_TECNICO.md#fundação-da-persistência-local-da-027-a)
- **02.7-B integrada funcionalmente pelo PR #24.** Exportação JSON v1 por contexto, validação de integridade, prévia, confirmação explícita, restauração atômica e recuperação da cópia preventiva. IndexedDB v7 preserva os registros anteriores e bloqueia operações de gerações anteriores. A R01 ampliou a capacidade e manteve a exportação dos dados ativos quando somente a cópia preventiva está incompatível. [Arquitetura](ARQUITETURA.md#backup-e-restauração-segura-da-027-b) · [Decisões D81–D86](DECISOES.md#backup-e-restauração-segura-da-027-b)
- **Aceite e saída.** O CI oficial aprovou 173/173 testes, 45/45 etapas, seis combinações visuais e 12 cenários nativos. B01–B23 estão aprovados pelo Nikola. B24 foi concluído com a integração documental pelo PR #25 e a revisão independente final. [Registro técnico](REGISTRO_TECNICO.md#backup-e-restauração-segura-da-027-b)
- **Limites.** Testes em navegador com dados fictícios. O JSON é legível e deve ser guardado em local privado. Criptografia, autenticação, sincronização, migração de dados reais, reabertura offline e uso em Android físico seguem fora da validação desta etapa.

## 02.8 — Modernização da interface

- **Entrega funcional.** Navegação por ícones, identidade visual original, consulta mensal, ajuda contextual e fluxos de carteira, metas e backup integrados pelo PR #26. A V2 permanece sem PIN. O APK experimental serviu à avaliação visual em Android físico com armazenamento isolado.
- **Aceite.** Aprovação visual pelo proprietário, revisão independente, 175/175 testes, 45/45 etapas, 78/78 estágios nativos e seis combinações visuais em 320, 360 e 390 px, com fontes permitidas e bloqueadas. O CI concluiu parcelamentos, recorrências e restauração com conferência do saldo. [Arquitetura](ARQUITETURA.md#modernização-da-interface-da-028) · [Registro técnico](REGISTRO_TECNICO.md#modernização-da-interface-da-028)
- **Saída.** A consolidação documental entrou pelo [PR #27](https://github.com/micaelpeixoto/Nexo-Financeiro/pull/27), na base usada para iniciar a 02.9 por autorização específica.

## 02.9 — Relatórios e inteligência determinística

**Estado.** Funcionalmente integrada pelo PR #28. Consolidação documental local em revisão. A integração documental exige autorização específica.

- **Entrega funcional.** Três relatórios conciliados com a carteira, o orçamento e a reserva, quatro períodos, CSV protegido contra consulta obsoleta e Inteligência do Momento com até três cartões por prioridade contextual. A apresentação segue a identidade da 02.8, com refinamento visual do Gemini integrado e validado pelo Codex. REL11 e REL12 seguem fora da entrega. [Arquitetura](ARQUITETURA.md#relatórios-e-inteligência-determinística-da-029)
- **Validação.** O CI do PR #28 aprovou 48/48 etapas, 183/183 testes, 42 caminhos TypeScript, dois builds, seis combinações visuais acumuladas e os quatro cenários nativos de relatórios. As verificações locais também cobriram as três visões, a Inteligência do Momento, acessibilidade e conciliação do CSV. [Evidências e critérios AC29](REGISTRO_TECNICO.md#relatórios-e-inteligência-determinística-da-029)
- **Saída.** AC29-01–AC29-16 têm evidências no escopo executado, com as limitações registradas. AC29-17 é recomendado e ficou fora do escopo. AC29-18 permanece parcial até integração documental autorizada e revisão independente final. [Decisões da 02.9](DECISOES.md#relatórios-e-inteligência-determinística-da-029)

## 02.10 — Validação integrada e encerramento

- **Estado.** Sem início. A fase de validação integrada exige autorização própria.
- **Pendências recebidas.** Tutorial completo, manual ilustrado, boas-vindas, quebra de valores monetários do cartão Lazer em telas estreitas, investigação das intermitências do piloto visual e validação final em Android físico, incluindo exportação CSV pelo WebView. A geração de APK experimental depende da relevância da alteração para a avaliação em dispositivo.

- **Objetivo e escopo.** Conciliar o conjunto web e revisar riscos, limitações e resultados reproduzíveis. Registrar o que fica para a fase 03.
- **Dependência e início.** Subetapas anteriores revisadas e testes novos incluídos no fluxo de CI, mediante autorização. Definir ambiente de renderização isolado.
- **Reaproveitar ou modificar.** Usar a linha de base de Node, Bun, TypeScript, tsx e Vite. Comparar com os 17 testes legados e executar a suíte nova, separando falhas do produto de falhas do runner.
- **Risco e dados.** Confundir build bem-sucedido com validação de uso ou iniciar migração cedo. Ensaiar abertura, backup e recuperação somente com dados fictícios; verificar preservação do app antigo e do bundle.
- **Aceite, testes e saída.** Fluxos aprovados passam, build Vite isolado mantém lockfile e assets Android, evidências mobile são registradas e riscos remanescentes têm destino no roadmap. Encerramento depende de revisão e aprovação do proprietário. Firebase, publicação e migração continuam sujeitos a autorizações próprias.

## Otimização e validação

| Indicador | Linha de base e método de comparação |
|---|---|
| Build e dependências | A execução de referência aprovou o build Vite e instalou 184 pacotes. Comparar tamanho bruto e comprimido do build, módulos carregados sob demanda e dependências diretas e transitivas. |
| Inicialização, memória e renderizações | Sem medições comparativas. Medir abertura fria e quente, tempo até a tela utilizável, memória e quantidade e duração das renderizações nos mesmos fluxos. |
| Armazenamento e duplicidade | A leitura estática identificou duas rotas de gravação do estado e cálculos repetidos. Medir leituras, gravações, bytes e latência por ação. Revisar duplicidade com a mesma configuração de análise. |
| Resultados e cobertura dos testes | A linha de base tem 17 casos legados aprovados. O CI da 02.2 aprovou 52 testes permanentes, incluindo esses 17. O CI da 02.7-A aprovou 64 testes permanentes e 18 cenários separados de IndexedDB em navegador. O CI da 02.3 aprovou 86 testes permanentes e os 13 cenários nativos obrigatórios da carteira. O CI da 02.4 aprovou 105 testes permanentes e os cinco cenários nativos obrigatórios do orçamento. O CI da 02.5 aprovou 137 testes permanentes, seis combinações visuais e nove cenários nativos obrigatórios da reserva. A linha de base acumulada após o PR #22 é de 166 testes e 42 etapas oficiais aprovadas. Medir cobertura e resultados da versão nova por regra. Preservar a referência legada e distinguir testes de caracterização de testes de aceitação. |
| Qualidade, segurança e manutenção | Revisar integridade dos dados, isolamento, acessibilidade, dependências entre módulos e facilidade de revisar e reverter mudanças. Validar visualmente em 320, 360 e 390 px. |

Comparar funcionalidades equivalentes com ferramentas, condições de execução e volumes equivalentes de dados fictícios. Registrar diferenças que impeçam comparação direta. Os resultados da [linha de base](REGISTRO_TECNICO.md#linha-de-base-web-validada) não comprovam ganhos na nova versão. Evitar metas arbitrárias de redução de código. Ampliação do workflow exige autorização específica.

## Propostas para aprovação

- **P02-C.** Refinar os detalhes ainda abertos antes da respectiva implementação, incluindo casos de edição de séries, arredondamento percentual e o formato mínimo de registro de correções. Usar exemplos fictícios e preservar as regras já aprovadas.
- **P02-D.** Autorizar a ampliação do workflow somente quando houver novos arquivos de teste, com alteração de CI isolada e revisável.
- **P02-E — Atendida.** Após o encerramento da 02.1-D, o proprietário aprovou E01–E04 para o planejamento da 02.2 e F01–F10 para sua implementação.
