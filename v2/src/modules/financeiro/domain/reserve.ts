import {civilDate} from '../../../shared/dates/civil-date.ts';
import {addCents, cents, positiveCents, subtractCents} from '../../../shared/money/money.ts';

export type ReserveDestination = 'free' | 'reserve';
export type Goal = {id: string; name: string; target: number; dueDate?: string; balance: number;
  status: 'active' | 'completed' | 'cancelled'};
type Transfer = 'save' | 'withdraw' | 'contribute' | 'allocate' | 'return-to-reserve';
type Dated = {id: string; effectiveDate: string};
export type ReserveOperation =
  | (Dated & {kind: 'goal-create' | 'goal-edit'; goalId: string; name: string; target: number; dueDate?: string})
  | (Dated & {kind: 'reserve-transfer'; transfer: Transfer; amount: number; goalId?: string})
  | (Dated & {kind: 'goal-close'; goalId: string; status: 'completed' | 'cancelled'; destination?: ReserveDestination});

export class WalletRuleError extends Error {}

export function invalid(message: string): never {
  throw new WalletRuleError(message);
}

export function requiredText(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') invalid('Informe um identificador ou texto válido.');
  return value;
}

export function reserveDestination(value: unknown): ReserveDestination {
  if (value === 'free' || value === 'reserve') return value;
  return invalid('Escolha o saldo livre ou a reserva geral como destino.');
}

export function validateReserveOperation(o: Record<string, unknown>, id: string): ReserveOperation {
  const effectiveDate = civilDate(o.effectiveDate as string);
  switch (o.kind) {
    case 'goal-create':
    case 'goal-edit':
      return {id, kind: o.kind, effectiveDate, goalId: requiredText(o.goalId), name: requiredText(o.name).trim(),
        target: positiveCents(o.target as number), dueDate: o.dueDate === undefined ? undefined : civilDate(o.dueDate as string)};
    case 'reserve-transfer': {
      const transfer = o.transfer;
      if (transfer !== 'save' && transfer !== 'withdraw' && transfer !== 'contribute' &&
          transfer !== 'allocate' && transfer !== 'return-to-reserve') invalid('Movimentação de reserva inválida.');
      const usesGoal = transfer !== 'save' && transfer !== 'withdraw';
      if (!usesGoal && o.goalId !== undefined) invalid('Esta movimentação só envolve a reserva geral e o saldo livre.');
      return {id, kind: o.kind, effectiveDate, transfer, amount: positiveCents(o.amount as number),
        goalId: usesGoal ? requiredText(o.goalId) : undefined};
    }
    case 'goal-close':
      if (o.status !== 'completed' && o.status !== 'cancelled') invalid('Encerramento de meta inválido.');
      return {id, kind: o.kind, effectiveDate, goalId: requiredText(o.goalId), status: o.status,
        destination: o.destination === undefined ? undefined : reserveDestination(o.destination)};
    default:
      return invalid('Tipo de operação da carteira inválido.');
  }
}

export const reserveLabels = {
  save: 'Guardar na reserva', withdraw: 'Resgatar da reserva', contribute: 'Aportar na meta',
  allocate: 'Transferir da reserva para a meta', 'return-to-reserve': 'Transferir da meta para a reserva',
} as const;

export type ReserveEvent = {operation: ReserveOperation; freeEffect: number; amount?: number};

export function reserveIndicator(events: readonly ReserveEvent[], month: string, netRevenue: number) {
  const selected = civilDate(`${month}-01`).slice(0, 7);
  const base = cents(netRevenue);
  const total = events.reduce((sum, event) => event.operation.effectiveDate.startsWith(selected)
    ? addCents(sum, event.freeEffect) : sum, cents(0));
  return {net: subtractCents(0, total), percentage: base > 0 ? (-total * 100) / base : undefined};
}

export function reserveProjection() {
  const goals = new Map<string, Goal>();
  const events: ReserveEvent[] = [];
  let reserve = cents(0);
  let saved = cents(0);
  const debit = (balance: number, amount: number) => {
    if (amount > balance) invalid('O valor excede o saldo disponível na origem.');
    return subtractCents(balance, amount);
  };
  function activeGoal(id: string) {
    const goal = goals.get(id);
    if (!goal || goal.status !== 'active') invalid('Escolha uma meta ativa.');
    return goal;
  }
  function creditGoal(goal: Goal, amount: number) {
    goal.balance = addCents(goal.balance, amount);
    saved = addCents(saved, amount);
  }
  function debitGoal(goal: Goal, amount: number) {
    goal.balance = debit(goal.balance, amount);
    saved = subtractCents(saved, amount);
  }
  const free = (patrimony: number) => subtractCents(patrimony, addCents(reserve, saved));

  function apply(operation: ReserveOperation, patrimony: number) {
    let freeEffect = 0;
    let amount: number | undefined;
    switch (operation.kind) {
      case 'goal-create': {
        const {goalId, name, target, dueDate} = operation;
        if (goals.has(goalId)) invalid('Identificador de meta já utilizado.');
        goals.set(goalId, {id: goalId, name, target, dueDate, balance: 0, status: 'active'});
        break;
      }
      case 'goal-edit': {
        const {goalId, name, target, dueDate} = operation;
        Object.assign(activeGoal(goalId), {name, target, dueDate});
        break;
      }
      case 'reserve-transfer': {
        amount = operation.amount;
        const goal = operation.goalId === undefined ? undefined : activeGoal(operation.goalId);
        switch (operation.transfer) {
          case 'save':
            debit(free(patrimony), amount);
            reserve = addCents(reserve, amount);
            freeEffect = -amount;
            break;
          case 'withdraw':
            reserve = debit(reserve, amount);
            freeEffect = amount;
            break;
          case 'contribute':
            debit(free(patrimony), amount);
            creditGoal(goal!, amount);
            freeEffect = -amount;
            break;
          case 'allocate':
            reserve = debit(reserve, amount);
            creditGoal(goal!, amount);
            break;
          case 'return-to-reserve':
            debitGoal(goal!, amount);
            reserve = addCents(reserve, amount);
            break;
        }
        break;
      }
      case 'goal-close': {
        const goal = activeGoal(operation.goalId);
        amount = goal.balance;
        if (amount && !operation.destination) invalid('Escolha o destino do saldo restante da meta.');
        debitGoal(goal, amount);
        if (operation.destination === 'reserve') reserve = addCents(reserve, amount);
        if (operation.destination === 'free') freeEffect = amount;
        goal.status = operation.status;
        break;
      }
    }
    addCents(reserve, saved);
    events.push({operation, freeEffect, amount});
  }

  return {
    apply, free, events, goals,
    spend(id: string, amount: number) { debitGoal(activeGoal(id), amount); },
    refund(id: string, destination: 'goal' | ReserveDestination, amount: number) {
      const goal = goals.get(id);
      if (!goal || (goal.status === 'active') !== (destination === 'goal')) {
        invalid('Use a meta original se ativa. Para uma meta encerrada, escolha outro destino.');
      }
      if (destination === 'goal') creditGoal(goal, amount);
      if (destination === 'reserve') reserve = addCents(reserve, amount);
      addCents(reserve, saved);
    },
    figures() { return {reserve, savedInGoals: saved, totalSaved: addCents(reserve, saved), goals: [...goals.values()]}; },
  };
}
