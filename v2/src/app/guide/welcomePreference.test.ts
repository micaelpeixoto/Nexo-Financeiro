import assert from 'node:assert/strict';
import {test} from 'node:test';
import {markWelcomeSeen, shouldShowWelcome, welcomePreferenceKey} from './welcomePreference.ts';

test('boas-vindas são automáticas apenas antes de a preferência local ser marcada', () => {
  const data = new Map<string, string>([['outro', 'preservado']]);
  const storage = () => ({
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  });
  assert.equal(shouldShowWelcome(storage), true);
  markWelcomeSeen(storage);
  assert.equal(shouldShowWelcome(storage), false);
  assert.deepEqual([...data], [['outro', 'preservado'], [welcomePreferenceKey, '1']]);
});

test('falha no acesso à preferência mantém a navegação disponível', () => {
  const denied = () => { throw new Error('Acesso indisponível'); };
  assert.equal(shouldShowWelcome(denied), false);
  assert.doesNotThrow(() => markWelcomeSeen(denied));
});
