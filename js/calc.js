// Pure maths. No DOM, no network, no storage. Every function is unit tested.

export const ACTIVITY = [
  { id: 'sedentary', label: 'Sitting, little exercise', factor: 1.2 },
  { id: 'light', label: 'Light: 1 to 3 days a week', factor: 1.375 },
  { id: 'moderate', label: 'Moderate: 3 to 5 days a week', factor: 1.55 },
  { id: 'hard', label: 'Hard: 6 to 7 days a week', factor: 1.725 },
  { id: 'veryhard', label: 'Very hard: physical job, or two sessions a day', factor: 1.9 },
];

export const GOALS = [
  { id: 'lose', label: 'Lose weight', delta: -500 },
  { id: 'keep', label: 'Keep weight', delta: 0 },
  { id: 'gain', label: 'Gain weight', delta: 300 },
];

export const DEFAULT_SPLIT = { protein: 0.3, carb: 0.4, fat: 0.3 };

function positive(name, value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number.`);
  }
  return value;
}

export function activityFactor(id) {
  const found = ACTIVITY.find((item) => item.id === id);
  return found ? found.factor : ACTIVITY[0].factor;
}

export function goalDelta(id) {
  const found = GOALS.find((item) => item.id === id);
  return found ? found.delta : 0;
}

// Mifflin-St Jeor. The most used formula for resting energy.
export function bmrMifflin({ sex, kg, cm, age }) {
  positive('weight', kg);
  positive('height', cm);
  positive('age', age);
  if (sex !== 'female' && sex !== 'male') {
    throw new RangeError('sex must be female or male.');
  }
  const base = 10 * kg + 6.25 * cm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

export function tdee(bmr, factor) {
  positive('bmr', bmr);
  positive('activity factor', factor);
  return bmr * factor;
}

export function targetKcal(total, delta) {
  positive('total energy', total);
  if (!Number.isFinite(delta)) throw new RangeError('goal must be a number.');
  // Never suggest a target below a safe floor.
  return Math.max(1200, Math.round(total + delta));
}

export function macroGrams(kcal, split = DEFAULT_SPLIT) {
  positive('calories', kcal);
  const protein = Number(split && split.protein);
  const carb = Number(split && split.carb);
  const fat = Number(split && split.fat);
  const sum = protein + carb + fat;
  if (!Number.isFinite(sum) || sum <= 0) throw new RangeError('Macro split is not valid.');
  const p = protein / sum;
  const c = carb / sum;
  const f = fat / sum;
  return {
    proteinG: (kcal * p) / 4,
    carbG: (kcal * c) / 4,
    fatG: (kcal * f) / 9,
  };
}

// MET formula from the Compendium of Physical Activities.
export function metKcal(met, kg, minutes) {
  positive('MET', met);
  positive('weight', kg);
  if (!Number.isFinite(minutes) || minutes <= 0) throw new RangeError('minutes must be positive.');
  return (met * 3.5 * kg) / 200 * minutes;
}

export function scalePer100g(per100g, grams) {
  positive('grams', grams);
  const out = { grams };
  const keys = ['kcal', 'protein', 'carb', 'fat', 'fibre', 'sugar', 'salt'];
  for (const key of keys) {
    const raw = per100g ? per100g[key] : null;
    if (raw === null || raw === undefined || raw === '') {
      out[key] = null; // unknown, not zero
      continue;
    }
    const value = Number(raw);
    out[key] = Number.isFinite(value) ? (value * grams) / 100 : null;
  }
  return out;
}

export function sumEntries(entries) {
  const total = { grams: 0, kcal: 0, protein: 0, carb: 0, fat: 0, fibre: 0, sugar: 0, salt: 0 };
  const unknown = { kcal: 0, protein: 0, carb: 0, fat: 0, fibre: 0, sugar: 0, salt: 0 };
  for (const entry of entries || []) {
    const scaled = scalePer100g(entry.per100g || {}, Number(entry.grams) || 0.1);
    total.grams += scaled.grams;
    for (const key of ['kcal', 'protein', 'carb', 'fat', 'fibre', 'sugar', 'salt']) {
      if (scaled[key] === null) unknown[key] += 1;
      else total[key] += scaled[key];
    }
  }
  total.unknown = unknown;
  return total;
}

export function bmi(kg, cm) {
  positive('weight', kg);
  positive('height', cm);
  const m = cm / 100;
  return kg / (m * m);
}

export function ageFromYear(birthYear, now = new Date()) {
  const year = Number(birthYear);
  const current = now.getFullYear();
  if (!Number.isInteger(year) || year < 1900 || year > current) {
    throw new RangeError('birth year is not valid.');
  }
  return Math.max(1, current - year);
}

export function waterGoalMl(kg) {
  return Math.round(positive('weight', kg) * 35);
}

// Epley formula. Used by the workout log in a later phase.
export function oneRepMax(weight, reps) {
  positive('weight', weight);
  if (!Number.isFinite(reps) || reps < 1) throw new RangeError('reps must be 1 or more.');
  return weight * (1 + reps / 30);
}
