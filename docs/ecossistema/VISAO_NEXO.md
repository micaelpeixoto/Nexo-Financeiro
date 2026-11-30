# Visão do Ecossistema Nexo

## Propósito

Um aplicativo web modular, simples de operar e manter pelo celular, para uso individual de múltiplos usuários previamente autorizados. Cada usuário mantém seus dados e operações independentes. [Acesso e isolamento](DECISOES.md#arquitetura-multiusuário) A meta é R$ 0,00 de custo adicional. A identidade carmim, escura e branca e a praticidade da navegação do Nexo original orientam o produto.

## Módulos

- **Financeiro** — carteira pessoal consolidada, planejamento, extrato, orçamento, reserva e metas. Os pilares são Despesas, Lazer e Reserva e Metas.
- **Vendas** — produtos, estoque, clientes, vendas, fiado, custos, lucro, caixa comercial e reposição inteligente. Validade, códigos de barras e gestão fiscal ficam fora do escopo inicial.
- **Inteligência** — regras determinísticas locais no primeiro nível. IA generativa no segundo e assistência integrada entre módulos no terceiro dependem de viabilidade, privacidade e gratuidade. Ações de agentes exigem autorização, e cálculos financeiros permanecem determinísticos.
- **Compras** — possibilidade futura. A reposição começa em Vendas. Um Hub separado depende de necessidade demonstrada e aprovação.

## Direção do produto

A carteira pessoal e o caixa comercial são separados. Operações que cruzam os dois mantêm vínculos explícitos. O usuário tem um local principal para consultar cada informação. A prioridade é web, com Android após estabilização da versão web.

A modernização segue por reconstrução seletiva. O aplicativo original permanece disponível durante o desenvolvimento e orienta a identidade visual e os fluxos úteis. Seus dados e backups serão preservados. A substituição depende de validação e aprovação. [Estratégia aprovada](DECISOES.md#reconstrução-seletiva) O demonstrador aprovado usa exclusivamente dados fictícios, com publicação em etapa própria. A validação local precede a avaliação de serviços remotos.

## Documentos de referência

- [Decisões aprovadas e questões abertas](DECISOES.md)
- [Arquitetura e integração](ARQUITETURA.md)
- [Roadmap](ROADMAP.md) e [plano da fase 02](PLANO_MODERNIZACAO.md)
- [Auditoria consolidada](AUDITORIA_TECNICA.md) e [registro técnico](REGISTRO_TECNICO.md)
