// Checker phase 2. App shell, router and screens.
// Safety rules in this file:
//  - All user text goes through textContent (see ui.el).
//  - No innerHTML, no eval, no remote code.
//  - Every record is cleaned by validate.js before it is stored.
//  - Network answers are cleaned with the same validators.

import {
  addDays,
  clear,
  el,
  fmt,
  fullDate,
  isoDate,
  longDate,
  pct,
  relativeDay,
  toast,
} from './ui.js';
import * as db from './db.js';
import { ACTIVITY, GOALS, sumEntries } from './calc.js';
import {
  LIMITS,
  MEALS,
  cleanEntry,
  cleanFood,
  cleanProfile,
  cleanWater,
  newId,
  profileTargets,
} from './validate.js';
import { applyBackup, buildBackup, downloadJson, parseBackup } from './backup.js';
import { isValidKey as isValidUsdaKey } from './usda.js';
import { screenAdd, foodForm, stopScan } from './add.js';

const ROUTES = ['today', 'add', 'foods', 'settings'];

export const state = {
  date: isoDate(),
  profile: null,
  foods: [],
  entries: [],
  water: [],
  route: 'today',
  add: {
    query: '',
    meal: 'breakfast',
    food: null,
    editing: null,
    mode: 'mine',
    results: [],
    status: '',
    busy: false,
    remote: false,
  },
  scan: { active: false, stream: null, timer: 0, message: '', busy: false },
  usdaKey: '',
  usdaSaved: false,
  usdaNote: '',
  lastSearchAt: 0,
  installPrompt: null,
  armed: '',
  dbError: '',
};

export const mealTitles = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };
export const sourceNames = { custom: 'My food', openfoodfacts: 'Open Food Facts', usda: 'USDA' };

// ---------------------------------------------------------------- utilities

function byName(a, b) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

function totalWater() {
  return state.water.reduce((sum, item) => sum + (Number(item.ml) || 0), 0);
}

function entryKcal(entry) {
  const per100 = entry.per100g || {};
  const kcal = Number(per100.kcal);
  if (!Number.isFinite(kcal)) return 0;
  return (kcal * (Number(entry.grams) || 0)) / 100;
}

function dayTotals() {
  return sumEntries(state.entries);
}

// A null nutrient means "no data", never zero.
export function fmtMaybe(value, unknown = 0) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0 && unknown > 0) return '—';
  return unknown > 0 ? `${fmt.g(value)}+` : fmt.g(value);
}

function targets() {
  if (!state.profile) return null;
  const age = Math.max(1, new Date().getFullYear() - state.profile.birthYear);
  return profileTargets(state.profile, age);
}

export function askConfirm(message) {
  return window.confirm(message);
}

export function shortSource(food) {
  const name = sourceNames[food.source] || sourceNames.custom;
  return food.brand ? `${name} · ${food.brand}` : name;
}

// ---------------------------------------------------------------- data load

async function loadProfile() {
  const stored = await db.get('profile', 'me');
  state.profile = stored ? cleanProfile(stored) : null;
  if (stored && !state.profile) {
    toast('The saved profile was not valid and was ignored.');
  }
}

export async function loadFoods() {
  const stored = await db.all('foods');
  state.foods = (stored || []).map(cleanFood).filter(Boolean).sort(byName);
}

export async function loadDay(date) {
  const [entries, water] = await Promise.all([
    db.byDate('entries', date),
    db.byDate('water', date),
  ]);
  state.entries = (entries || [])
    .map(cleanEntry)
    .filter(Boolean)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  state.water = (water || []).map(cleanWater).filter(Boolean);
}

async function loadUsdaKey() {
  const stored = await db.get('meta', 'usdaKey');
  const key = stored && typeof stored.key === 'string' ? stored.key : '';
  state.usdaKey = isValidUsdaKey(key) ? key : '';
  state.usdaSaved = Boolean(state.usdaKey);
}

async function refresh() {
  await Promise.all([loadProfile(), loadFoods(), loadDay(state.date), loadUsdaKey()]);
}

// ---------------------------------------------------------------- shell

function glyph(name) {
  const map = { today: '◍', foods: '▤', settings: '⚙' };
  return map[name] || '•';
}

function renderTopbar() {
  const bar = document.getElementById('topbar');
  clear(bar);
  const title = el('div', { class: 'grow' });
  title.append(
    el('h1', { text: 'Checker' }),
    el('div', { class: 'sub', text: state.route === 'today' ? fullDate(state.date) : 'Food and fitness diary' })
  );
  bar.append(title);
  if (state.route === 'today') {
    bar.append(
      el('button', {
        class: 'btn small',
        type: 'button',
        text: 'Today',
        'aria-label': 'Go to today',
        onclick: () => goToday(),
      })
    );
  }
}

function renderNav() {
  const nav = document.getElementById('nav');
  clear(nav);
  for (const route of ['today', 'foods', 'settings']) {
    const link = el('a', {
      href: `#/${route}`,
      'aria-current': state.route === route || (route === 'today' && state.route === 'add') ? 'page' : null,
    });
    link.append(
      el('span', { class: 'glyph', 'aria-hidden': 'true', text: glyph(route) }),
      el('span', { text: route === 'today' ? 'Today' : route === 'foods' ? 'Foods' : 'Settings' })
    );
    nav.append(link);
  }
}

export function render() {
  renderTopbar();
  renderNav();
  const main = document.getElementById('main');
  clear(main);
  if (state.dbError) {
    main.append(
      el(
        'div',
        { class: 'card' },
        el('h2', { text: 'The local database is not available' }),
        el('p', { text: state.dbError }),
        el('p', { class: 'muted', text: 'Checker stores the diary on this device only. Private browsing mode can block storage.' })
      )
    );
    return;
  }
  const screen = {
    today: screenToday,
    add: screenAdd,
    foods: screenFoods,
    settings: screenSettings,
  }[state.route];
  main.append((screen || screenToday)());
  main.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- today

function screenToday() {
  const wrap = el('div');
  const t = targets();

  wrap.append(dateBar());
  wrap.append(calorieCard(t));
  if (t) wrap.append(macroCard(t));
  else wrap.append(setupCard());

  wrap.append(waterCard(t));
  for (const meal of MEALS) wrap.append(mealCard(meal));
  wrap.append(el('p', { class: 'muted', text: 'Tap a meal to add food. Everything is saved on this phone.' }));
  return wrap;
}

function dateBar() {
  const isToday = state.date === isoDate();
  return el(
    'div',
    { class: 'card' },
    el(
      'div',
      { class: 'row' },
      el('button', {
        class: 'btn icon',
        type: 'button',
        text: '‹',
        'aria-label': 'Previous day',
        onclick: () => changeDate(-1),
      }),
      el('div', { class: 'grow' }, el('div', { class: 'spread' },
        el('strong', { text: relativeDay(state.date) }),
        el('span', { class: 'muted', text: longDate(state.date) })
      )),
      el('button', {
        class: 'btn icon',
        type: 'button',
        text: '›',
        'aria-label': 'Next day',
        disabled: isToday,
        onclick: () => changeDate(1),
      })
    ),
    isToday ? null : el('button', { class: 'btn small ghost', type: 'button', text: 'Back to today', onclick: goToday })
  );
}

async function changeDate(delta) {
  const next = addDays(state.date, delta);
  if (next > isoDate()) return;
  state.date = next;
  await loadDay(next);
  render();
}

async function goToday() {
  state.date = isoDate();
  await loadDay(state.date);
  render();
}

function calorieCard(t) {
  const totals = dayTotals();
  const target = t ? t.kcal : 0;
  const left = target - totals.kcal;
  const card = el('div', { class: 'card' });
  card.append(
    el(
      'div',
      { class: 'spread' },
      el('h2', { text: 'Calories' }),
      el('span', { class: 'muted', text: t ? `Target ${fmt.kcal(target)} kcal` : 'No target yet' })
    )
  );
  card.append(
    el(
      'div',
      { class: 'row' },
      el(
        'div',
        { class: 'grow' },
        el('div', { class: 'big mono', text: fmt.kcal(t ? Math.max(0, left) : totals.kcal) }),
        el('div', { class: 'unit', text: t ? (left >= 0 ? 'calories left' : 'calories over target') : 'calories eaten' })
      ),
      el(
        'div',
        { class: 'mono' },
        el('div', { text: `${fmt.kcal(totals.kcal)} eaten` }),
        el('div', { class: 'muted', text: t ? `of ${fmt.kcal(target)} kcal` : 'no target set' })
      )
    )
  );
  const bar = el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const fill = el('span');
  fill.style.width = `${t ? pct(totals.kcal, target) : 0}%`;
  bar.append(fill);
  card.append(el('div', { class: 'sep' }), bar);
  return card;
}

function macroCard(t) {
  const totals = dayTotals();
  const unknown = totals.unknown || {};
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: 'Macros' }));
  const rows = [
    { key: 'protein', label: 'Protein', target: t.proteinG, color: 'protein' },
    { key: 'carb', label: 'Carbs', target: t.carbG, color: 'carb' },
    { key: 'fat', label: 'Fat', target: t.fatG, color: 'fat' },
  ];
  for (const row of rows) {
    const value = totals[row.key] || 0;
    const line = el('div', { class: 'stack' });
    line.append(
      el(
        'div',
        { class: 'spread' },
        el('span', { text: row.label }),
        el('span', { class: 'muted mono', text: `${fmtMaybe(value, unknown[row.key] || 0)} / ${fmt.g(row.target)} g` })
      )
    );
    const bar = el('div', { class: `bar ${row.color}`, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' });
    const fill = el('span');
    fill.style.width = `${pct(value, row.target)}%`;
    bar.append(fill);
    line.append(bar);
    card.append(line);
  }
  if (totals.kcal > 0) {
    const extra = (label, key, unit) => {
      const text = fmtMaybe(totals[key] || 0, unknown[key] || 0);
      return text === '—' ? `${label} —` : `${label} ${text} ${unit}`;
    };
    card.append(
      el('p', {
        class: 'muted',
        text: `${extra('Fibre', 'fibre', 'g')} · ${extra('Sugar', 'sugar', 'g')} · ${extra('Salt', 'salt', 'g')}`,
      })
    );
    if ((unknown.fibre || 0) + (unknown.sugar || 0) + (unknown.salt || 0) > 0) {
      card.append(el('p', { class: 'muted', text: 'A plus sign means some foods do not list that nutrient. A dash means no food lists it.' }));
    }
  }
  return card;
}

function setupCard() {
  return el(
    'div',
    { class: 'card' },
    el('h2', { text: 'Set your targets' }),
    el('p', { class: 'muted', text: 'Add your age, height, weight and activity. Checker works out your energy target with the Mifflin-St Jeor formula.' }),
    el('a', { class: 'btn primary block', href: '#/settings', text: 'Open settings' })
  );
}

function waterCard(t) {
  const total = totalWater();
  const goal = t ? t.waterMl : 2000;
  const card = el('div', { class: 'card' });
  card.append(
    el('div', { class: 'spread' },
      el('h2', { text: 'Water' }),
      el('span', { class: 'muted mono', text: `${fmt.ml(total)} / ${fmt.ml(goal)} ml` })
    )
  );
  const bar = el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const fill = el('span');
  fill.style.width = `${pct(total, goal)}%`;
  bar.append(fill);
  card.append(bar);
  const chips = el('div', { class: 'chips' });
  for (const ml of [250, 500, 750]) {
    chips.append(
      el('button', {
        class: 'chip',
        type: 'button',
        text: `+${ml} ml`,
        onclick: () => addWater(ml),
      })
    );
  }
  chips.append(
    el('button', {
      class: 'chip',
      type: 'button',
      text: 'Undo',
      disabled: state.water.length === 0,
      onclick: () => undoWater(),
    })
  );
  card.append(el('div', { class: 'sep' }), chips);
  return card;
}

async function addWater(ml) {
  const total = totalWater();
  if (total + ml > LIMITS.dayWaterMax) {
    toast('That is more water than a day needs. Not added.');
    return;
  }
  const record = cleanWater({ id: newId(), date: state.date, ml, createdAt: new Date().toISOString() });
  if (!record) {
    toast('Water amount is not valid.');
    return;
  }
  await db.put('water', record);
  await loadDay(state.date);
  render();
  toast(`${ml} ml added`);
}

async function undoWater() {
  const last = [...state.water].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if (!last) return;
  await db.remove('water', last.id);
  await loadDay(state.date);
  render();
  toast('Last water removed');
}

function mealCard(meal) {
  const entries = state.entries.filter((entry) => entry.meal === meal);
  const total = entries.reduce((sum, entry) => sum + entryKcal(entry), 0);
  const card = el('div', { class: 'card flush' });
  card.append(
    el(
      'div',
      { class: 'meal-head' },
      el('div', null,
        el('h3', { text: mealTitles[meal] }),
        el('div', { class: 'meal-total', text: `${fmt.kcal(total)} kcal` })
      ),
      el('button', {
        class: 'btn small',
        type: 'button',
        text: '+ Add',
        'aria-label': `Add food to ${mealTitles[meal]}`,
        onclick: () => openAdd(meal),
      })
    )
  );
  if (entries.length === 0) {
    card.append(el('p', { class: 'muted', text: 'Nothing yet.' }));
    const pad = card.lastChild;
    pad.style.padding = '0 14px 14px';
    pad.style.margin = '0';
  } else {
    const list = el('ul', { class: 'list' });
    for (const entry of entries) {
      const button = el('button', {
        class: 'item',
        type: 'button',
        'aria-label': `Remove ${entry.name}, ${fmt.g(entry.grams)} grams`,
        onclick: () => removeEntry(entry),
      });
      const left = el('span', { class: 'grow' });
      left.append(
        el('div', { text: entry.name }),
        el('div', { class: 'meta', text: `${fmt.g(entry.grams)} g${entry.brand ? ` · ${entry.brand}` : ''}` })
      );
      button.append(left, el('span', { class: 'mono', text: `${fmt.kcal(entryKcal(entry))} kcal` }), el('span', { 'aria-hidden': 'true', text: '✕' }));
      list.append(el('li', null, button));
    }
    card.append(list);
  }
  return card;
}

async function removeEntry(entry) {
  if (!askConfirm(`Remove ${entry.name} from this day?`)) return;
  await db.remove('entries', entry.id);
  await loadDay(state.date);
  render();
  toast('Entry removed');
}

function openAdd(meal) {
  state.add.meal = MEALS.includes(meal) ? meal : 'breakfast';
  state.add.food = null;
  state.add.editing = null;
  state.add.query = '';
  state.add.results = [];
  state.add.status = '';
  state.add.mode = 'mine';
  state.add.remote = false;
  if (location.hash === '#/add') render();
  else location.hash = '#/add';
}

// ---------------------------------------------------------------- add food

function screenFoods() {
  const wrap = el('div');
  wrap.append(
    el('div', { class: 'card' },
      el('h2', { text: 'Saved foods' }),
      el('p', { class: 'muted', text: `${state.foods.length} ${state.foods.length === 1 ? 'food' : 'foods'} on this phone.` })
    )
  );

  if (state.add.editing) {
    wrap.append(foodForm(state.add.editing, true));
    wrap.append(el('div', { class: 'card' }, el('button', { class: 'btn ghost block', type: 'button', text: 'Cancel', onclick: () => { state.add.editing = null; render(); } })));
    return wrap;
  }

  const card = el('div', { class: 'card flush' });
  if (state.foods.length === 0) {
    card.append(el('p', { class: 'muted', text: 'No foods yet. Add one to start a diary.' }));
    card.lastChild.style.padding = '0 14px 14px';
    card.lastChild.style.margin = '0';
  } else {
    const list = el('ul', { class: 'list' });
    for (const food of state.foods) {
      const button = el('button', { class: 'item', type: 'button', onclick: () => { state.add.editing = food; render(); } });
      const left = el('span', { class: 'grow' });
      left.append(
        el('div', { text: food.name }),
        el('div', { class: 'meta', text: `${fmt.kcal(food.per100g.kcal)} kcal / 100 g · P ${fmtMaybe(food.per100g.protein, 1)} · C ${fmtMaybe(food.per100g.carb, 1)} · F ${fmtMaybe(food.per100g.fat, 1)}` })
      );
      button.append(left, el('span', { 'aria-hidden': 'true', text: '›' }));
      list.append(el('li', null, button));
    }
    card.append(list);
  }
  wrap.append(card);
  wrap.append(
    el('div', { class: 'card' },
      el('button', {
        class: 'btn primary block',
        type: 'button',
        text: 'New food',
        onclick: () => {
          state.add.editing = { name: '', brand: '', per100g: {} };
          render();
        },
      })
    )
  );
  return wrap;
}

// ---------------------------------------------------------------- settings

function screenSettings() {
  const wrap = el('div');
  const p = state.profile || {};

  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: 'Profile and targets' }));
  card.append(el('p', { class: 'muted', text: 'Checker uses Mifflin-St Jeor for resting energy, then an activity factor. You can override the calorie target.' }));

  const sex = el('select', { id: 'sex' });
  for (const [value, label] of [['female', 'Female'], ['male', 'Male']]) {
    sex.append(el('option', { value, text: label, selected: p.sex === value }));
  }

  const birthYear = el('input', { type: 'text', inputmode: 'numeric', id: 'birthYear', maxlength: '4', autocomplete: 'off', value: p.birthYear ?? '' });
  const heightCm = el('input', { type: 'text', inputmode: 'decimal', id: 'heightCm', autocomplete: 'off', value: p.heightCm ?? '' });
  const weightKg = el('input', { type: 'text', inputmode: 'decimal', id: 'weightKg', autocomplete: 'off', value: p.weightKg ?? '' });

  const activity = el('select', { id: 'activity' });
  for (const item of ACTIVITY) {
    activity.append(el('option', { value: item.id, text: `${item.label} (${item.factor})`, selected: p.activity === item.id }));
  }

  const goal = el('select', { id: 'goal' });
  for (const item of GOALS) {
    goal.append(el('option', { value: item.id, text: item.label, selected: p.goal === item.id }));
  }

  const override = el('input', { type: 'text', inputmode: 'numeric', id: 'kcalOverride', autocomplete: 'off', value: p.kcalOverride ?? '', placeholder: 'Automatic' });

  const withId = (node, id, label, extra) =>
    el('div', { class: 'field' }, el('label', { for: id, text: label }), node, extra || null);

  card.append(
    el('div', { class: 'grid2' },
      withId(sex, 'sex', 'Sex'),
      withId(birthYear, 'birthYear', 'Birth year')
    ),
    el('div', { class: 'grid2' },
      withId(heightCm, 'heightCm', 'Height (cm)'),
      withId(weightKg, 'weightKg', 'Weight (kg)')
    ),
    withId(activity, 'activity', 'Activity'),
    withId(goal, 'goal', 'Goal'),
    withId(override, 'kcalOverride', 'Calorie target (kcal, optional)',
      el('small', { class: 'muted', text: 'Leave empty to use the formula. The app never sets a target below 1200 kcal.' }))
  );

  const summary = el('div', { class: 'notice', text: '' });
  const paintSummary = () => {
    const t = targets();
    if (!t) {
      summary.textContent = 'Add your details to see a target.';
      return;
    }
    summary.textContent = `Resting ${t.bmr} kcal · With activity ${t.total} kcal · Target ${t.kcal} kcal · Protein ${t.proteinG} g · Carbs ${t.carbG} g · Fat ${t.fatG} g · Water ${t.waterMl} ml`;
  };
  paintSummary();
  card.append(summary);

  const error = el('p', { class: 'notice danger', text: '' });
  error.hidden = true;
  card.append(error);

  card.append(
    el('button', {
      class: 'btn primary block',
      type: 'button',
      text: 'Save profile',
      onclick: async () => {
        error.hidden = true;
        const record = cleanProfile({
          sex: sex.value,
          birthYear: birthYear.value,
          heightCm: heightCm.value,
          weightKg: weightKg.value,
          activity: activity.value,
          goal: goal.value,
          kcalOverride: override.value,
          split: p.split,
        });
        if (!record) {
          error.textContent = 'Check the numbers. Height 90 to 250 cm, weight 25 to 400 kg, birth year after 1900.';
          error.hidden = false;
          return;
        }
        await db.putWithKey('profile', 'me', record);
        await loadProfile();
        paintSummary();
        render();
        toast('Profile saved');
      },
    })
  );
  wrap.append(card);

  wrap.append(foodDataCard());
  wrap.append(backupCard());
  wrap.append(installCard());
  wrap.append(aboutCard());
  return wrap;
}

function foodDataCard() {
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: 'Food data' }));
  card.append(
    el('p', { class: 'muted', text: 'Search uses Open Food Facts. Barcode lookup uses Open Food Facts too. Both are free and need no key.' })
  );
  card.append(
    el('p', { class: 'muted', text: 'USDA FoodData Central is optional. It is better for plain foods like rice, chicken or an apple. Get a free key at fdc.nal.usda.gov.' })
  );

  const keyInput = el('input', {
    type: 'password',
    id: 'usda-key',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: state.usdaSaved ? 'Key saved' : 'Your USDA key',
    value: '',
  });
  card.append(el('div', { class: 'field' }, el('label', { for: 'usda-key', text: 'USDA API key' }), keyInput));

  const status = el('p', { class: 'muted', text: state.usdaSaved ? 'A USDA key is saved on this phone. It is never included in a backup.' : 'No USDA key. Search uses Open Food Facts only.' });

  card.append(
    el('div', { class: 'row', style: null },
      el('button', {
        class: 'btn',
        type: 'button',
        text: 'Save key',
        onclick: async () => {
          const key = keyInput.value.trim();
          if (!isValidUsdaKey(key)) {
            status.textContent = 'That key does not look right. Keys are 8 to 80 letters and digits.';
            return;
          }
          await db.putWithKey('meta', 'usdaKey', { key });
          await loadUsdaKey();
          render();
          toast('USDA key saved');
        },
      }),
      state.usdaSaved
        ? el('button', {
            class: 'btn danger',
            type: 'button',
            text: 'Remove key',
            onclick: async () => {
              await db.remove('meta', 'usdaKey');
              await loadUsdaKey();
              render();
              toast('USDA key removed');
            },
          })
        : null
    )
  );
  card.append(status);

  card.append(
    el('div', { class: 'sep' }),
    el('button', {
      class: 'btn block',
      type: 'button',
      text: 'Clear cached foods',
      onclick: async () => {
        await db.cacheClear();
        toast('Cached foods cleared');
      },
    }),
    el('p', { class: 'muted', text: 'Clearing the cache keeps your diary and saved foods. It only removes copies of web answers.' })
  );

  card.append(
    el('div', { class: 'sep' }),
    el('p', { class: 'muted', text: 'Data credits: Open Food Facts, Open Database License (ODbL). USDA FoodData Central, public domain.' })
  );
  return card;
}

function backupCard() {
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: 'Backup and restore' }));
  card.append(el('p', { class: 'muted', text: 'The diary lives in this browser only. Export a file now and then. An iPhone can clear website data if you open Checker in a Safari tab instead of the home screen icon.' }));

  card.append(
    el('button', {
      class: 'btn block',
      type: 'button',
      text: 'Export backup',
      onclick: async () => {
        const payload = await buildBackup();
        downloadJson(payload);
        toast('Backup downloaded');
      },
    })
  );

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', id: 'import-file', class: 'sr' });
  const status = el('p', { class: 'muted', text: '' });
  const label = el('label', { class: 'btn block', for: 'import-file', text: 'Import backup' });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > LIMITS.maxFileBytes) {
      status.textContent = 'That file is larger than 5 MB.';
      return;
    }
    const text = await file.text();
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      status.textContent = parsed.problems.join(' ');
      return;
    }
    const { stats } = parsed;
    const message = `Import ${stats.foods} foods, ${stats.entries} entries and ${stats.water} water records? Records with the same id are replaced.`;
    if (!askConfirm(message)) return;
    await applyBackup(parsed.data, { replace: false });
    await refresh();
    status.textContent = `Imported ${stats.foods} foods, ${stats.entries} entries, ${stats.water} water records.`.concat(
      parsed.problems.length ? ` ${parsed.problems.join(' ')}` : ''
    );
    render();
    toast('Backup imported');
  });

  card.append(el('div', { class: 'sep' }), label, fileInput, status);

  const deleteDetails = el('details', { class: 'stack' });
  deleteDetails.append(el('summary', { text: 'Delete all data' }));
  const deleteButton = el('button', { class: 'btn danger block', type: 'button', text: 'Delete everything' });
  deleteButton.addEventListener('click', async () => {
    if (state.armed !== 'delete') {
      state.armed = 'delete';
      deleteButton.textContent = 'Tap again to delete everything';
      toast('Tap again to confirm. This cannot be undone.');
      return;
    }
    state.armed = '';
    await db.clearAll();
    state.profile = null;
    state.foods = [];
    state.entries = [];
    state.water = [];
    state.usdaKey = '';
    state.usdaSaved = false;
    await refresh();
    render();
    toast('All data deleted');
  });
  deleteDetails.append(deletesNote(), deleteButton);
  card.append(deleteDetails);
  return card;
}

function deletesNote() {
  return el('p', { class: 'muted', text: 'This removes the profile, foods, diary, water and the USDA key from this browser. It cannot be undone. Export first.' });
}

function installCard() {
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: 'Install on your phone' }));
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if (isStandalone) {
    card.append(el('p', { class: 'muted', text: 'Checker is installed on this phone. Data is kept in the app, not in Safari.' }));
    return card;
  }

  card.append(
    el('div', { class: 'stack' },
      el('p', { class: 'muted', text: 'iPhone: open Checker in Safari, tap Share, then Add to Home Screen.' }),
      el('p', { class: 'muted', text: 'Android: open Checker in Chrome, tap the three dots, then Install app.' })
    )
  );

  if (state.installPrompt) {
    const button = el('button', { class: 'btn primary block', type: 'button', text: 'Install app' });
    button.addEventListener('click', async () => {
      const prompt = state.installPrompt;
      state.installPrompt = null;
      if (prompt) {
        prompt.prompt();
        await prompt.userChoice.catch(() => null);
      }
      render();
    });
    card.append(button);
  } else {
    card.append(el('p', { class: 'muted', text: 'If no install button appears, use the browser menu on this page.' }));
  }
  return card;
}

function aboutCard() {
  const card = el('div', { class: 'card' });
  card.append(
    el('h2', { text: 'About' }),
    el('p', { text: 'Checker phase 2. A free food and water diary with barcode scan and web search. Exercise and AI arrive in later phases.' }),
    el('p', { class: 'muted', text: 'Your diary stays on this device. Search words and barcodes go to the food database, nothing else.' }),
    el('p', { class: 'muted', text: 'Estimates only. Not medical advice.' })
  );
  return card;
}

// ---------------------------------------------------------------- boot

function setDbError(error) {
  state.dbError = error && error.message ? error.message : 'Unknown storage error.';
  render();
}

function wireInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.route === 'settings') render();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    toast('Checker installed');
    render();
  });
}

function route() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  state.route = ROUTES.includes(raw) ? raw : 'today';
  if (state.route !== 'add') {
    state.add.food = null;
    stopScan();
  }
  render();
}

async function boot() {
  wireInstall();
  window.addEventListener('hashchange', route);
  try {
    await refresh();
  } catch (error) {
    setDbError(error);
    return;
  }
  route();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {
        // Offline shell is optional. The app still works online.
      });
    });
  }
}

boot();
