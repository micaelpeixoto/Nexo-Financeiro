import assert from 'node:assert/strict';

export function instrumentWalletStorage() {
  const accesses = [];
  Object.defineProperty(window, '__nexoWalletStorage', {value: accesses});
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
    let owner = window;
    while (owner && !Object.hasOwn(owner, name)) owner = Object.getPrototypeOf(owner);
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, name);
    if (!descriptor?.get || (owner === window && !descriptor.configurable)) throw new Error('API sem instrumentação: ' + name);
    Object.defineProperty(window, name, {...descriptor, get() {
      accesses.push([name]);
      return descriptor.get.call(this);
    }});
  }
  for (const method of ['open', 'deleteDatabase']) {
    const original = IDBFactory.prototype[method];
    IDBFactory.prototype[method] = function (...args) {
      accesses.push([method, ...args]);
      return original.apply(this, args);
    };
  }
}

export function assertWalletStorage(accesses, version = 5) {
  assert.ok(accesses.some(row => row[0] === 'open'), 'Carteira não abriu o IndexedDB');
  for (const access of accesses) {
    if (access[0] === 'indexedDB') assert.deepEqual(access, ['indexedDB']);
    else assert.deepEqual(access, ['open', 'nexo-v2', version], 'Acesso fora do armazenamento aprovado da V2');
  }
}
