import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTIVITY,
  GOALS,
  ageFromYear,
  bmi,
  bmrMifflin,
  macroGrams,
  metKcal,
  oneRepMax,
  scalePer100g,
  sumEntries,
  targetKcal,
  tdee,
  waterGoalMl,
} from '../js/calc.js';

test('bmr for a man', () => {
  assert.equal(bmrMifflin({ sex: 'male', kg: 80, cm: 180, age: 30 }), 1780);
});

test('bmr for a woman', () => {
  assert.equal(bmrMifflin({ sex: 'female', kg: 60, cm: 165, age: 25 }), 1345.25);
});

test('bmr rejects bad input', () => {
  assert.throws(() => bmrMifflin({ sex: 'male', kg: 0, cm: 180, age: 30 }), RangeError);
  assert.throws(() => bmrMifflin({ sex: 'other', kg: 80, cm: 180, age: 30 }), RangeError);
  assert.throws(() => bmrMifflin({ sex: 'male', kg: 80, cm: 180, age: Number.NaN }), RangeError);
});

test('tdee uses the activity factor', () => {
  assert.ok(Math.abs(tdee(1780, 1.55) - 2759) < 0.001);
  assert.equal(ACTIVITY.find((a) => a.id === 'light').factor, 1.375);
  assert.throws(() => tdee(0, 1.2), RangeError);
});

test('target kcal applies the goal and keeps a safe floor', () => {
  assert.equal(targetKcal(2759, -500), 2259);
  assert.equal(GOALS.find((g) => g.id === 'gain').delta, 300);
  assert.equal(targetKcal(1300, -500), 1200);
});

test('macro grams split calories', () => {
  const macros = macroGrams(2000, { protein: 0.3, carb: 0.4, fat: 0.3 });
  assert.equal(Math.round(macros.proteinG), 150);
  assert.equal(Math.round(macros.carbG), 200);
  assert.equal(Math.round(macros.fatG * 100) / 100, 66.67);
});

test('macro grams normalise a split that does not add to 1', () => {
  const a = macroGrams(2000, { protein: 3, carb: 4, fat: 3 });
  const b = macroGrams(2000, { protein: 0.3, carb: 0.4, fat: 0.3 });
  assert.equal(a.proteinG, b.proteinG);
});

test('macro grams rejects an empty split', () => {
  assert.throws(() => macroGrams(2000, { protein: 0, carb: 0, fat: 0 }), RangeError);
});

test('met burn matches the worked example', () => {
  assert.equal(Math.round(metKcal(9.8, 80, 30)), 412);
  assert.throws(() => metKcal(0, 80, 30), RangeError);
  assert.throws(() => metKcal(9.8, 80, -1), RangeError);
});

test('scale per 100 g', () => {
  const scaled = scalePer100g({ kcal: 100, protein: 10, carb: 20, fat: 5 }, 150);
  assert.equal(scaled.kcal, 150);
  assert.equal(scaled.protein, 15);
  assert.equal(scaled.carb, 30);
  assert.equal(scaled.fat, 7.5);
  // A nutrient the food does not list stays unknown, never zero.
  assert.equal(scaled.fibre, null);
});

test('unknown nutrients are counted, not added as zero', () => {
  const total = sumEntries([
    { grams: 100, per100g: { kcal: 100, protein: 10, fibre: 2 } },
    { grams: 100, per100g: { kcal: 100, protein: null, fibre: null } },
  ]);
  assert.equal(total.kcal, 200);
  assert.equal(total.protein, 10);
  assert.equal(total.fibre, 2);
  assert.equal(total.unknown.protein, 1);
  assert.equal(total.unknown.fibre, 1);
  assert.equal(total.unknown.salt, 2);
});

test('sum entries adds days', () => {
  const total = sumEntries([
    { grams: 100, per100g: { kcal: 100, protein: 10 } },
    { grams: 50, per100g: { kcal: 200, protein: 20 } },
  ]);
  assert.equal(total.kcal, 200);
  assert.equal(total.protein, 20);
  assert.equal(total.grams, 150);
});

test('bmi and water goal', () => {
  assert.equal(Math.round(bmi(80, 180) * 10) / 10, 24.7);
  assert.equal(waterGoalMl(80), 2800);
});

test('age from year', () => {
  assert.equal(ageFromYear(1990, new Date(2026, 0, 1)), 36);
  assert.throws(() => ageFromYear(1800), RangeError);
  assert.throws(() => ageFromYear('abc'), RangeError);
});

test('one rep max uses Epley', () => {
  assert.equal(Math.round(oneRepMax(100, 5)), 117);
  assert.throws(() => oneRepMax(100, 0), RangeError);
});
