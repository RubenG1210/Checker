// Validation and cleaning. Every record that enters the database goes through
// this file, including records from an imported backup.
//
// Rules:
//  - Build new objects field by field. Never copy an object wholesale.
//  - Reject dangerous keys. Block prototype pollution.
//  - Clamp every number to a sane range.
//  - Strip control and direction-override characters from text.

import { ACTIVITY, GOALS, DEFAULT_SPLIT } from './calc.js';
import { bmrMifflin, tdee, macroGrams } from './calc.js';

export const LIMITS = {
  text: 120,
  brand: 60,
  note: 400,
  maxFoods: 5000,
  maxEntries: 100000,
  maxWater: 50000,
  maxServings: 10,
  maxFileBytes: 5 * 1024 * 1024,
  gramsMin: 0.1,
  gramsMax: 5000,
  kcalPer100: 1000,
  macroPer100: 100,
  saltPer100: 100,
  waterMin: 1,
  waterMax: 5000,
  dayWaterMax: 20000,
};

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'];

export const FOOD_SOURCES = ['custom', 'openfoodfacts', 'usda'];
export const FOOD_QUALITIES = ['label', 'curated', 'crowd', 'model'];

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function cleanText(input, max = LIMITS.text) {
  if (input === null || input === undefined) return '';
  let text = String(input).normalize('NFC').replace(CONTROL_CHARS, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > max) text = text.slice(0, max).trim();
  return text;
}

export function cleanMultiline(input, max = LIMITS.note) {
  if (input === null || input === undefined) return '';
  let text = String(input).normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ');
  text = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > max) text = text.slice(0, max).trim();
  return text;
}

// Returns a finite number inside [min, max], or null when the value is unusable.
export function cleanNumber(input, min, max, { required = false, decimals = 2 } = {}) {
  if (input === '' || input === null || input === undefined) {
    return required ? null : 0;
  }
  const raw = typeof input === 'number' ? input : Number(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(raw)) return null;
  if (raw < min || raw > max) return null;
  const factor = 10 ** decimals;
  return Math.round(raw * factor) / factor;
}

export function cleanId(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9-]{8,64}$/.test(text)) return null;
  return text;
}

export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for old browsers. Not a security token, only a local record id.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function validDate(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  if (y < 2000 || y > 2100) return null;
  const date = new Date(y, m - 1, d, 12, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return text;
}

export function cleanBarcode(value) {
  const text = String(value || '').replace(/\D/g, '');
  return text.length >= 6 && text.length <= 32 ? text : '';
}

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  for (const key of Object.keys(value)) {
    if (BAD_KEYS.has(key)) return false;
  }
  return true;
}

export function cleanPer100g(input) {
  if (!isPlainObject(input)) return null;
  const kcal = cleanNumber(input.kcal, 0, LIMITS.kcalPer100, { required: true, decimals: 1 });
  if (kcal === null) return null;
  // A missing nutrient stays null, so a total never shows a false zero.
  const field = (key, max = LIMITS.macroPer100, decimals = 1) => {
    const raw = input[key];
    if (raw === null || raw === undefined || raw === '') return null;
    return cleanNumber(raw, 0, max, { decimals });
  };
  return {
    kcal,
    protein: field('protein'),
    carb: field('carb'),
    fat: field('fat'),
    fibre: field('fibre'),
    sugar: field('sugar'),
    salt: field('salt'),
  };
}

export function cleanServings(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const item of input.slice(0, LIMITS.maxServings)) {
    if (!isPlainObject(item)) continue;
    const label = cleanText(item.label, 40);
    const grams = cleanNumber(item.grams, LIMITS.gramsMin, LIMITS.gramsMax, { decimals: 1 });
    if (!label || grams === null || grams <= 0) continue;
    out.push({ label, grams });
  }
  return out;
}

export function cleanFood(input) {
  if (!isPlainObject(input)) return null;
  const name = cleanText(input.name, LIMITS.text);
  if (!name) return null;
  const per100g = cleanPer100g(input.per100g);
  if (!per100g) return null;
  return {
    id: cleanId(input.id) || newId(),
    name,
    brand: cleanText(input.brand, LIMITS.brand),
    barcode: cleanBarcode(input.barcode),
    servingLabel: cleanText(input.servingLabel, 40),
    per100g,
    servings: cleanServings(input.servings),
    source: FOOD_SOURCES.includes(input.source) ? input.source : 'custom',
    quality: FOOD_QUALITIES.includes(input.quality) ? input.quality : 'label',
    createdAt: cleanText(input.createdAt, 40) || new Date().toISOString(),
  };
}

export function cleanEntry(input) {
  if (!isPlainObject(input)) return null;
  const date = validDate(input.date);
  if (!date) return null;
  const grams = cleanNumber(input.grams, LIMITS.gramsMin, LIMITS.gramsMax, { required: true, decimals: 1 });
  if (grams === null) return null;
  const per100g = cleanPer100g(input.per100g);
  if (!per100g) return null;
  const meal = MEALS.includes(input.meal) ? input.meal : 'snacks';
  const name = cleanText(input.name, LIMITS.text);
  if (!name) return null;
  return {
    id: cleanId(input.id) || newId(),
    date,
    meal,
    name,
    brand: cleanText(input.brand, LIMITS.brand),
    foodId: cleanId(input.foodId) || '',
    grams,
    per100g,
    note: cleanMultiline(input.note, LIMITS.note),
    quality: FOOD_QUALITIES.includes(input.quality) ? input.quality : 'label',
    createdAt: cleanText(input.createdAt, 40) || new Date().toISOString(),
  };
}

export function cleanWater(input) {
  if (!isPlainObject(input)) return null;
  const date = validDate(input.date);
  if (!date) return null;
  const ml = cleanNumber(input.ml, LIMITS.waterMin, LIMITS.waterMax, { required: true, decimals: 0 });
  if (ml === null) return null;
  return {
    id: cleanId(input.id) || newId(),
    date,
    ml,
    createdAt: cleanText(input.createdAt, 40) || new Date().toISOString(),
  };
}

export function cleanSplit(input) {
  const split = isPlainObject(input) ? input : {};
  const protein = cleanNumber(split.protein, 0.05, 0.9, { decimals: 2 }) || DEFAULT_SPLIT.protein;
  const carb = cleanNumber(split.carb, 0.05, 0.9, { decimals: 2 }) || DEFAULT_SPLIT.carb;
  const fat = cleanNumber(split.fat, 0.05, 0.9, { decimals: 2 }) || DEFAULT_SPLIT.fat;
  const sum = protein + carb + fat;
  return {
    protein: Math.round((protein / sum) * 100) / 100,
    carb: Math.round((carb / sum) * 100) / 100,
    fat: Math.round((fat / sum) * 100) / 100,
  };
}

export function cleanProfile(input) {
  if (!isPlainObject(input)) return null;
  const currentYear = new Date().getFullYear();
  const sex = input.sex === 'male' ? 'male' : input.sex === 'female' ? 'female' : null;
  if (!sex) return null;
  const birthYear = cleanNumber(input.birthYear, 1900, currentYear - 10, { required: true, decimals: 0 });
  const heightCm = cleanNumber(input.heightCm, 90, 250, { required: true, decimals: 1 });
  const weightKg = cleanNumber(input.weightKg, 25, 400, { required: true, decimals: 1 });
  if (birthYear === null || heightCm === null || weightKg === null) return null;
  const activity = ACTIVITY.some((item) => item.id === input.activity) ? input.activity : ACTIVITY[0].id;
  const goal = GOALS.some((item) => item.id === input.goal) ? input.goal : 'keep';
  const override = cleanNumber(input.kcalOverride, 1200, 8000, { decimals: 0 });
  return {
    sex,
    birthYear,
    heightCm,
    weightKg,
    activity,
    goal,
    kcalOverride: override && override > 0 ? override : null,
    split: cleanSplit(input.split),
    updatedAt: new Date().toISOString(),
  };
}

// Computes targets from a clean profile. Returns null when the profile is unusable.
export function profileTargets(profile, age) {
  if (!profile) return null;
  try {
    const bmr = bmrMifflin({
      sex: profile.sex,
      kg: profile.weightKg,
      cm: profile.heightCm,
      age,
    });
    const factor = (ACTIVITY.find((item) => item.id === profile.activity) || ACTIVITY[0]).factor;
    const total = tdee(bmr, factor);
    const delta = (GOALS.find((item) => item.id === profile.goal) || GOALS[1]).delta;
    const kcal = profile.kcalOverride || Math.max(1200, Math.round(total + delta));
    const macros = macroGrams(kcal, profile.split);
    return {
      bmr: Math.round(bmr),
      total: Math.round(total),
      suggested: Math.max(1200, Math.round(total + delta)),
      kcal,
      proteinG: Math.round(macros.proteinG),
      carbG: Math.round(macros.carbG),
      fatG: Math.round(macros.fatG),
      waterMl: Math.round(profile.weightKg * 35),
    };
  } catch {
    return null;
  }
}

export function isSafeFileName(name) {
  return /^[A-Za-z0-9._-]{1,64}$/.test(String(name || ''));
}
