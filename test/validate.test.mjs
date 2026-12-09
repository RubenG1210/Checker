import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  cleanBarcode,
  cleanEntry,
  cleanFood,
  cleanId,
  cleanNumber,
  cleanProfile,
  cleanText,
  cleanWater,
  isPlainObject,
  validDate,
} from '../js/validate.js';

// The backup parser uses IndexedDB for applyBackup only, so importing the
// module is safe here. parseBackup itself is pure.
import { parseBackup } from '../js/backup.js';

test('cleanText strips control characters and limits length', () => {
  assert.equal(cleanText('  Milk\u0000  '), 'Milk');
  assert.equal(cleanText('a\u202Eb'), 'a b');
  assert.equal(cleanText('x'.repeat(500), 10).length, 10);
  assert.equal(cleanText(null), '');
});

test('cleanNumber rejects unusable values', () => {
  assert.equal(cleanNumber('12.345', 0, 100), 12.35);
  assert.equal(cleanNumber('12,5', 0, 100), 12.5);
  assert.equal(cleanNumber('abc', 0, 100), null);
  assert.equal(cleanNumber(Number.POSITIVE_INFINITY, 0, 100), null);
  assert.equal(cleanNumber(101, 0, 100), null);
  assert.equal(cleanNumber('', 0, 100), 0);
  assert.equal(cleanNumber('', 0, 100, { required: true }), null);
});

test('validDate accepts real dates only', () => {
  assert.equal(validDate('2026-12-09'), '2026-12-09');
  assert.equal(validDate('2024-02-29'), '2024-02-29');
  assert.equal(validDate('2025-02-30'), null);
  assert.equal(validDate('2026-13-01'), null);
  assert.equal(validDate('09/12/2026'), null);
  assert.equal(validDate('1999-01-01'), null);
});

test('cleanId only accepts simple ids', () => {
  assert.equal(cleanId('abc-123-def'), 'abc-123-def');
  assert.equal(cleanId('<script>'), null);
  assert.equal(cleanId('abc'), null);
});

test('barcode keeps digits only', () => {
  assert.equal(cleanBarcode('3017 6240 10701'), '3017624010701');
  assert.equal(cleanBarcode('12'), '');
  assert.equal(cleanBarcode('x'.repeat(50)), '');
});

test('prototype pollution is rejected', () => {
  assert.equal(isPlainObject(JSON.parse('{"__proto__":{"polluted":true}}')), false);
  assert.equal(isPlainObject({ ok: true }), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject(null), false);
});

test('cleanFood requires a name and energy', () => {
  const food = cleanFood({ name: 'Oats', per100g: { kcal: 380, protein: 13 } });
  assert.ok(food);
  assert.equal(food.name, 'Oats');
  assert.equal(food.per100g.kcal, 380);
  assert.equal(food.source, 'custom');

  assert.equal(cleanFood({ name: '', per100g: { kcal: 380 } }), null);
  assert.equal(cleanFood({ name: 'Bad', per100g: { kcal: 5000 } }), null);
  assert.equal(cleanFood({ name: 'Bad', per100g: {} }), null);
  assert.equal(cleanFood({ name: 'Bad', per100g: { kcal: -1 } }), null);
});

test('cleanFood clamps servings', () => {
  const food = cleanFood({
    name: 'Bread',
    per100g: { kcal: 250 },
    servings: [
      { label: 'slice', grams: 30 },
      { label: '', grams: 30 },
      { label: 'bad', grams: 0 },
    ],
  });
  assert.equal(food.servings.length, 1);
  assert.equal(food.servings[0].grams, 30);
});

test('cleanEntry validates date, grams and meal', () => {
  const entry = cleanEntry({
    date: '2026-12-09',
    meal: 'lunch',
    name: 'Rice',
    grams: 150,
    per100g: { kcal: 130 },
  });
  assert.ok(entry);
  assert.equal(entry.meal, 'lunch');
  assert.equal(entry.grams, 150);

  assert.equal(cleanEntry({ date: '2026-12-09', meal: 'lunch', name: 'Rice', grams: 0, per100g: { kcal: 130 } }), null);
  assert.equal(cleanEntry({ date: 'bad', meal: 'lunch', name: 'Rice', grams: 10, per100g: { kcal: 130 } }), null);
});

test('cleanEntry falls back to snacks for an unknown meal', () => {
  const entry = cleanEntry({ date: '2026-12-09', meal: '<script>', name: 'Rice', grams: 10, per100g: { kcal: 130 } });
  assert.equal(entry.meal, 'snacks');
  assert.equal(entry.name, 'Rice');
});

test('cleanWater validates the amount', () => {
  assert.ok(cleanWater({ date: '2026-12-09', ml: 250 }));
  assert.equal(cleanWater({ date: '2026-12-09', ml: 0 }), null);
  assert.equal(cleanWater({ date: '2026-12-09', ml: 99999 }), null);
});

test('cleanProfile enforces ranges and normalises the split', () => {
  const profile = cleanProfile({
    sex: 'male',
    birthYear: 1990,
    heightCm: 180,
    weightKg: 80,
    activity: 'moderate',
    goal: 'lose',
    split: { protein: 30, carb: 40, fat: 30 },
  });
  assert.ok(profile);
  assert.equal(profile.activity, 'moderate');
  assert.equal(profile.split.protein, 0.3);

  assert.equal(cleanProfile({ sex: 'x', birthYear: 1990, heightCm: 180, weightKg: 80 }), null);
  assert.equal(cleanProfile({ sex: 'male', birthYear: 1800, heightCm: 180, weightKg: 80 }), null);
  assert.equal(cleanProfile({ sex: 'male', birthYear: 1990, heightCm: 10, weightKg: 80 }), null);
  assert.equal(cleanProfile({ sex: 'male', birthYear: 1990, heightCm: 180, weightKg: 800 }), null);
});

test('parseBackup rejects bad files without throwing', () => {
  assert.equal(parseBackup('').ok, false);
  assert.equal(parseBackup('not json').ok, false);
  assert.equal(parseBackup('[]').ok, false);
  assert.equal(parseBackup('{"app":"other"}').ok, false);
  assert.equal(parseBackup('{"app":"checker","schema":99}').ok, false);
  assert.equal(parseBackup('{"app":"checker","schema":1}').ok, false);
});

test('parseBackup keeps good records and drops bad ones', () => {
  const payload = {
    app: 'checker',
    schema: 1,
    foods: [{ name: 'Oats', per100g: { kcal: 380 } }, { name: '', per100g: { kcal: 380 } }],
    entries: [
      { date: '2026-12-09', meal: 'breakfast', name: 'Oats', grams: 80, per100g: { kcal: 380 } },
      { date: 'nope', meal: 'breakfast', name: 'Bad', grams: 10, per100g: { kcal: 380 } },
    ],
    water: [{ date: '2026-12-09', ml: 500 }],
    profile: { sex: 'male', birthYear: 1990, heightCm: 180, weightKg: 80 },
  };
  const result = parseBackup(JSON.stringify(payload));
  assert.equal(result.ok, true);
  assert.equal(result.data.foods.length, 1);
  assert.equal(result.data.entries.length, 1);
  assert.equal(result.data.water.length, 1);
  assert.ok(result.data.profile);
  assert.ok(result.problems.some((text) => text.includes('2 records')));
});

test('parseBackup ignores extra fields', () => {
  const payload = {
    app: 'checker',
    schema: 1,
    foods: [{ name: 'Oats', per100g: { kcal: 380 }, evil: '<img src=x onerror=alert(1)>' }],
  };
  const result = parseBackup(JSON.stringify(payload));
  assert.equal(result.ok, true);
  assert.equal(result.data.foods[0].evil, undefined);
  assert.equal('evil' in result.data.foods[0], false);
});

test('parseBackup refuses a prototype pollution attempt', () => {
  const text = '{"app":"checker","schema":1,"foods":[{"__proto__":{"x":1},"name":"A","per100g":{"kcal":1}}]}';
  const result = parseBackup(text);
  assert.equal(result.ok, false);
  assert.equal({}.x, undefined);
});
