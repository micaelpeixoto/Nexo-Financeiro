// Executed in an auxiliary tab on the same Vite origin as the 02.5 visual probe.
export async function reserveBrowserFixture(action, goalId, storageVersion) {
  const {openIndexedDbWallets} = await import('/src/modules/financeiro/infrastructure/indexeddb-wallets.ts');
  const context = {userId: 'carteira-ficticia-v2'};
  const date = new Date();
  const today = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n, i) =>
    String(n).padStart(i === 0 ? 4 : 2, '0')).join('-');
  const wallet = await openIndexedDbWallets();
  const id = () => crypto.randomUUID();
  const dispatch = (operation, revision) => wallet.dispatch(context, {...operation, id: id()}, revision, today);
  async function prepare(operation) {
    const expectedRevision = (await wallet.find(context))?.revision ?? 0;
    const request = {ownerId: context.userId, schemaVersion: 2, expectedRevision, submittedOn: today,
      operation: {...operation, id: id(), effectiveDate: today}};
    await wallet.prepare(context, request, today);
    return request;
  }
  async function confirm(operation) {
    const request = await prepare(operation);
    const saved = await wallet.confirm(context, request, today);
    await wallet.dismiss(context, request);
    return saved.record;
  }
  async function replaceRecord(replacement) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('nexo-v2', storageVersion);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('wallets', 'readwrite');
        transaction.objectStore('wallets').put(replacement, undefined);
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
    } finally { db.close(); }
  }
  try {
    switch (action) {
      case 'fund': {
        const before = await wallet.find(context);
        if (before.operations.some(operation => operation.kind === 'opening')) throw new Error('A fixture exige uma carteira isolada.');
        const opening = await dispatch({kind: 'opening', amount: 100_000, referenceDate: today, confirmed: false}, before.revision);
        const income = await dispatch({kind: 'entry', category: 'Salário', description: 'Receita fictícia',
          amount: 50_000, dueDate: today}, opening.revision);
        await dispatch({kind: 'settle', entryId: income.operations.at(-1).id, effectiveDate: today}, income.revision);
        const goal = goalId ?? before.operations.filter(op => op.kind === 'goal-create').at(-1).goalId;
        await confirm({kind: 'reserve-transfer', transfer: 'save', amount: 10_000});
        await confirm({kind: 'reserve-transfer', transfer: 'contribute', amount: 5_000, goalId: goal});
        return goal;
      }
      case 'prepare-close':
        return (await prepare({kind: 'goal-close', goalId, status: 'completed', destination: 'reserve'})).operation.id;
      case 'confirm-close': {
        const {attempt} = await wallet.recover(context);
        const saved = await wallet.confirm(context, attempt, today);
        return saved.record.revision;
      }
      case 'discard': {
        const {attempt} = await wallet.recover(context);
        return wallet.dismiss(context, attempt);
      }
      case 'prepare-save':
        return (await prepare({kind: 'reserve-transfer', transfer: 'save', amount: 1_000})).operation.id;
      case 'series-state':
        return wallet.recover(context);
      case 'revision':
        return (await wallet.find(context)).revision;
      case 'corrupt':
        globalThis.reserveFixtureOriginal = await wallet.find(context);
        await replaceRecord({...globalThis.reserveFixtureOriginal, revision: 999});
        return true;
      case 'restore':
        await replaceRecord(globalThis.reserveFixtureOriginal);
        return true;
      default:
        throw new Error('Cenário de teste desconhecido.');
    }
  } finally { wallet.close(); }
}
