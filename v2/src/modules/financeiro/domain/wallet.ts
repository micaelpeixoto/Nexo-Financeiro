import {civilDate, type CivilDate} from '../../../shared/dates/civil-date.ts';
import {addCents, cents, positiveCents, subtractCents, type Cents} from '../../../shared/money/money.ts';

export const incomeCategories = ['Salário', 'Extra'] as const;
export const expenseCategories = ['Despesas', 'Lazer', 'Reserva e Metas'] as const;
export type WalletCategory = typeof incomeCategories[number] | typeof expenseCategories[number];

export type WalletOperation =
  | {id: string; kind: 'opening'; amount: number; referenceDate: string; confirmed: boolean}
  | {id: string; kind: 'entry'; category: WalletCategory; description: string; amount: number; dueDate: string}
  | {id: string; kind: 'settle'; entryId: string; effectiveDate: string}
  | {id: string; kind: 'cancel'; entryId: string}
  | {id: string; kind: 'undo'; settlementId: string}
  | {id: string; kind: 'reverse'; settlementId: string; amount: number; effectiveDate: string; reason: 'estorno' | 'reembolso'};

type Operation<K extends WalletOperation['kind']> = Extract<WalletOperation, {kind: K}>;
type Settlement = {operation: Operation<'settle'>; reversed: Cents; undone: boolean};
export type WalletEntry = {operation: Operation<'entry'>; cancelled: boolean; settlement?: Settlement};
export type WalletMovement = {
  operation: Operation<'settle' | 'reverse'>;
  entry: Operation<'entry'>;
  effect: Cents;
  undone: boolean;
};

export class WalletRuleError extends Error {}

function invalid(message: string): never {
  throw new WalletRuleError(message);
}

export function isIncome(category: WalletCategory): boolean {
  return category === 'Salário' || category === 'Extra';
}

function requiredText(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') invalid('Informe um identificador ou texto válido.');
  return value;
}

export function walletObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Registro de carteira inválido.');
  return value as Record<string, unknown>;
}

/** Read only known fields, in canonical order, before comparing repeated operation IDs. */
export function validateWalletOperation(value: unknown): WalletOperation {
  const o = walletObject(value);
  const id = requiredText(o.id);
  const entries: readonly unknown[] = [...incomeCategories, ...expenseCategories];
  switch (o.kind) {
    case 'opening':
      if (typeof o.confirmed !== 'boolean') invalid('Confirmação do saldo inicial inválida.');
      return {id, kind: o.kind, amount: cents(o.amount as number), referenceDate: civilDate(o.referenceDate as string), confirmed: o.confirmed};
    case 'entry':
      if (!entries.includes(o.category)) invalid('Selecione uma categoria da carteira.');
      return {id, kind: o.kind, category: o.category as WalletCategory, description: requiredText(o.description).trim(),
        amount: positiveCents(o.amount as number), dueDate: civilDate(o.dueDate as string)};
    case 'settle':
      return {id, kind: o.kind, entryId: requiredText(o.entryId), effectiveDate: civilDate(o.effectiveDate as string)};
    case 'cancel':
      return {id, kind: o.kind, entryId: requiredText(o.entryId)};
    case 'undo':
      return {id, kind: o.kind, settlementId: requiredText(o.settlementId)};
    case 'reverse':
      if (o.reason !== 'estorno' && o.reason !== 'reembolso') invalid('Informe o tipo da reversão.');
      return {id, kind: o.kind, settlementId: requiredText(o.settlementId), amount: positiveCents(o.amount as number),
        effectiveDate: civilDate(o.effectiveDate as string), reason: o.reason};
    default:
      return invalid('Tipo de operação da carteira inválido.');
  }
}

export function validateWalletOperationDate(operation: WalletOperation, today: string): void {
  const limit = civilDate(today);
  if (operation.kind === 'opening' && operation.referenceDate > limit) invalid('A data de referência não pode estar no futuro.');
  if ('effectiveDate' in operation && civilDate(operation.effectiveDate) > limit) invalid('A data efetiva não pode estar no futuro.');
}

export function validateWalletPeriod(operation: WalletOperation, current: ReturnType<typeof projectWallet>): void {
  if (operation.kind === 'opening' && operation.referenceDate !== current.opening?.referenceDate &&
      current.movements.some(movement => movement.operation.effectiveDate < operation.referenceDate)) {
    invalid('A referência sobrepõe movimentações existentes. Escolha uma data até a primeira movimentação.');
  }
  if ('effectiveDate' in operation && current.opening && operation.effectiveDate < current.opening.referenceDate) {
    invalid('A data efetiva não pode anteceder a referência do saldo inicial.');
  }
}

export function settlementTiming(entry: Operation<'entry'>, effectiveDate: string): string {
  const income = isIncome(entry.category);
  if (effectiveDate === entry.dueDate) return income ? 'Recebimento no vencimento' : 'Pagamento no vencimento';
  if (effectiveDate < entry.dueDate) return income ? 'Recebimento antecipado' : 'Pagamento antecipado';
  return income ? 'Recebimento em atraso' : 'Pagamento em atraso';
}

export function entryStatus(entry: WalletEntry, today: CivilDate): 'Cancelado' | 'Baixado' | 'Em atraso' | 'Pendente' {
  if (entry.cancelled) return 'Cancelado';
  if (entry.settlement) return 'Baixado';
  return entry.operation.dueDate < today ? 'Em atraso' : 'Pendente';
}

export function projectWallet(history: readonly WalletOperation[]) {
  const entries = new Map<string, WalletEntry>();
  const settlements = new Map<string, {entry: WalletEntry; settlement: Settlement; movement: WalletMovement}>();
  const movements: WalletMovement[] = [];
  const ids = new Set<string>();
  let opening: Operation<'opening'> | undefined;

  for (const operation of history) {
    if (ids.has(operation.id)) invalid('Histórico contém um identificador repetido.');
    ids.add(operation.id);
    switch (operation.kind) {
      case 'opening':
        if (opening && !operation.confirmed) invalid('Confirme a alteração do saldo inicial.');
        opening = operation;
        break;
      case 'entry':
        entries.set(operation.id, {operation, cancelled: false});
        break;
      case 'cancel':
      case 'settle': {
        const entry = entries.get(operation.entryId);
        if (!entry || entry.cancelled || entry.settlement) invalid('A operação exige um lançamento pendente.');
        if (operation.kind === 'cancel') {
          entry.cancelled = true;
          break;
        }
        const settlement = {operation, reversed: cents(0), undone: false};
        const effect = cents(isIncome(entry.operation.category) ? entry.operation.amount : -entry.operation.amount);
        const movement = {operation, entry: entry.operation, effect, undone: false};
        entry.settlement = settlement;
        settlements.set(operation.id, {entry, settlement, movement});
        movements.push(movement);
        break;
      }
      case 'undo':
      case 'reverse': {
        const original = settlements.get(operation.settlementId);
        if (!original || original.settlement.undone) invalid('A operação exige uma baixa ativa.');
        const {entry, settlement, movement} = original;
        if (operation.kind === 'undo') {
          if (settlement.reversed !== 0) invalid('A baixa já possui reversões vinculadas.');
          settlement.undone = true;
          movement.undone = true;
          entry.settlement = undefined;
          break;
        }
        if (operation.effectiveDate < settlement.operation.effectiveDate) invalid('A reversão não pode anteceder a baixa.');
        if (operation.amount > subtractCents(entry.operation.amount, settlement.reversed)) invalid('O valor excede o disponível para reversão.');
        settlement.reversed = addCents(settlement.reversed, operation.amount);
        movements.push({operation, entry: entry.operation,
          effect: cents(isIncome(entry.operation.category) ? -operation.amount : operation.amount), undone: false});
        break;
      }
    }
  }

  let balance = cents(opening?.amount ?? 0);
  let income = cents(0);
  let expenses = cents(0);
  let adjustments = cents(0);
  for (const m of movements) {
    if (m.undone || (opening && m.operation.effectiveDate < opening.referenceDate)) continue;
    balance = addCents(balance, m.effect);
    if (m.operation.kind === 'reverse') adjustments = addCents(adjustments, m.effect);
    else if (isIncome(m.entry.category)) income = addCents(income, m.effect);
    else expenses = subtractCents(expenses, m.effect);
  }
  return {opening, entries: [...entries.values()], movements, balance, income, expenses, adjustments};
}
