// Add food screens: web search, barcode scan, amount picker and custom food.
// The state and the render function live in app.js. The two modules import
// each other, which ES modules allow: nothing here runs at load time.

import { el, fmt, relativeDay, toast } from './ui.js';
import * as db from './db.js';
import { LIMITS, MEALS, cleanEntry, cleanFood, newId } from './validate.js';
import { dedupeFoods, fetchProduct, searchFoods } from './off.js';
import { isValidKey as isValidUsdaKey, searchUsda } from './usda.js';
import {
  cameraAvailable,
  decodeEan13,
  decodeEan13Any,
  grabFrame,
  imageToImageData,
  isValidEan13,
  startCamera,
  stopCamera,
} from './barcode.js';
import {
  askConfirm,
  fmtMaybe,
  loadDay,
  loadFoods,
  mealTitles,
  render,
  shortSource,
  sourceNames,
  state,
} from './app.js';

// The full answer from the last search, and the filter setting. Both stay in
// this module so the shell does not need to know about them.
let allResults = [];
let onePerFood = true;

// Chrome and Android can read barcodes themselves. That reader copes with a
// turned or tilted barcode, so Checker asks it first and keeps its own reader
// as the fallback. Safari does not have it yet.
let browserReader;
async function nativeCode(source) {
  if (typeof window.BarcodeDetector !== 'function') return null;
  try {
    if (browserReader === undefined) {
      const supported = typeof window.BarcodeDetector.getSupportedFormats === 'function'
        ? await window.BarcodeDetector.getSupportedFormats()
        : [];
      const formats = ['ean_13', 'upc_a', 'upc_e'].filter((name) => supported.includes(name));
      browserReader = formats.length ? new window.BarcodeDetector({ formats }) : null;
    }
    if (!browserReader) return null;
    const hits = await browserReader.detect(source);
    for (const hit of hits) {
      const digits = String(hit.rawValue || '').replace(/\D/g, '');
      if (digits.length >= 6) return digits;
    }
  } catch {
    browserReader = null;
  }
  return null;
}

function screenAdd() {
  const wrap = el('div');
  wrap.append(
    el(
      'div',
      { class: 'card' },
      el('h2', { text: `Add food to ${mealTitles[state.add.meal]}` }),
      el('p', { class: 'muted', text: `For ${relativeDay(state.date)}.` }),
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

  wrap.append(modeTabs());
  if (state.add.mode === 'search') wrap.append(searchCard());
  else if (state.add.mode === 'scan') wrap.append(scanCard());
  else wrap.append(savedFoodCard());
  return wrap;
}

function modeTabs() {
  const card = el('div', { class: 'card' });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'How to add food' });
  const modes = [
    ['search', 'Search web'],
    ['scan', 'Scan barcode'],
    ['mine', 'My foods'],
  ];
  for (const [id, label] of modes) {
    chips.append(
      el('button', {
        class: 'chip',
        type: 'button',
        text: label,
        'aria-pressed': state.add.mode === id ? 'true' : 'false',
        onclick: () => {
          state.add.mode = id;
          state.add.food = null;
          state.add.editing = null;
          if (id !== 'scan') stopScan();
          render();
        },
      })
    );
  }
  card.append(chips);
  return card;
}

// ---------------------------------------------------------------- web search

function searchCard() {
  const card = el('div', { class: 'card' });
  card.append(el('h3', { text: 'Search Open Food Facts' }));

  const input = el('input', {
    type: 'search',
    id: 'food-search',
    placeholder: 'For example: greek yogurt',
    'aria-label': 'Search Open Food Facts',
    value: state.add.query,
    autocomplete: 'off',
    maxlength: '80',
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      state.add.query = input.value.slice(0, 80);
      runSearch();
    }
  });

  const button = el('button', {
    class: 'btn primary block',
    type: 'button',
    text: state.add.busy ? 'Searching…' : 'Search',
    disabled: state.add.busy,
    onclick: () => {
      state.add.query = input.value.slice(0, 80);
      runSearch();
    },
  });

  card.append(el('div', { class: 'field' }, el('label', { for: 'food-search', text: 'Food name' }), input, button));

  if (state.add.status) {
    card.append(el('p', { class: 'notice', text: state.add.status }));
  }
  if (state.usdaNote) {
    card.append(el('p', { class: 'notice warn', text: state.usdaNote }));
  }

  const filter = el('button', {
    class: 'chip',
    type: 'button',
    text: 'One per food',
    'aria-pressed': onePerFood ? 'true' : 'false',
    onclick: () => {
      onePerFood = !onePerFood;
      applyFilter();
      render();
    },
  });
  card.append(
    el('div', { class: 'field' },
      el('span', { class: 'muted', text: 'Show' }),
      el('div', { class: 'chips' }, filter)
    )
  );

  if (state.add.results.length) {
    const list = el('ul', { class: 'list' });
    for (const food of state.add.results) {
      const item = el('button', {
        class: 'item',
        type: 'button',
        onclick: () => adoptFood(food, true),
      });
      const left = el('span', { class: 'grow' });
      left.append(
        el('div', { text: food.name }),
        el('div', { class: 'meta', text: `${fmt.kcal(food.per100g.kcal)} kcal / 100 g · ${shortSource(food)}` })
      );
      item.append(left, el('span', { 'aria-hidden': 'true', text: '›' }));
      list.append(el('li', null, item));
    }
    card.append(el('div', { class: 'sep' }), list);
    card.append(
      el('p', { class: 'muted', text: 'Open Food Facts is crowd-sourced. Check the numbers against the package.' })
    );
  }

  card.append(
    el('p', { class: 'muted', text: 'Checker sends only your search word to Open Food Facts, and your IP address is visible to them.' })
  );
  return card;
}

async function runSearch() {
  const query = state.add.query.trim();
  state.usdaNote = '';
  if (query.length < 2) {
    state.add.status = 'Type at least 2 letters.';
    render();
    return;
  }
  if (state.add.busy) return;
  if (Date.now() - state.lastSearchAt < 1200) {
    state.add.status = 'Wait a second between searches, please.';
    render();
    return;
  }
  state.lastSearchAt = Date.now();
  state.add.busy = true;
  state.add.status = 'Searching…';
  state.add.results = [];
  allResults = [];
  render();

  const cacheKey = `search:${query.toLowerCase()}`;
  let results = [];
  try {
    const cached = await db.cacheGet(cacheKey, 7 * CACHE_DAY).catch(() => null);
    if (Array.isArray(cached) && cached.length) {
      results = cached;
    } else {
      results = await searchFoods(query);
      if (results.length) await db.cachePut(cacheKey, results).catch(() => {});
    }
  } catch (error) {
    state.add.busy = false;
    state.add.status = error.message;
    render();
    return;
  }

  if (state.usdaKey) {
    try {
      const fromUsda = await searchUsda(query, state.usdaKey);
      results = results.concat(fromUsda);
    } catch (error) {
      state.usdaNote = error.message;
    }
  }

  allResults = results;
  state.add.busy = false;
  applyFilter();
  render();
}

// The filter keeps one entry per food name. The best scored entry wins: more
// nutrients, more scans, a more complete record.
function applyFilter() {
  const all = allResults || [];
  state.add.results = onePerFood ? dedupeFoods(all) : all.slice();
  if (!all.length) {
    state.add.status = 'No food found. Try a shorter word.';
    return;
  }
  const hidden = all.length - state.add.results.length;
  if (onePerFood && hidden > 0) {
    state.add.status = `${state.add.results.length} foods shown. ${hidden} near-duplicates hidden. Tap one to set the amount.`;
  } else {
    state.add.status = `${state.add.results.length} foods found. Tap one to set the amount.`;
  }
}

function adoptFood(food, remote) {
  stopScan();
  state.add.food = food;
  state.add.remote = Boolean(remote);
  render();
}

// ---------------------------------------------------------------- barcode

function scanCard() {
  const card = el('div', { class: 'card' });
  card.append(el('h3', { text: 'Scan a barcode' }));

  if (state.scan.message) card.append(el('p', { class: 'notice', text: state.scan.message }));
  if (state.scan.busy) card.append(el('p', { class: 'notice', text: 'Checking the barcode…' }));

  if (state.scan.active) {
    const view = el('div', { class: 'scan-view' });
    const video = el('video', {
      id: 'scan-video',
      class: 'video',
      autoplay: 'autoplay',
      muted: 'muted',
      playsinline: 'playsinline',
      'aria-label': 'Camera view',
    });
    // The box shows the user where to put the barcode. The bars should run
    // across the box, not up and down it.
    view.append(video, el('div', { class: 'scan-frame', 'aria-hidden': 'true' }));
    const canvas = el('canvas', { id: 'scan-canvas', class: 'sr' });
    card.append(view, canvas);
    card.append(
      el('div', { class: 'row' }, el('button', {
        class: 'btn block',
        type: 'button',
        text: 'Stop camera',
        onclick: () => {
          stopScan();
          state.scan.message = '';
          render();
        },
      }))
    );
    card.append(el('p', { class: 'muted', text: 'Put the barcode inside the box. Fill the box, keep the phone still, and use good light.' }));
  } else {
    card.append(el('p', { class: 'muted', text: 'The camera reads EAN-13 and UPC-A barcodes. Nothing leaves your phone except the number.' }));
    if (cameraAvailable()) {
      card.append(
        el('button', {
          class: 'btn primary block',
          type: 'button',
          text: 'Start camera',
          onclick: () => {
            state.scan.message = '';
            state.scan.active = true;
            render();
            startScan();
          },
        })
      );
    } else {
      card.append(
        el('p', { class: 'notice warn', text: 'The camera needs https:// or localhost. On plain http:// use the photo button below.' })
      );
    }
  }

  const photoInput = el('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    id: 'scan-photo',
    class: 'sr',
  });
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = '';
    if (!file) return;
    state.scan.message = 'Reading the photo…';
    render();
    try {
      const code = await decodePhoto(file);
      if (!code) {
        state.scan.message = 'No barcode in that photo. Move closer and keep the barcode flat.';
        render();
        return;
      }
      await lookupCode(code);
    } catch (error) {
      state.scan.message = error.message;
      render();
    }
  });

  card.append(
    el('div', { class: 'sep' }),
    el('label', { class: 'btn block', for: 'scan-photo', text: 'Use a photo instead' }),
    photoInput
  );

  const manual = el('input', {
    type: 'text',
    inputmode: 'numeric',
    id: 'barcode-manual',
    placeholder: 'For example: 3017620422003',
    'aria-label': 'Barcode number',
    autocomplete: 'off',
    maxlength: '14',
  });
  card.append(
    el('div', { class: 'field', style: null },
      el('label', { for: 'barcode-manual', text: 'Or type the number under the bars' }),
      manual,
      el('button', {
        class: 'btn block',
        type: 'button',
        text: 'Look up',
        onclick: () => lookupCode(manual.value),
      })
    ),
    el('p', { class: 'muted', text: 'Type all 12 or 13 digits. Spaces and dashes are fine.' })
  );
  return card;
}

async function startScan() {
  const video = document.getElementById('scan-video');
  if (!video) return;
  try {
    state.scan.stream = await startCamera(video);
  } catch (error) {
    state.scan.active = false;
    state.scan.stream = null;
    state.scan.message = error.message;
    render();
    return;
  }
  state.scan.timer = setInterval(scanTick, 250);
}

function stopScan() {
  if (state.scan.timer) clearInterval(state.scan.timer);
  state.scan.timer = 0;
  stopCamera(state.scan.stream);
  state.scan.stream = null;
  state.scan.active = false;
}

function scanTick() {
  if (!state.scan.stream) return;
  const video = document.getElementById('scan-video');
  const canvas = document.getElementById('scan-canvas');
  if (!video || !canvas || video.readyState < 2) return;
  const frame = grabFrame(video, canvas, 720);
  if (!frame) return;
  const code = decodeEan13(frame, { maxRows: 24 });
  if (code) {
    stopScan();
    lookupCode(code);
    return;
  }
  // The browser reader is slower than the row reader, so ask it about once a
  // second, not on every frame.
  if (!state.scan.checking && Date.now() - (state.scan.lastNativeAt || 0) > 900) {
    state.scan.checking = true;
    state.scan.lastNativeAt = Date.now();
    nativeCode(canvas).then((found) => {
      state.scan.checking = false;
      if (found && state.scan.active) {
        stopScan();
        lookupCode(found);
      }
    });
  }
}

async function decodePhoto(file) {
  const canvas = document.createElement('canvas');
  let source;
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file);
    } catch {
      source = null;
    }
  }
  if (!source) {
    source = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const node = new Image();
      node.onload = () => {
        URL.revokeObjectURL(url);
        resolve(node);
      };
      node.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('That photo did not load.'));
      };
      node.src = url;
    });
  }
  // Bigger than the old 1000 px, so a small barcode keeps enough pixels.
  const frame = imageToImageData(source, canvas, 1400);
  if (source.close) source.close();
  if (!frame) return null;
  const fromBrowser = await nativeCode(canvas);
  if (fromBrowser) return fromBrowser;
  return decodeEan13Any(frame, { maxRows: 80 });
}

// The last digit of an EAN-13 or UPC-A code is a check digit. A code that fails
// the check has a typing mistake, so the app says so.
function checkDigitNote(digits) {
  if (digits.length === 12) return isValidEan13(`0${digits}`) ? '' : 'The last digit does not match the other digits. Check them. ';
  if (digits.length === 13) return isValidEan13(digits) ? '' : 'The last digit does not match the other digits. Check them. ';
  return '';
}

async function lookupCode(rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  if (digits.length < 6) {
    state.scan.message = 'That barcode is too short. Type all the digits.';
    render();
    return;
  }
  if (state.scan.busy) return;
  stopScan();
  const badCheck = checkDigitNote(digits);
  state.scan.busy = true;
  state.scan.message = `Looking up ${digits}…`;
  render();

  try {
    let food = await db.cacheGet(`product:${digits}`, 30 * CACHE_DAY).catch(() => null);
    if (!food) {
      food = await fetchProduct(digits);
      if (food) await db.cachePut(`product:${digits}`, food).catch(() => {});
    }
    state.scan.busy = false;
    if (food) {
      const clean = cleanFood(food);
      if (!clean) {
        state.scan.message = 'That product has no usable numbers. Add it as a custom food.';
        render();
        return;
      }
      state.scan.message = '';
      adoptFood(clean, true);
      return;
    }
    state.scan.message = `No product for ${digits}. ${badCheck}You can add it as a custom food.`;
  } catch (error) {
    state.scan.busy = false;
    state.scan.message = error.message;
  }
  render();
}

// ---------------------------------------------------------------- quantity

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
  const per = (key) => {
    const value = food.per100g[key];
    return value === null || value === undefined ? '—' : fmt.g(Number(value));
  };
  card.append(
    el('p', { class: 'muted', text: `${fmt.kcal(food.per100g.kcal)} kcal per 100 g · P ${per('protein')} · C ${per('carb')} · F ${per('fat')}${food.brand ? ` · ${food.brand}` : ''}` })
  );
  if (state.add.remote) {
    card.append(el('p', { class: 'muted', text: `From ${sourceNames[food.source] || 'the web'}. Check the label when you can. It will be saved to My foods.` }));
  }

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
      // Skip the grams when the label already gives them, e.g. "40 g" or "1 cup (30 g)".
      const label = /\d/.test(serving.label) ? serving.label : `${serving.label} (${fmt.g(serving.grams)} g)`;
      chips.append(
        el('button', {
          class: 'chip',
          type: 'button',
          text: label,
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

  const scaled = (key, grams) => {
    const value = food.per100g[key];
    if (value === null || value === undefined) return '—';
    return fmt.g((Number(value) * grams) / 100);
  };

  const updatePreview = () => {
    const grams = Number(String(gramsInput.value).replace(',', '.'));
    if (!Number.isFinite(grams) || grams <= 0) {
      preview.textContent = 'Type an amount in grams.';
      return;
    }
    preview.textContent = `${fmt.kcal((food.per100g.kcal * grams) / 100)} kcal · P ${scaled('protein', grams)} · C ${scaled('carb', grams)} · F ${scaled('fat', grams)}`;
  };
  gramsInput.addEventListener('input', updatePreview);
  updatePreview();

  const mealSelect = el('select', { id: 'meal' });
  for (const meal of MEALS) {
    mealSelect.append(el('option', { value: meal, text: mealTitles[meal], selected: meal === state.add.meal }));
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
          quality: food.quality,
          createdAt: new Date().toISOString(),
        });
        if (!record) {
          toast('That amount is not valid. Use 0.1 to 5000 g.');
          return;
        }
        if (state.add.remote) {
          const saved = cleanFood({
            id: food.id,
            name: food.name,
            brand: food.brand,
            barcode: food.barcode,
            per100g: food.per100g,
            servings: food.servings,
            source: food.source,
            quality: food.quality,
            createdAt: new Date().toISOString(),
          });
          if (saved) await db.put('foods', saved);
          await loadFoods();
        }
        await db.put('entries', record);
        await loadDay(state.date);
        state.add.food = null;
        state.add.remote = false;
        state.add.results = [];
        allResults = [];
        state.add.status = '';
        location.hash = '#/today';
        toast('Food added');
      },
    })
  );
  return card;
}

// ---------------------------------------------------------------- food form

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
      source: 'custom',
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
    state.add.remote = false;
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

// ---------------------------------------------------------------- my foods

function savedFoodCard() {
  const card = el('div', { class: 'card flush' });
  card.append(el('div', { class: 'meal-head' }, el('h3', { text: 'My foods' })));

  if (state.foods.length === 0) {
    card.append(el('p', { class: 'muted', text: 'No saved foods yet. Search the web, scan a barcode, or create a food.' }));
    card.lastChild.style.padding = '0 14px 14px';
    card.lastChild.style.margin = '0';
  } else {
    card.append(
      el('p', { class: 'muted', text: `${state.foods.length} foods on this phone.`, style: null })
    );
    card.lastChild.style.padding = '0 14px 10px';
    card.lastChild.style.margin = '0';
    const list = el('ul', { class: 'list' });
    for (const food of state.foods.slice(0, 60)) {
      const item = el('button', {
        class: 'item',
        type: 'button',
        onclick: () => adoptFood(food, false),
      });
      const left = el('span', { class: 'grow' });
      left.append(
        el('div', { text: food.name }),
        el('div', { class: 'meta', text: `${fmt.kcal(food.per100g.kcal)} kcal / 100 g · ${sourceNames[food.source] || 'My food'}` })
      );
      item.append(left, el('span', { 'aria-hidden': 'true', text: '›' }));
      list.append(el('li', null, item));
    }
    card.append(list);
  }

  const foot = el('div', { class: 'card' });
  foot.append(
    el('button', {
      class: 'btn primary block',
      type: 'button',
      text: 'New custom food',
      onclick: () => {
        state.add.editing = { name: '', brand: '', per100g: {}, servings: [] };
        render();
      },
    })
  );
  return el('div', null, card, foot);
}

// Cache lifetimes. A search answer keeps for a week, a product for a month.
const CACHE_DAY = 24 * 60 * 60 * 1000;

export { screenAdd, foodForm, stopScan };
