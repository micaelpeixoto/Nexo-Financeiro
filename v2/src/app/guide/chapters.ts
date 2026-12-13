import {BarChart3, CalendarDays, DatabaseBackup, ListChecks, PlusCircle, Target, Wallet} from 'lucide-react';
import home from './inicio.webp';
import goals from './metas.webp';
import series from './series.webp';
import backup from './backup.webp';
import reports from './relatorios.webp';

export const chapters = [
  {
    id: 'carteira', title: 'Início e saldo da carteira', icon: Wallet,
    intro: 'O Início reúne saldo livre, próximos vencimentos e avisos da Inteligência do Momento.',
    steps: [
      'Em Mais → Saldo inicial, informe quanto havia na carteira na data de referência. Esse valor não entra como receita.',
      'Use o seletor de mês para consultar o histórico ou a previsão. Saldo livre é o dinheiro disponível; o saldo total inclui reserva e metas.',
      'Abra os detalhes ou a ajuda ao lado de um indicador para entender o cálculo. Os avisos do Início levam à tela relacionada.',
    ],
    image: home, alt: 'Início da V2 com cartão de saldo livre e consulta mensal.',
  },
  {
    id: 'lancamentos', title: 'Lançamentos, extrato e calendário', icon: CalendarDays,
    intro: 'Vencimento é o dia previsto. A data efetiva diz quando o dinheiro realmente entrou ou saiu.',
    steps: [
      'Toque em +. Classifique receitas como Salário ou Extra. Para despesas, escolha Despesas, Lazer ou Reserva e Metas.',
      'No Extrato, filtre por período, categoria, situação ou texto. Abra o lançamento para registrar uma baixa, cancelar quando permitido ou consultar o histórico.',
      'Use o fluxo de revisão para desfazer uma baixa ou registrar um estorno ou reembolso vinculado. No Calendário, consulte separadamente pendências e movimentos efetivos.',
    ],
  },
  {
    id: 'series', title: 'Parcelamentos e recorrências', icon: PlusCircle,
    intro: 'Uma série organiza vários vencimentos sem duplicar pagamentos.',
    steps: [
      'Em +, escolha Criar parcelamento ou recorrência. Para um parcelamento, informe total, quantidade e primeiro vencimento. Para recorrência, use a frequência mensal ou anual.',
      'Revise as ocorrências e confirme. Uma compra fictícia de R$ 100,00 em três parcelas fica em R$ 33,34, R$ 33,33 e R$ 33,33.',
      'Abra um lançamento da série no Extrato para consultar detalhes e revisar a alteração ou o cancelamento aplicável. As baixas já registradas ficam no histórico.',
    ],
    image: series, alt: 'Fluxo de parcelamentos e recorrências da V2 em uma carteira fictícia.',
  },
  {
    id: 'orcamento', title: 'Orçamento e três pilares', icon: ListChecks,
    intro: 'O orçamento mostra teto, realizado, comprometido e restante por mês.',
    steps: [
      'Escolha orçamento fixo em reais ou porcentagens que somem 100%. No modo percentual, o teto usa a receita líquida efetiva do mês.',
      'Escolha aplicar só ao mês selecionado ou a partir dele. Para corrigir um mês anterior, confira a vigência e confirme a revisão.',
      'Use os limites por dia útil e corrido no Início como orientação. Eles indicam espaço no orçamento; o dinheiro disponível aparece no saldo livre.',
    ],
  },
  {
    id: 'metas', title: 'Reserva geral e metas', icon: Target,
    intro: 'Guardar do saldo livre muda onde o valor fica. A transferência interna mantém o saldo total.',
    steps: [
      'Na aba Metas, consulte a reserva geral e crie objetivos com nome, valor-alvo e prazo opcional.',
      'Abra uma meta para guardar, realocar ou pagar com o valor acumulado. Revise o destino antes de concluir ou cancelar uma meta.',
      'No Orçamento, compare o valor guardado com a meta mensal de economia. O percentual da renda guardado depende de receitas efetivas positivas.',
    ],
    image: goals, alt: 'Tela Reserva e Metas com cartões e ações da carteira de teste.',
  },
  {
    id: 'relatorios', title: 'Relatórios e exportação CSV', icon: BarChart3,
    intro: 'Em Mais → Relatórios, escolha o período e veja os mesmos movimentos sob perspectivas diferentes.',
    steps: [
      'Resumo mostra os totais, Evolução compara os meses e Demonstrativo detalha realizado, pendente e transferência.',
      'Escolha mês atual, mês passado, ano ou intervalo personalizado. No Demonstrativo, selecione a seção desejada e toque em Baixar CSV.',
      'O CSV segue o recorte completo, com datas e centavos. Se outra aba alterar os dados, atualize a consulta antes de exportar.',
    ],
    image: reports, alt: 'Resumo Financeiro da V2 com resultado, receitas e despesas fictícias.',
  },
  {
    id: 'backup', title: 'Backup, restauração e recuperação', icon: DatabaseBackup,
    intro: 'O backup JSON serve à recuperação. Guarde o arquivo em local privado, pois os dados são legíveis.',
    steps: [
      'Em Mais → Backup e restauração, exporte o JSON e guarde uma cópia em local separado.',
      'Selecione o arquivo para conferir a prévia. Ao confirmar uma substituição válida, a V2 guarda uma cópia preventiva local. Você pode revisar e cancelar antes de gravar.',
      'Se houver revisão financeira pendente, volte ao fluxo correspondente e confira a tentativa antes de confirmar ou descartar. A restauração exige que essas tentativas estejam resolvidas.',
      'Para explorar sem editar a carteira, abra Demonstração no menu Mais. A amostra é fictícia e somente para consulta.',
    ],
    image: backup, alt: 'Prévia de restauração do backup, com saldos fictícios para conferência.',
  },
] as const;
