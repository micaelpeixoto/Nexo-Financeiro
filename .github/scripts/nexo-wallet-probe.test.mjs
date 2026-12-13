import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertWalletStorage} from './nexo-wallet-probe.mjs';

test('o cliente atual só abre nexo-v2 na versão 5', () => {
  assert.doesNotThrow(() => assertWalletStorage([['indexedDB'], ['open', 'nexo-v2', 5], ['open', 'nexo-v2', 5]]));
  assert.doesNotThrow(() => assertWalletStorage([['indexedDB'], ['open', 'nexo-v2', 6]], 6));
  assert.throws(() => assertWalletStorage([['indexedDB'], ['open', 'nexo-v2', 5]], 6), /fora do armazenamento/);
  assert.throws(() => assertWalletStorage([['indexedDB'], ['open', 'nexo-v2', 4]], 6), /fora do armazenamento/);
});

test('o verificador rejeita a versão anterior, versão futura e outro banco', () => {
  for (const args of [['nexo-v2', 4], ['nexo-v2', 6], ['nexo-v2'], ['financas_offline_db', 5]]) {
    assert.throws(() => assertWalletStorage([['indexedDB'], ['open', ...args]]), /fora do armazenamento/);
  }
});

test('o verificador exige abertura e preserva os bloqueios das APIs e da exclusão', () => {
  assert.throws(() => assertWalletStorage([['indexedDB']]), /não abriu/);
  for (const access of [['localStorage'], ['sessionStorage'], ['caches'], ['deleteDatabase', 'nexo-v2']]) {
    assert.throws(() => assertWalletStorage([['open', 'nexo-v2', 5], access]), /fora do armazenamento/);
  }
});

test('somente a preferência de boas-vindas pode acessar o localStorage', () => {
  const index = ['open', 'nexo-v2', 7];
  assert.doesNotThrow(() => assertWalletStorage([
    index, ['localStorage', 'getItem', 'nexo-v2:welcome-seen'], ['localStorage', 'setItem', 'nexo-v2:welcome-seen', '1'],
  ], 7));
  for (const access of [
    ['localStorage', 'getItem', 'wallet'], ['localStorage', 'setItem', 'nexo-v2:welcome-seen', 'carteira'],
    ['localStorage', 'clear'], ['localStorage', 'getItem', 'outro'],
  ]) assert.throws(() => assertWalletStorage([index, access], 7), /fora da preferência/);
});
