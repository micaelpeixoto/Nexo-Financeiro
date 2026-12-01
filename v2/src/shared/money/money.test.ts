import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  MAX_CENTS, cents, positiveCents, addCents, subtractCents, compareCents,
  parseBRLCents, formatBRL, splitInstallments,
} from './money.ts';

test('centavos genéricos permitem zero e negativos dentro do limite', () => {
  assert.equal(cents(-0), 0);
  assert.equal(cents(1), 1);
  assert.equal(cents(-MAX_CENTS), -MAX_CENTS);
  assert.equal(cents(MAX_CENTS), MAX_CENTS);
});

test('validação monetária rejeita valores acima do limite e frações de centavo', () => {
  for (const value of [MAX_CENTS + 1, -MAX_CENTS - 1, 0.01, -0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => cents(value), RangeError);
  }
});

test('valor de lançamento tem mínimo de um centavo', () => {
  assert.equal(positiveCents(1), 1);
  assert.equal(positiveCents(MAX_CENTS), MAX_CENTS);
  for (const value of [0, -1, 1.01, MAX_CENTS + 1]) {
    assert.throws(() => positiveCents(value), RangeError);
  }
});

test('soma, subtração e comparação usam centavos inteiros', () => {
  assert.equal(addCents(10, 20), 30);
  assert.equal(addCents(MAX_CENTS, -MAX_CENTS), 0);
  assert.equal(subtractCents(-20, -10), -10);
  assert.equal(subtractCents(0, MAX_CENTS), -MAX_CENTS);
  assert.equal(compareCents(-1, 0), -1);
  assert.equal(compareCents(1, 1), 0);
  assert.equal(compareCents(1, -1), 1);
});

test('operações validam ambos os operandos e o resultado', () => {
  for (const operation of [addCents, subtractCents, compareCents]) {
    assert.throws(() => operation(0, 0.1), RangeError);
    assert.throws(() => operation(MAX_CENTS + 1, -1), RangeError);
  }
  for (const sign of [-1, 1]) {
    assert.throws(() => addCents(sign * MAX_CENTS, sign), RangeError);
    assert.throws(() => subtractCents(sign * MAX_CENTS, -sign), RangeError);
  }
});

test('converte texto brasileiro em centavos exatos', () => {
  const cases = [
    ['100', 10_000], ['100,5', 10_050], ['100,50', 10_050], ['0,01', 1],
    ['-0,01', -1], ['-0,00', 0], ['999999999,99', MAX_CENTS], ['-999999999,99', -MAX_CENTS],
    ['0001,03', 103],
  ] as const;
  for (const [input, result] of cases) assert.equal(parseBRLCents(input), result, input);
});

test('rejeita sintaxe monetária inválida e extrapolação do limite', () => {
  for (const value of ['', ' ', '100,', '0,001', '-0,001', '1e2', 'NaN', 'Infinity', 'R$ 1,00',
    '1.000,99', '100.50', '.01', '1\n', ' 1 ', '1,2,3']) {
    assert.throws(() => parseBRLCents(value), TypeError, JSON.stringify(value));
  }
  for (const value of ['1000000000', '-1000000000,00', '9'.repeat(400)]) {
    assert.throws(() => parseBRLCents(value), RangeError);
  }
});

test('formata BRL sem usar reais decimais para os cálculos', () => {
  assert.equal(formatBRL(0), 'R$ 0,00');
  assert.equal(formatBRL(1), 'R$ 0,01');
  assert.equal(formatBRL(-105), '-R$ 1,05');
  assert.equal(formatBRL(123_456), 'R$ 1.234,56');
  assert.equal(formatBRL(MAX_CENTS), 'R$ 999.999.999,99');
  assert.equal(formatBRL(-MAX_CENTS), '-R$ 999.999.999,99');
  assert.throws(() => formatBRL(NaN), RangeError);
});

test('parcelamentos distribuem o resíduo começando pelas primeiras parcelas', () => {
  assert.deepEqual(splitInstallments(10_000, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitInstallments(5, 3), [2, 2, 1]);
  assert.deepEqual(splitInstallments(100, 1), [100]);
  assert.throws(() => splitInstallments(2, 3), /pelo menos um centavo/);
});

test('limites de quantidade e de valor são validados no parcelamento', () => {
  for (const count of [0, -1, 1.5, 121, NaN, Infinity]) {
    assert.throws(() => splitInstallments(200, count), RangeError);
  }
  for (const amount of [0, -1, 1.01, MAX_CENTS + 1]) {
    assert.throws(() => splitInstallments(amount, 1), RangeError);
  }
});

test('propriedade determinística: total e ordem dos centavos nas 120 quantidades', () => {
  for (let count = 1; count <= 120; count++) {
    for (const total of [count, count + 1, count * 17 - 1, count * 295 + 37, MAX_CENTS]) {
      const parts = splitInstallments(total, count);
      assert.equal(parts.length, count);
      assert.equal(parts.reduce((sum, amount) => addCents(sum, amount), cents(0)), total);
      for (const [index, amount] of parts.entries()) {
        assert.ok(Number.isSafeInteger(amount) && amount >= 1);
        assert.ok(parts[0] - amount <= 1);
        if (index > 0) assert.ok(parts[index - 1] >= amount);
      }
    }
  }
});
