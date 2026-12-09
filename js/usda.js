// USDA FoodData Central client. Optional: it needs a free key.
// Good for generic foods that have no barcode: meat, rice, fruit.

const BASE = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const TIMEOUT_MS = 15000;

export const USDA_SOURCE = 'usda';

const NUTRIENTS = {
  208: 'kcal',
  203: 'protein',
  205: 'carb',
  204: 'fat',
  291: 'fibre',
  269: 'sugar',
};

export function isValidKey(key) {
  return /^[A-Za-z0-9_-]{8,80}$/.test(String(key || ''));
}

function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

// The search endpoint returns nutrients per 100 g.
export function mapUsdaFood(food) {
  if (!food || typeof food !== 'object') return null;
  const name = String(food.description || '').trim();
  if (!name) return null;
  const per100g = { kcal: null, protein: null, carb: null, fat: null, fibre: null, sugar: null, salt: null };
  for (const item of Array.isArray(food.foodNutrients) ? food.foodNutrients : []) {
    const key = NUTRIENTS[String(item.nutrientNumber || item.nutrientId || '')];
    if (!key) continue;
    const value = num(item.value);
    if (value === null || value < 0) continue;
    per100g[key] = value;
  }
  if (per100g.kcal === null) return null;
  const code = String(food.gtinUpc || '').replace(/\D/g, '');
  const branded = String(food.dataType || '').toLowerCase() === 'branded';
  return {
    id: `usda-${String(food.fdcId || name).replace(/\s+/g, '-').slice(0, 40)}`,
    name: name.slice(0, 120),
    brand: String(food.brandName || food.brandOwner || '').slice(0, 60),
    barcode: code.length >= 6 && code.length <= 14 ? code : '',
    per100g,
    servings: [],
    source: USDA_SOURCE,
    quality: branded ? 'label' : 'curated',
  };
}

export async function searchUsda(query, key, { signal } = {}) {
  const text = String(query || '').trim().slice(0, 80);
  if (text.length < 2) return [];
  if (!isValidKey(key)) throw new Error('The USDA key is not valid.');
  const url = new URL(BASE);
  url.searchParams.set('query', text);
  url.searchParams.set('pageSize', '10');
  url.searchParams.set('api_key', String(key));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (response.status === 403 || response.status === 401) {
      throw new Error('USDA refused the key. Check it in Settings.');
    }
    if (response.status === 429) {
      throw new Error('USDA asks to wait. Too many searches.');
    }
    if (!response.ok) throw new Error(`USDA answered ${response.status}.`);
    const data = await response.json();
    const foods = Array.isArray(data.foods) ? data.foods : [];
    return foods.map(mapUsdaFood).filter(Boolean).slice(0, 10);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
