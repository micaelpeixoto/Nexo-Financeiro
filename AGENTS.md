# Instruções para agentes — Ecossistema Nexo

- Analise antes de modificar; planeje e solicite aprovação para decisões importantes.
- O aplicativo original é referência, não especificação imutável. Justifique reaproveitamento, refatoração ou substituição. Preserve identidade visual e funcionalidades úteis, salvo mudança aprovada.
- Mantenha os pilares Despesas, Lazer e Reserva e Metas, sem excesso de categorias na interface.
- Meta de custo adicional R$ 0,00. Não habilite faturamento ou serviços pagos sem autorização. Firebase Spark em projeto separado da barbearia, condicionado à viabilidade.
- Preserve dados, backups e compatibilidade de migração. Não utilize dados financeiros reais em testes, logs ou serviços de IA. Não exponha credenciais.
- Separe finanças comerciais e pessoais; evite duplicidade de lançamentos. Não implemente inicialmente validade, códigos de barras ou gestão fiscal.
- Cálculos financeiros determinísticos, com testes; IA generativa interpreta resultados, não substitui a lógica contábil. Operações propostas por agentes exigem autorização.
- Trabalhe incrementalmente em cópia ou branch separada. Não publique, faça merge ou altere a "main" sem aprovação. Confira o estado do Git antes e depois.
- Na reconstrução seletiva, preserve o aplicativo original. Use "modernizacao/nexo-v2" como destino dos PRs intermediários de implementação somente após concluir a atualização documental e obter autorização específica. A integração definitiva à "main" exige validação e autorização própria.
- Antes de instalar dependências, confira manifesto, lockfile, versões e permissões. Não contorne controles de segurança. Não execute scripts desconhecidos sem inspeção.
- Registre comandos, resultados, falhas e limitações; não declare testes ou builds aprovados sem execução. Use dados fictícios e cubra regressões.
- Explique em português, para iniciante: problema, alternativas, vantagens/desvantagens, recomendação, comandos e critérios de validação. Priorize fluxo pelo celular.
- Consulte docs/ecossistema/ para visão, roadmap, decisões e registros. Documentos antigos são referências a verificar, não requisitos automaticamente aprovados.

- Ao final de cada relatório, liste separadamente as propostas relevantes que dependem de aprovação do proprietário. Identifique cada proposta para permitir aprovação individual ou conjunta.
- Consulte [Decisões](docs/ecossistema/DECISOES.md) antes de definir comportamento, [Arquitetura](docs/ecossistema/ARQUITETURA.md) antes de cruzar módulos e [Plano de modernização](docs/ecossistema/PLANO_MODERNIZACAO.md) antes de iniciar uma etapa. A aprovação de uma direção não autoriza sua execução.

## Responsabilidades e aprovação

- Codex é o único executor habitual das alterações no repositório. Implementa, testa e executa branches, commits, publicação, Pull Requests e merges quando autorizados pelo proprietário.
- ChatGPT atua como arquiteto, mentor e revisor independente. Usa sua integração com o GitHub para consultas e verificações. Qualquer exceção de escrita exige autorização expressa do proprietário.
- Fluxo oficial: planejamento pelo ChatGPT → aprovação do proprietário → implementação e testes pelo Codex → publicação do PR pelo Codex → revisão independente pelo ChatGPT → autorização do proprietário → merge pelo Codex → verificação final.
- A autorização para implementar ou publicar não autoriza o merge. Solicite autorização expressa para o merge após a revisão independente.

## Uso proporcional da IA e da infraestrutura

- ChatGPT usa Médio como padrão, Instant em tarefas simples e Alto em tarefas críticas.
- Codex usa Médio como padrão, Baixo em tarefas simples e Alto em tarefas críticas. Extra Alto é excepcional e exige justificativa.
- Antes de atividades relevantes, Nikola recomenda o nível adequado. Escreva prompts objetivos e reaproveite apenas o contexto necessário. Créditos adicionais exigem autorização.
- Mantenha testes, CI e evidências suficientes para proteger o projeto. Evite complexidade e consumo sem benefício demonstrável. Preserve a divisão de responsabilidades acima. [D44–D45](docs/ecossistema/DECISOES.md#consolidação-da-fundação-modular)
