import test from 'node:test';
import assert from 'node:assert/strict';

import {
  candidateCodes,
  dedupeFoods,
  foodFromHit,
  foodFromProduct,
  foodsFromSearch,
  kcalFromNutriments,
  mapNutriments,
  normaliseName,
  productFromPayload,
  scoreFood,
} from '../js/off.js';
import { isValidKey, mapUsdaFood } from '../js/usda.js';
import { cleanEntry, cleanFood, cleanPer100g } from '../js/validate.js';

const product = {
  code: '3017624010701',
  product_name: 'Nutella',
  brands: 'Ferrero, Nutella',
  serving_size: '15 g',
  serving_quantity: 15,
  nutriments: {
    'energy-kcal_100g': 539,
    energy_100g: 2228,
    proteins_100g: 6.3,
    carbohydrates_100g: 57.5,
    fat_100g: 30.9,
    fiber_100g: null,
    sugars_100g: 56.3,
    salt_100g: 0.107,
  },
};

test('energy comes from kcal, or from kJ', () => {
  assert.equal(kcalFromNutriments({ 'energy-kcal_100g': 539 }), 539);
  assert.equal(kcalFromNutriments({ energy_100g: 418.4 }), 100);
  assert.equal(kcalFromNutriments({}), null);
  assert.equal(kcalFromNutriments({ 'energy-kcal_100g': 'abc' }), null);
  assert.equal(kcalFromNutriments({ 'energy-kcal_100g': -5 }), null);
});

test('missing nutrients stay null', () => {
  const nutrients = mapNutriments(product.nutriments);
  assert.equal(nutrients.kcal, 539);
  assert.equal(nutrients.protein, 6.3);
  assert.equal(nutrients.fibre, null);
  assert.equal(nutrients.salt, 0.107);
});

test('an Open Food Facts product becomes a food', () => {
  const food = foodFromProduct(product);
  assert.equal(food.id, 'off-3017624010701');
  assert.equal(food.name, 'Nutella');
  assert.equal(food.brand, 'Ferrero');
  assert.equal(food.barcode, '3017624010701');
  assert.equal(food.source, 'openfoodfacts');
  assert.equal(food.quality, 'crowd');
  assert.equal(food.per100g.kcal, 539);
  assert.deepEqual(food.servings, [{ label: '15 g', grams: 15 }]);
});

test('a product without a name or energy is refused', () => {
  assert.equal(foodFromProduct({ ...product, product_name: '' }), null);
  assert.equal(foodFromProduct({ ...product, nutriments: {} }), null);
  assert.equal(foodFromProduct({ ...product, code: 'abc' }), null);
  assert.equal(foodFromProduct(null), null);
});

test('a product name is found in another field when the first is empty', () => {
  assert.equal(foodFromProduct({ ...product, product_name: '', product_name_en: 'Hazelnut spread' }).name, 'Hazelnut spread');
  assert.equal(foodFromProduct({ ...product, product_name: '', product_name_en: '', generic_name: 'Spread' }).name, 'Spread');
});

test('salt comes from sodium when the label gives no salt', () => {
  assert.equal(mapNutriments({ sodium_100g: 1.2 }).salt, 3);
  assert.equal(mapNutriments({ sodium_100g: 0.3 }).salt, 0.75);
  assert.equal(mapNutriments({ salt_100g: 0.5, sodium_100g: 1.2 }).salt, 0.5);
  assert.equal(mapNutriments({}).salt, null);
});

test('serving grams come from the label text when the number is missing', () => {
  const cup = foodFromProduct({ ...product, serving_quantity: undefined, serving_size: '1 cup (30 g)' });
  assert.deepEqual(cup.servings, [{ label: '1 cup (30 g)', grams: 30 }]);
  const drink = foodFromProduct({ ...product, serving_size: '', serving_quantity: 250, serving_quantity_unit: 'ml' });
  assert.deepEqual(drink.servings, [{ label: '250 ml', grams: 250 }]);
});

test('a 12 digit UPC also tries its 13 digit form', () => {
  assert.deepEqual(candidateCodes('301762042200'), ['301762042200', '0301762042200']);
  assert.deepEqual(candidateCodes('0301762042200'), ['0301762042200', '301762042200']);
  assert.deepEqual(candidateCodes('3017620422003'), ['3017620422003']);
  assert.deepEqual(candidateCodes('12'), []);
  assert.deepEqual(candidateCodes(null), []);
});

test('brands as a list use the first name without the language tag', () => {
  const food = foodFromHit({ ...product, brands: ['xx:H. & J. Brüggen KG', 'Other'] });
  assert.equal(food.brand, 'H. & J. Brüggen KG');
});

test('search results are cleaned, capped and unique', () => {
  const hits = Array.from({ length: 20 }, (_, i) => ({ ...product, code: `30176240107${String(i).padStart(2, '0')}`, product_name: `Food ${i}` }));
  hits.push({ ...product, code: '3017624010700', product_name: 'Food 0' });
  const foods = foodsFromSearch({ hits });
  assert.equal(foods.length, 12);
  assert.equal(new Set(foods.map((food) => food.id)).size, 12);
  assert.deepEqual(foodsFromSearch({}), []);
  assert.deepEqual(foodsFromSearch(null), []);
});

test('a short search answer is not a product', () => {
  assert.equal(productFromPayload({ count: 0 }), null);
  assert.deepEqual(productFromPayload({ product }), foodFromProduct(product));
  assert.equal(productFromPayload({ product: { ...product, product_name: '' } }), null);
});

test('USDA nutrients are read by number', () => {
  const food = mapUsdaFood({
    fdcId: 2020713,
    description: 'OATS',
    dataType: 'Branded',
    brandName: 'Example',
    gtinUpc: '051933144408',
    foodNutrients: [
      { nutrientNumber: '208', value: 375 },
      { nutrientNumber: '203', value: 12.5 },
      { nutrientNumber: '205', value: 67.5 },
      { nutrientNumber: '204', value: 6.25 },
      { nutrientNumber: '291', value: 10 },
      { nutrientNumber: '1093', value: 5 },
    ],
  });
  assert.equal(food.source, 'usda');
  assert.equal(food.quality, 'label');
  assert.equal(food.barcode, '051933144408');
  assert.equal(food.per100g.kcal, 375);
  assert.equal(food.per100g.fibre, 10);
  assert.equal(food.per100g.salt, null);
});

test('USDA refuses a food without energy', () => {
  assert.equal(mapUsdaFood({ description: 'Water', foodNutrients: [] }), null);
  assert.equal(mapUsdaFood(null), null);
});

test('USDA keys are checked before use', () => {
  assert.equal(isValidKey('abcdefgh12345'), true);
  assert.equal(isValidKey('short'), false);
  assert.equal(isValidKey('bad key with spaces'), false);
  assert.equal(isValidKey('<script>'), false);
});

test('cleanFood keeps a known source and drops an unknown one', () => {
  const base = { name: 'Oats', per100g: { kcal: 380 }, source: 'usda', quality: 'curated' };
  assert.equal(cleanFood(base).source, 'usda');
  assert.equal(cleanFood(base).quality, 'curated');
  const bad = cleanFood({ ...base, source: 'evil', quality: '__proto__' });
  assert.equal(bad.source, 'custom');
  assert.equal(bad.quality, 'label');
});

test('cleanPer100g keeps unknowns as null and still needs energy', () => {
  const per100 = cleanPer100g({ kcal: 380, protein: '' });
  assert.equal(per100.kcal, 380);
  assert.equal(per100.protein, null);
  assert.equal(per100.fat, null);
  assert.equal(cleanPer100g({ protein: 10 }), null);
});

test('an entry copies the unknown nutrients of its food', () => {
  const entry = cleanEntry({
    date: '2026-12-09',
    meal: 'lunch',
    name: 'Oats',
    grams: 50,
    per100g: { kcal: 380, protein: null, fibre: 10 },
    quality: 'crowd',
  });
  assert.equal(entry.per100g.protein, null);
  assert.equal(entry.per100g.fibre, 10);
  assert.equal(entry.quality, 'crowd');
});

test('food names normalise for the one per food filter', () => {
  assert.equal(normaliseName('Crème Brûlée!'), 'creme brulee');
  assert.equal(normaliseName('  Whole   Oats '), 'whole oats');
  assert.equal(normaliseName(null), '');
});

const per = (over = {}) => ({
  kcal: 89,
  protein: 1.1,
  carb: null,
  fat: null,
  fibre: null,
  sugar: null,
  salt: null,
  ...over,
});

test('one per food keeps the entry that has more data', () => {
  const thin = { name: 'Banana', per100g: per(), servings: [], scans: 2 };
  const full = { name: 'banana', per100g: per({ carb: 22.8, fat: 0.3, fibre: 2.6, sugar: 12, salt: 0 }), servings: [], scans: 400 };
  assert.ok(scoreFood(full) > scoreFood(thin));
  const out = dedupeFoods([thin, full]);
  assert.equal(out.length, 1);
  assert.equal(out[0], full);
});

test('one per food keeps different foods and sorts the best first', () => {
  const banana = { name: 'Banana', per100g: per({ carb: 22.8, fat: 0.3, fibre: 2.6 }), servings: [], scans: 300 };
  const chips = { name: 'Banana chips', per100g: per({ kcal: 519 }), servings: [], scans: 50 };
  const oat = { name: 'Oats', per100g: per({ kcal: 380 }), servings: [{ label: '1 cup', grams: 40 }], scans: 900 };
  const out = dedupeFoods([chips, banana, oat]);
  assert.equal(out.length, 3);
  assert.equal(out[out.length - 1].name, 'Banana chips');
  for (let i = 1; i < out.length; i += 1) {
    assert.ok(scoreFood(out[i - 1]) >= scoreFood(out[i]));
  }
});

test('one per food copes with an empty list and bad entries', () => {
  assert.deepEqual(dedupeFoods([]), []);
  assert.deepEqual(dedupeFoods(null), []);
  assert.equal(dedupeFoods([null, undefined]).length, 0);
});

test('a search hit carries the scan count for the filter', () => {
  const food = foodFromHit({ ...product, unique_scans_n: 1200, completeness: 0.75 });
  assert.equal(food.scans, 1200);
  assert.equal(food.completeness, 0.75);
});
