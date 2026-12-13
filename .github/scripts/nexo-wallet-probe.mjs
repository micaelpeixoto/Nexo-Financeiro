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
      const storage = descriptor.get.call(this);
      if (name !== 'localStorage') {
        accesses.push([name]);
        return storage;
      }
      return new Proxy(storage, {
        get(target, property) {
          if (property === 'getItem' || property === 'setItem') return (...args) => {
            accesses.push(['localStorage', property, ...args]);
            return target[property](...args);
          };
          accesses.push(['localStorage']);
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, property, value) {
          accesses.push(['localStorage']);
          return Reflect.set(target, property, value, target);
        },
        deleteProperty(target, property) {
          accesses.push(['localStorage']);
          return Reflect.deleteProperty(target, property);
        },
      });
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
    if (access[0] === 'localStorage' && access.length > 1) {
      const [, method] = access;
      assert.deepEqual(access, method === 'getItem' ? ['localStorage', 'getItem', 'nexo-v2:welcome-seen']
        : ['localStorage', 'setItem', 'nexo-v2:welcome-seen', '1'], 'Acesso fora da preferência de boas-vindas');
    } else if (access[0] === 'indexedDB') assert.deepEqual(access, ['indexedDB']);
    else assert.deepEqual(access, ['open', 'nexo-v2', version], 'Acesso fora do armazenamento aprovado da V2');
  }
}
