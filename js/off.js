// Open Food Facts client.
//
// Facts learned on 9 December 2026:
//  - Product by barcode still works, needs no key, and allows browser calls.
//  - The text search endpoints (/api/v3/search, /api/v2/search, cgi/search.pl)
//    now answer 503 for callers without an Open Food Facts account.
//  - Their separate search service, search.openfoodfacts.org, is open and
//    allows browser calls. Checker uses it for text search.
//
// Every mapper here is pure, so the tests can run without a network.

const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v3/product';
const SEARCH_URL = 'https://search.openfoodfacts.org/search';
const PRODUCT_FIELDS = [
  'code',
  'product_name',
  'brands',
  'quantity',
  'serving_size',
  'serving_quantity',
  'nutriments',
].join(',');
const TIMEOUT_MS = 12000;

export const OFF_SOURCE = 'openfoodfacts';

export function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function kcalFromNutriments(nutriments) {
  const n = nutriments || {};
  const kcal = num(n['energy-kcal_100g']);
  if (kcal !== null && kcal >= 0) return kcal;
  const kj = num(n.energy_100g) !== null ? num(n.energy_100g) : num(n['energy-kj_100g']);
  if (kj !== null && kj >= 0) return Math.round((kj / 4.184) * 10) / 10;
  return null;
}

export function mapNutriments(nutriments) {
  const n = nutriments || {};
  return {
    kcal: kcalFromNutriments(n),
    protein: num(n.proteins_100g),
    carb: num(n.carbohydrates_100g),
    fat: num(n.fat_100g),
    fibre: num(n.fiber_100g),
    sugar: num(n.sugars_100g),
    salt: num(n.salt_100g),
  };
}

function firstBrand(value) {
  if (Array.isArray(value)) {
    const clean = value.map((item) => String(item || '').replace(/^\w{2}:/, '').trim()).filter(Boolean);
    return clean[0] || '';
  }
  return String(value || '').split(',')[0].trim();
}

function normalizeCode(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 14 ? digits : '';
}

function servingsFrom(servingSize, servingQuantity) {
  const grams = num(servingQuantity);
  if (grams === null || grams <= 0) return [];
  const label = String(servingSize || '').trim().slice(0, 40) || 'serving';
  return [{ label, grams }];
}

export function foodFromProduct(product) {
  if (!product || typeof product !== 'object') return null;
  const code = normalizeCode(product.code);
  const name = String(product.product_name || '').trim();
  const per100g = mapNutriments(product.nutriments);
  if (!code || !name || per100g.kcal === null) return null;
  return {
    id: `off-${code}`,
    name: name.slice(0, 120),
    brand: firstBrand(product.brands).slice(0, 60),
    barcode: code,
    per100g,
    servings: servingsFrom(product.serving_size, product.serving_quantity),
    source: OFF_SOURCE,
    quality: 'crowd',
  };
}

export function foodFromHit(hit) {
  if (!hit || typeof hit !== 'object') return null;
  const code = normalizeCode(hit.code);
  const name = String(hit.product_name || hit.generic_name || '').trim();
  const per100g = mapNutriments(hit.nutriments);
  if (!code || !name || per100g.kcal === null) return null;
  return {
    id: `off-${code}`,
    name: name.slice(0, 120),
    brand: firstBrand(hit.brands).slice(0, 60),
    barcode: code,
    per100g,
    servings: servingsFrom(hit.serving_size, hit.serving_quantity),
    source: OFF_SOURCE,
    quality: 'crowd',
    // Signals for the "one per food" filter. Not stored with the food.
    scans: num(hit.unique_scans_n) || 0,
    completeness: num(hit.completeness) || 0,
  };
}

// Lower-case, no accents, no punctuation. "Banana" and "banana!" match.
export function normaliseName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// A higher score means a more useful entry: more nutrients filled in, more
// people scanned it, and a more complete record on Open Food Facts.
export function scoreFood(food) {
  if (!food || !food.per100g) return -1;
  const keys = ['protein', 'carb', 'fat', 'fibre', 'sugar', 'salt'];
  const filled = keys.filter((key) => food.per100g[key] !== null && food.per100g[key] !== undefined).length;
  let score = filled * 6;
  const scans = Number(food.scans);
  if (Number.isFinite(scans) && scans > 0) score += Math.min(24, Math.log10(scans + 1) * 10);
  const completeness = Number(food.completeness);
  if (Number.isFinite(completeness)) score += Math.min(20, completeness * 20);
  if (Array.isArray(food.servings) && food.servings.length) score += 2;
  return score;
}

// Keeps one entry for each food name: the best score wins, and the list comes
// back best first. This stops ten copies of the same food with different
// numbers from filling the screen.
export function dedupeFoods(foods) {
  const best = new Map();
  for (const food of foods || []) {
    if (!food) continue;
    const key = normaliseName(food.name);
    if (!key) continue;
    const current = best.get(key);
    if (!current || scoreFood(food) > scoreFood(current)) best.set(key, food);
  }
  return [...best.values()].sort((a, b) => scoreFood(b) - scoreFood(a));
}

export function foodsFromSearch(payload) {
  const hits = payload && Array.isArray(payload.hits) ? payload.hits : [];
  const out = [];
  const seen = new Set();
  for (const hit of hits) {
    const food = foodFromHit(hit);
    if (!food || seen.has(food.id)) continue;
    seen.add(food.id);
    out.push(food);
    if (out.length >= 12) break;
  }
  return out;
}

export function productFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (!payload.product) return null;
  return foodFromProduct(payload.product);
}

async function getJson(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (response.status === 404) return { notFound: true };
    if (!response.ok) {
      const error = new Error(
        response.status === 429
          ? 'Open Food Facts asks to wait a minute. Too many requests.'
          : `Open Food Facts answered ${response.status}. Try again later.`
      );
      error.status = response.status;
      throw error;
    }
    const text = await response.text();
    try {
      return { data: JSON.parse(text) };
    } catch {
      throw new Error('Open Food Facts sent a page, not data. Try again later.');
    }
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function fetchProduct(code, { signal } = {}) {
  const clean = normalizeCode(code);
  if (!clean) throw new Error('That barcode is not a valid number.');
  const url = `${PRODUCT_URL}/${encodeURIComponent(clean)}.json?fields=${PRODUCT_FIELDS}`;
  const result = await getJson(url, signal);
  if (result.notFound) return null;
  return productFromPayload(result.data);
}

export async function searchFoods(query, { signal } = {}) {
  const text = String(query || '').trim().slice(0, 80);
  if (text.length < 2) return [];
  const url = `${SEARCH_URL}?q=${encodeURIComponent(text)}&page_size=12`;
  const result = await getJson(url, signal);
  if (result.notFound) return [];
  return foodsFromSearch(result.data);
}
