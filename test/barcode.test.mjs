import test from 'node:test';
import assert from 'node:assert/strict';

import {
  decodeEan13,
  decodeEan13Any,
  isValidEan13,
  toDisplayCode,
  transposeImage,
} from '../js/barcode.js';

// Tables copied on purpose: the test must not read from the code it tests.
const L = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const G = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const R = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

function barsFor(code) {
  const parity = PARITY[Number(code[0])];
  let bits = '101';
  for (let i = 0; i < 6; i += 1) {
    const digit = Number(code[i + 1]);
    bits += parity[i] === 'L' ? L[digit] : G[digit];
  }
  bits += '01010';
  for (let i = 7; i < 13; i += 1) bits += R[Number(code[i])];
  return `${bits}101`;
}

// Draw the barcode into an ImageData-like object.
function imageFor(code, { module = 3, height = 60, quiet = 12, invert = false, noisyRows = 0 } = {}) {
  const bits = barsFor(code);
  const barsWidth = bits.length * module;
  const width = barsWidth + quiet * 2 * module;
  const data = new Uint8ClampedArray(width * height * 4);
  const light = invert ? 0 : 255;
  const dark = invert ? 255 : 0;
  for (let x = 0; x < width; x += 1) {
    const index = x - quiet * module;
    const bar = index >= 0 && index < barsWidth && bits[Math.floor(index / module)] === '1';
    const value = bar ? dark : light;
    for (let y = 0; y < height; y += 1) {
      const i = (y * width + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  // Optional damaged rows at the top: the reader must still find a clean row.
  for (let y = 0; y < noisyRows && y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = 128;
      data[i + 1] = 128;
      data[i + 2] = 128;
    }
  }
  return { data, width, height };
}

test('checksum accepts real EAN-13 and UPC-A codes', () => {
  assert.equal(isValidEan13('4006381333931'), true);
  assert.equal(isValidEan13('0036000291452'), true);
  assert.equal(isValidEan13('4006381333932'), false);
  assert.equal(isValidEan13('12345'), false);
  assert.equal(isValidEan13(null), false);
});

test('reads an EAN-13 barcode', () => {
  assert.equal(decodeEan13(imageFor('4006381333931')), '4006381333931');
});

test('reads a UPC-A barcode and shows it without the leading zero', () => {
  const code = decodeEan13(imageFor('0036000291452'));
  assert.equal(code, '0036000291452');
  assert.deepEqual(toDisplayCode(code), { code: '036000291452', format: 'upca' });
});

test('reads a barcode that lies across a taller photo', () => {
  assert.equal(decodeEan13(imageFor('9780201379624', { height: 300, module: 4 })), '9780201379624');
});

test('ignores damaged rows', () => {
  assert.equal(decodeEan13(imageFor('4006381333931', { noisyRows: 6, height: 80 })), '4006381333931');
});

test('refuses a barcode with a wrong check digit', () => {
  // Same bars, but the last digit does not match the checksum.
  assert.equal(decodeEan13(imageFor('4006381333932')), null);
});

test('refuses a blank image and a flat grey image', () => {
  const width = 200;
  const height = 40;
  const blank = new Uint8ClampedArray(width * height * 4).fill(255);
  assert.equal(decodeEan13({ data: blank, width, height }), null);
  const grey = new Uint8ClampedArray(width * height * 4).fill(140);
  assert.equal(decodeEan13({ data: grey, width, height }), null);
  assert.equal(decodeEan13(null), null);
});

test('refuses an inverted barcode (light bars on dark)', () => {
  assert.equal(decodeEan13(imageFor('4006381333931', { invert: true })), null);
});

test('reads a barcode that runs down the photo instead of across it', () => {
  const upright = imageFor('4006381333931', { module: 3, height: 90 });
  const turned = transposeImage(upright);
  assert.equal(decodeEan13(turned), null);
  assert.equal(decodeEan13Any(turned), '4006381333931');
});

test('reads a small barcode with 2 pixels per bar', () => {
  assert.equal(decodeEan13Any(imageFor('4006381333931', { module: 2, height: 40 })), '4006381333931');
});
