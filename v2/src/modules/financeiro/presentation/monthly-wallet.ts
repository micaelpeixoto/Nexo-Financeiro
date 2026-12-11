import {isIncome, type projectWallet} from '../domain/wallet.ts';
import {monthDates} from './wallet-views.ts';

type Projection = ReturnType<typeof projectWallet>;

function confirmedBalance(wallet: Projection, through: string, exclusive = false) {
  const reference = wallet.opening?.referenceDate;
  const include = (date: string) => (!reference || date >= reference) && (exclusive ? date < through : date <= through);
  let total = reference && include(reference) ? BigInt(wallet.opening!.amount) : 0n;
  let free = total;
  let reserve = 0n;
  for (const movement of wallet.movements) {
    if (movement.undone || !include(movement.operation.effectiveDate)) continue;
    const amount = BigInt(movement.effect);
    total += amount;
    if (!movement.goalId) free += amount;
    else if (movement.operation.kind === 'reverse') {
      if (movement.operation.goalDestination === 'free') free += amount;
      if (movement.operation.goalDestination === 'reserve') reserve += amount;
    }
  }
  for (const {operation, amount, freeEffect} of wallet.reserveEvents) {
    if (!include(operation.effectiveDate)) continue;
    free += BigInt(freeEffect);
    if (operation.kind === 'reserve-transfer') {
      if (operation.transfer === 'save' || operation.transfer === 'return-to-reserve') reserve += BigInt(operation.amount);
      if (operation.transfer === 'withdraw' || operation.transfer === 'allocate') reserve -= BigInt(operation.amount);
    } else if (operation.kind === 'goal-close' && operation.destination === 'reserve') {
      reserve += BigInt(amount ?? 0);
    }
  }
  return {free, total, reserve, goals: total - free - reserve};
}

// Reads the same settled movements and virtual commitments as the wallet. No draft is persisted or simulated as paid.
export function monthlyWallet(wallet: Projection, month: string, today: string) {
  const {first, last} = monthDates(month);
  const timing = last < today ? 'past' : first > today ? 'future' : 'current';
  const reference = wallet.opening?.referenceDate;
  const beforeReference = Boolean(reference && last < reference);
  const cutoff = last < today ? last : today;
  const confirmed = confirmedBalance(wallet, cutoff);
  const actualOpening = confirmedBalance(wallet, first, true).free;
  const opening = reference && reference >= first && reference <= cutoff ? BigInt(wallet.opening!.amount) : actualOpening;
  let received = 0n;
  let paid = 0n;
  let adjustments = 0n;
  for (const movement of wallet.movements) {
    const {effectiveDate} = movement.operation;
    if (movement.undone || effectiveDate < first || effectiveDate > cutoff || (reference && effectiveDate < reference)) continue;
    if (movement.operation.kind === 'reverse') adjustments += BigInt(movement.effect);
    else if (isIncome(movement.entry.category)) received += BigInt(movement.effect);
    else paid -= BigInt(movement.effect);
  }
  let receivable = 0n;
  let payable = 0n;
  let carried = 0n;
  const from = timing === 'past' ? first : '0001-01-01';
  for (const entry of wallet.entries) {
    const {amount, category, dueDate} = entry.operation;
    if (!isIncome(category) || entry.cancelled || entry.settlement || dueDate < from || dueDate > last) continue;
    if (dueDate < first) carried += BigInt(amount);
    else receivable += BigInt(amount);
  }
  for (const {operation} of wallet.commitments(from, last)) {
    if (operation.dueDate < first) carried -= BigInt(operation.amount);
    else payable += BigInt(operation.amount);
  }
  const estimatedOpening = confirmed.free + carried;
  return {
    timing, beforeReference, confirmed, opening, received, paid, adjustments, receivable, payable, carried,
    estimatedOpening, forecast: estimatedOpening + receivable - payable,
  };
}
