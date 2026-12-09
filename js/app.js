// Checker phase 1. App shell, router and screens.
// Safety rules in this file:
//  - All user text goes through textContent (see ui.el).
//  - No innerHTML, no eval, no remote code.
//  - Every record is cleaned by validate.js before it is stored.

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
import { ACTIVITY, GOALS } from './calc.js';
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

const ROUTES = ['today', 'add', 'foods', 'settings'];

const state = {
  date: isoDate(),
  profile: null,
  foods: [],
  entries: [],
  water: [],
  route: 'today',
  add: { query: '', meal: 'breakfast', food: null, editing: null },
  installPrompt: null,
  armed: '',
  dbError: '',
};

const mealTitles = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };

// ---------------------------------------------------------------- utilities

function byName(a, b) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

function totalWater() {
  return state.water.reduce((sum, item) => sum + (Number(item.ml) || 0), 0);
}

function entryKcal(entry) {
  const per100 = entry.per100g || {};
  return ((Number(per100.kcal) || 0) * (Number(entry.grams) || 0)) / 100;
}

function dayTotals() {
  const totals = { kcal: 0, protein: 0, carb: 0, fat: 0, fibre: 0, sugar: 0, salt: 0, grams: 0 };
  for (const entry of state.entries) {
    const grams = Number(entry.grams) || 0;
    const factor = grams / 100;
    totals.grams += grams;
    for (const key of ['kcal', 'protein', 'carb', 'fat', 'fibre', 'sugar', 'salt']) {
      const value = Number((entry.per100g || {})[key]) || 0;
      totals[key] += value * factor;
    }
  }
  return totals;
}

function targets() {
  if (!state.profile) return null;
  const age = Math.max(1, new Date().getFullYear() - state.profile.birthYear);
  return profileTargets(state.profile, age);
}

function askConfirm(message) {
  return window.confirm(message);
}

// ---------------------------------------------------------------- data load

async function loadProfile() {
  const stored = await db.get('profile', 'me');
  state.profile = stored ? cleanProfile(stored) : null;
  if (stored && !state.profile) {
    toast('The saved profile was not valid and was ignored.');
  }
}

async function loadFoods() {
  const stored = await db.all('foods');
  state.foods = (stored || []).map(cleanFood).filter(Boolean).sort(byName);
}

async function loadDay(date) {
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

async function refresh() {
  await Promise.all([loadProfile(), loadFoods(), loadDay(state.date)]);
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

function render() {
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
  wrap.append(
    el(
      'p',
      { class: 'muted', text: 'Tap a meal to add food. Everything is saved on this phone.' }
    )
  );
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
        el('span', { class: 'muted mono', text: `${fmt.g(value)} / ${fmt.g(row.target)} g` })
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
    card.append(
      el('p', {
        class: 'muted',
        text: `Fibre ${fmt.g(totals.fibre)} g · Sugar ${fmt.g(totals.sugar)} g · Salt ${fmt.g(totals.salt)} g`,
      })
    );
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
  if (location.hash === '#/add') render();
  else location.hash = '#/add';
}

// ---------------------------------------------------------------- add food

function screenAdd() {
  const wrap = el('div');
  wrap.append(
    el(
      'div',
      { class: 'card' },
      el('h2', { text: `Add food to ${mealTitles[state.add.meal]}` }),
      el('p', { class: 'muted', text: `For ${relativeDay(state.date)}. Saved foods are on this phone.` }),
      el('a', { class: 'btn small ghost', href: '#/today', text: '← Back to today' })
    )
  );

  if (state.add.food) {
    wrap.append(quantityPanel(state.add.food));
    return wrap;
  }
  if (state.add.editing) {
    wrap.append(foodForm(state.add.editing, true));
    if (state.add.editing.id) wrap.append(el('div', { class: 'card' }, el('p', { class: 'muted', text: 'Editing a saved food changes the food for new entries only. Old entries keep their own numbers.' })));
    return wrap;
  }

  wrap.append(savedFoodCard());
  wrap.append(
    el(
      'div',
      { class: 'card' },
      el('h2', { text: 'New custom food' }),
      el('p', { class: 'muted', text: 'Type the numbers from the package label, per 100 g or per 100 ml.' }),
      el('button', {
        class: 'btn primary block',
        type: 'button',
        text: 'Create a food',
        onclick: () => {
          state.add.editing = { name: '', brand: '', barcode: '', per100g: {}, servings: [] };
          render();
        },
      })
    )
  );
  return wrap;
}

function savedFoodCard() {
  const card = el('div', { class: 'card flush' });
  const head = el('div', { class: 'meal-head' }, el('h3', { text: 'Saved foods' }));
  card.append(head);

  const search = el('input', {
    type: 'search',
    placeholder: 'Search saved foods',
    'aria-label': 'Search saved foods',
    value: state.add.query,
    autocomplete: 'off',
  });
  const searchWrap = el('div', null, search);
  searchWrap.style.padding = '0 14px 12px';
  card.append(searchWrap);

  const listWrap = el('div');
  card.append(listWrap);

  const paint = () => {
    clear(listWrap);
    const query = state.add.query.toLowerCase();
    const items = state.foods.filter((food) => !query || food.name.toLowerCase().includes(query));
    if (items.length === 0) {
      listWrap.append(
        el('p', { class: 'muted', text: state.foods.length ? 'No food matches that word.' : 'No saved foods yet. Create one below.' })
      );
      listWrap.lastChild.style.padding = '0 14px 14px';
      listWrap.lastChild.style.margin = '0';
      return;
    }
    const list = el('ul', { class: 'list' });
    for (const food of items.slice(0, 100)) {
      const button = el('button', {
        class: 'item',
        type: 'button',
        onclick: () => {
          state.add.food = food;
          render();
        },
      });
      const left = el('span', { class: 'grow' });
      left.append(
        el('div', { text: food.name }),
        el('div', { class: 'meta', text: `${fmt.kcal(food.per100g.kcal)} kcal per 100 g${food.brand ? ` · ${food.brand}` : ''}` })
      );
      button.append(left, el('span', { 'aria-hidden': 'true', text: '›' }));
      list.append(el('li', null, button));
    }
    listWrap.append(list);
  };

  search.addEventListener('input', () => {
    state.add.query = search.value.slice(0, 60);
    paint();
  });
  paint();
  return card;
}

function quantityPanel(food) {
  const card = el('div', { class: 'card' });
  card.append(
    el('div', { class: 'spread' },
      el('h2', { text: food.name }),
      el('button', {
        class: 'btn small ghost',
        type: 'button',
        text: 'Change',
        onclick: () => {
          state.add.food = null;
          render();
        },
      })
    )
  );
  card.append(
    el('p', { class: 'muted', text: `${fmt.kcal(food.per100g.kcal)} kcal per 100 g · Protein ${fmt.g(food.per100g.protein)} g · Carbs ${fmt.g(food.per100g.carb)} g · Fat ${fmt.g(food.per100g.fat)} g` })
  );

  const gramsInput = el('input', {
    type: 'text',
    inputmode: 'decimal',
    value: '100',
    id: 'grams',
    autocomplete: 'off',
    'aria-describedby': 'preview',
  });
  card.append(el('div', { class: 'field' }, el('label', { for: 'grams', text: 'Amount in grams' }), gramsInput));

  if (food.servings && food.servings.length) {
    const chips = el('div', { class: 'chips' });
    for (const serving of food.servings.slice(0, 10)) {
      chips.append(
        el('button', {
          class: 'chip',
          type: 'button',
          text: `${serving.label} (${fmt.g(serving.grams)} g)`,
          onclick: () => {
            gramsInput.value = String(serving.grams);
            updatePreview();
          },
        })
      );
    }
    card.append(el('div', { class: 'field' }, el('span', { class: 'muted', text: 'Quick amounts' }), chips));
  }

  const preview = el('p', { id: 'preview', class: 'mono', text: '' });
  card.append(preview);

  const updatePreview = () => {
    const grams = Number(String(gramsInput.value).replace(',', '.'));
    if (!Number.isFinite(grams) || grams <= 0) {
      preview.textContent = 'Type an amount in grams.';
      return;
    }
    const factor = grams / 100;
    preview.textContent = `${fmt.kcal(food.per100g.kcal * factor)} kcal · P ${fmt.g(food.per100g.protein * factor)} · C ${fmt.g(food.per100g.carb * factor)} · F ${fmt.g(food.per100g.fat * factor)}`;
  };
  gramsInput.addEventListener('input', updatePreview);
  updatePreview();

  const mealSelect = el('select', { id: 'meal' });
  for (const meal of MEALS) {
    const option = el('option', { value: meal, text: mealTitles[meal], selected: meal === state.add.meal });
    mealSelect.append(option);
  }
  card.append(el('div', { class: 'field' }, el('label', { for: 'meal', text: 'Meal' }), mealSelect));

  card.append(
    el('button', {
      class: 'btn primary block',
      type: 'button',
      text: 'Add to this day',
      onclick: async () => {
        const grams = Number(String(gramsInput.value).replace(',', '.'));
        const record = cleanEntry({
          id: newId(),
          date: state.date,
          meal: mealSelect.value,
          name: food.name,
          brand: food.brand,
          foodId: food.id,
          grams,
          per100g: food.per100g,
          createdAt: new Date().toISOString(),
        });
        if (!record) {
          toast('That amount is not valid. Use 0.1 to 5000 g.');
          return;
        }
        await db.put('entries', record);
        await loadDay(state.date);
        state.add.food = null;
        location.hash = '#/today';
        toast('Food added');
      },
    })
  );
  return card;
}

function foodForm(initial, isEditing) {
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: isEditing && initial.id ? 'Edit food' : 'New food' }));

  const id = `food-${Math.random().toString(36).slice(2, 8)}`;
  const fields = {};

  const addField = (key, label, props = {}) => {
    const input = el('input', Object.assign({ type: 'text', id: `${id}-${key}`, autocomplete: 'off' }, props));
    fields[key] = input;
    card.append(el('div', { class: 'field' }, el('label', { for: `${id}-${key}`, text: label }), input));
    return input;
  };

  addField('name', 'Name', { value: initial.name || '', maxlength: String(LIMITS.text), required: 'required' });
  addField('brand', 'Brand (optional)', { value: initial.brand || '', maxlength: String(LIMITS.brand) });
  const kcalInput = addField('kcal', 'Energy per 100 g (kcal)', { inputmode: 'decimal', value: initial.per100g?.kcal ?? '' });
  const proteinInput = addField('protein', 'Protein per 100 g (g)', { inputmode: 'decimal', value: initial.per100g?.protein ?? '' });
  const carbInput = addField('carb', 'Carbs per 100 g (g)', { inputmode: 'decimal', value: initial.per100g?.carb ?? '' });
  const fatInput = addField('fat', 'Fat per 100 g (g)', { inputmode: 'decimal', value: initial.per100g?.fat ?? '' });
  const fibreInput = addField('fibre', 'Fibre per 100 g (g, optional)', { inputmode: 'decimal', value: initial.per100g?.fibre ?? '' });
  const saltInput = addField('salt', 'Salt per 100 g (g, optional)', { inputmode: 'decimal', value: initial.per100g?.salt ?? '' });

  const servingLabel = el('input', { type: 'text', id: `${id}-slabel`, maxlength: '40', autocomplete: 'off', placeholder: 'slice, cup, bottle' });
  const servingGrams = el('input', { type: 'text', id: `${id}-sgrams`, inputmode: 'decimal', autocomplete: 'off', placeholder: '30' });
  card.append(
    el('div', { class: 'field' },
      el('span', { class: 'muted', text: 'One serving (optional)' }),
      el('div', { class: 'grid2' },
        el('div', null, el('label', { for: `${id}-slabel`, text: 'Label' }), servingLabel),
        el('div', null, el('label', { for: `${id}-sgrams`, text: 'Grams' }), servingGrams)
      )
    )
  );

  const error = el('p', { class: 'notice danger', text: '' });
  error.hidden = true;
  card.append(error);

  const save = el('button', { class: 'btn primary block', type: 'button', text: isEditing && initial.id ? 'Save food' : 'Save and choose amount' });
  card.append(save);

  const showError = (message) => {
    error.textContent = message;
    error.hidden = false;
  };

  save.addEventListener('click', async () => {
    error.hidden = true;
    const per100g = {
      kcal: kcalInput.value,
      protein: proteinInput.value,
      carb: carbInput.value,
      fat: fatInput.value,
      fibre: fibreInput.value,
      salt: saltInput.value,
    };
    const servings = [];
    if (servingLabel.value.trim() && servingGrams.value.trim()) {
      servings.push({ label: servingLabel.value, grams: servingGrams.value });
    }
    const record = cleanFood({
      id: initial.id,
      name: fields.name.value,
      brand: fields.brand.value,
      per100g,
      servings,
      createdAt: initial.createdAt,
    });
    if (!record) {
      showError('Check the fields. You need a name, and energy between 0 and 1000 kcal per 100 g. Other numbers must be 0 or more.');
      return;
    }
    await db.put('foods', record);
    await loadFoods();
    state.add.editing = null;
    state.add.food = record;
    render();
    toast('Food saved');
  });

  if (isEditing && initial.id) {
    card.append(
      el('button', {
        class: 'btn danger block',
        type: 'button',
        text: 'Delete this food',
        onclick: async () => {
          if (!askConfirm(`Delete ${initial.name}? Days that already use it keep their numbers.`)) return;
          await db.remove('foods', initial.id);
          await loadFoods();
          state.add.editing = null;
          state.add.food = null;
          render();
          toast('Food deleted');
        },
      })
    );
  }
  return card;
}

// ---------------------------------------------------------------- foods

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
        el('div', { class: 'meta', text: `${fmt.kcal(food.per100g.kcal)} kcal / 100 g · P ${fmt.g(food.per100g.protein)} · C ${fmt.g(food.per100g.carb)} · F ${fmt.g(food.per100g.fat)}` })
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

  wrap.append(backupCard());
  wrap.append(installCard());
  wrap.append(aboutCard());
  return wrap;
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
    await refresh();
    render();
    toast('All data deleted');
  });
  deleteDetails.append(deletesNote(), deleteButton);
  card.append(deleteDetails);
  return card;
}

function deletesNote() {
  return el('p', { class: 'muted', text: 'This removes the profile, foods, diary and water from this browser. It cannot be undone. Export first.' });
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
    el('p', { text: 'Checker phase 1. A free food and water diary. Photo, barcode and exercise arrive in later phases.' }),
    el('p', { class: 'muted', text: 'Your data stays on this device. No account, no analytics, no ads.' }),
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
  if (state.route !== 'add') state.add.food = null;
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
