# Arquitetura do Ecossistema Nexo

## Direção aprovada

Um aplicativo web com módulos internos. A escolha reduz a quantidade de repositórios, sessões, builds e publicações a administrar pelo celular. Um monorepo com apps independentes é opção se surgirem necessidades concretas de implantação separada. Repositórios independentes são adequados quando houver também governança separada. O código atual é referência e será reaproveitado seletivamente. [D18–D29](DECISOES.md)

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

## Limites e organização

- **Financeiro** controla carteira pessoal, recebimentos, gastos, orçamentos, reserva, metas, recorrências e relatórios pessoais. **Vendas** controla clientes, produtos, estoque, compras para revenda, venda, dívida, custo, lucro, caixa e reposição. Um módulo não acessa diretamente as tabelas do outro.
- **Inteligência** lê resumos por contratos. Regras determinísticas funcionam sem API. IA generativa e assistência integrada ficam condicionadas às avaliações aprovadas. Compras e Hub separado seguem em avaliação.
- **Comum**: identidade e interface, BRL e centavos, datas civis, identificadores, sessão, adaptadores de armazenamento, entrega de notificações e ferramentas de testes. **Por módulo**: regras, consultas, esquema, validações, critérios de alerta, relatórios e testes de domínio.
- Regras de domínio não importam React, Firebase ou outro módulo. Um coordenador de integração chama operações explícitas. Adaptadores implementam contratos de persistência. Evitar ciclos e o compartilhamento do `DatabaseState` legado. Cada informação tem uma tela principal de consulta.

Estrutura conceitual proposta, sujeita à revisão de nomes e fronteiras:

```text
src/
  app/                    composição e navegação
  modules/financeiro/     domínio, operações, interface e testes
  modules/vendas/         domínio, operações, interface e testes
  modules/inteligencia/   consultas e recomendações
  integration/            contratos e operações vinculadas
  shared/                 UI, dinheiro, datas e IDs
  infrastructure/         autenticação, persistência, backup e entrega de alertas
```

## Contratos financeiros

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

## Persistência, identidade e sincronização

**Sequência aprovada:** validar localmente primeiro, depois avaliar Firestore Spark. Proposta local: um armazenamento principal, com contrato transacional e revisões, em vez de duas cópias integrais concorrentes. IndexedDB foi aprovado como candidato inicial de armazenamento local. A escolha de candidato ainda exige validar o adaptador. Usar contratos distintos para Financeiro, Vendas e operações vinculadas.

**Disponibilidade offline.** Na fase 02, a persistência local armazena os dados do aplicativo no dispositivo. Consultas offline após fechar e reabrir dependem de a aplicação conseguir reabrir e de o armazenamento persistente estar disponível e validado. Na futura integração Firebase, o cache remoto começa em memória e não garante consultas após reabertura. Avaliar cache remoto em disco somente em aparelho confiável. Rascunhos persistentes são armazenados separadamente e não alteram saldos oficiais, estoque ou dívidas. Confirmar operações sincronizadas online, com ação do usuário e revalidação. Após perda de resposta, usar o mesmo ID para consultar ou retomar. O Firestore usa última escrita em mudanças sobre um documento e suas transações falham offline. [Offline](https://firebase.google.com/docs/firestore/manage-data/enable-offline) · [Transações](https://firebase.google.com/docs/firestore/manage-data/transactions)

**Segurança:** avaliar Google Auth em projeto separado da barbearia com acesso negado por padrão e autorizado pelo UID do proprietário. Restringir leitura e escrita, inclusive listagem, por contexto e módulo. Testar permissões e invariantes de operações vinculadas no emulador. Ao sair, encerrar consultas e apagar a visão em memória; definir tratamento dos rascunhos e do cache em aparelho compartilhado. Retirar PIN só após validação remota e local. [Condições de segurança](https://firebase.google.com/docs/firestore/security/rules-conditions)

**Custo:** referência da 01.6 de um banco Firestore gratuito por projeto, 1 GiB armazenado, 50.000 leituras/dia, 20.000 gravações/dia, 20.000 exclusões/dia e 10 GiB/mês de saída. A estimativa fictícia de 650 leituras e 160 gravações/dia está abaixo desses limites. Medir consultas, índices, reconexões, armazenamento e cotas próprias de Hosting e Auth no piloto. Não ativar Blaze ou serviços pagos. [Cotas](https://firebase.google.com/docs/firestore/quotas)

## Backup integrado e migração

JSON independente e versionado, com seções por módulo e referências a operações vinculadas. Backup integrado é o principal. Restauração parcial requer consistência completa e aviso explícito quando um vínculo exigir outra seção. Validar formato, valores, versões, IDs e vínculos, mostrar prévia, verificar cópia preventiva e manter a base antiga até concluir a ativação da restaurada. Sincronização e backup têm finalidades diferentes. Arquivos JSON podem conter informações financeiras sensíveis. A validação de integridade verifica consistência e não criptografa os dados. A criptografia permanece em avaliação. Backups financeiros reais devem ficar fora do GitHub.

Preservar o aplicativo legado e seu backup final. Após validação do novo app, escolher data de corte e cadastrar manualmente saldo inicial, pendências, parcelas futuras, reserva e metas. Conferir totais e evitar duplicidade entre a abertura e lançamentos já contabilizados nela.

## Propostas para aprovação ou validação posterior

- **A1.** Refinar nomes, fronteiras e interfaces antes das respectivas implementações. A arquitetura modular e IndexedDB como candidato inicial já estão aprovados.
- **A2.** Definir a política de arredondamento do custo médio, reversões, lucro disponível e conflitos de rascunhos.
- **A3.** Aprovar o piloto, as regras de proteção do cache, o contrato final de backup e o procedimento de restauração parcial antes de ativar sincronização. A data de corte permanece posterior à validação.
