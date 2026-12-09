// EAN-13 and UPC-A reader, plus camera helpers.
// No dependencies: the decoder reads the pixel row itself.
//
// The decoder is pure and takes an ImageData-like object
// ({ data, width, height }), so the tests can build one in Node.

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
// The first digit is stored in the left half as a pattern of L and G codes.
const PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

const MODULES = 95;

export function isValidEan13(code) {
  const text = String(code || '');
  if (!/^\d{13}$/.test(text)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(text[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10 === Number(text[12]);
}

function grayRow(imageData, y) {
  const { data, width } = imageData;
  const gray = new Uint8Array(width);
  const offset = y * width * 4;
  for (let x = 0; x < width; x += 1) {
    const i = offset + x * 4;
    gray[x] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  }
  return gray;
}

function binarize(gray) {
  let min = 255;
  let max = 0;
  for (const value of gray) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (max - min < 40) return null; // not enough contrast
  const threshold = min + (max - min) * 0.5;
  const bits = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i += 1) bits[i] = gray[i] < threshold ? 1 : 0;
  return bits;
}

function parseModules(bits, start, unit) {
  if (start + MODULES * unit > bits.length) return null;
  let text = '';
  for (let i = 0; i < MODULES; i += 1) {
    const x = Math.floor(start + (i + 0.5) * unit);
    text += bits[x] ? '1' : '0';
  }
  if (text.slice(0, 3) !== '101') return null;
  if (text.slice(45, 50) !== '01010') return null;
  if (text.slice(92, 95) !== '101') return null;

  const left = text.slice(3, 45);
  const right = text.slice(50, 92);
  const digits = [];
  let parity = '';

  for (let i = 0; i < 6; i += 1) {
    const chunk = left.slice(i * 7, i * 7 + 7);
    const l = L.indexOf(chunk);
    const g = G.indexOf(chunk);
    if (l >= 0) {
      digits.push(l);
      parity += 'L';
    } else if (g >= 0) {
      digits.push(g);
      parity += 'G';
    } else {
      return null;
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const chunk = right.slice(i * 7, i * 7 + 7);
    const r = R.indexOf(chunk);
    if (r < 0) return null;
    digits.push(r);
  }

  const first = PARITY.indexOf(parity);
  if (first < 0) return null;
  const code = String(first) + digits.join('');
  return isValidEan13(code) ? code : null;
}

function decodeBits(bits) {
  const runs = [];
  let i = 0;
  while (i < bits.length) {
    const value = bits[i];
    let j = i;
    while (j < bits.length && bits[j] === value) j += 1;
    runs.push({ value, start: i, len: j - i });
    i = j;
  }

  for (let r = 0; r + 3 < runs.length; r += 1) {
    if (runs[r].value !== 0) continue; // the quiet zone must be light
    const a = runs[r + 1];
    const b = runs[r + 2];
    const c = runs[r + 3];
    if (a.value !== 1 || b.value !== 0 || c.value !== 1) continue;

    const unit = (a.len + b.len + c.len) / 3;
    if (unit < 1.0) continue;
    const tolerance = unit * 0.8;
    if (
      Math.abs(a.len - unit) > tolerance ||
      Math.abs(b.len - unit) > tolerance ||
      Math.abs(c.len - unit) > tolerance
    ) {
      continue;
    }
    const code = parseModules(bits, a.start, unit);
    if (code) return code;
  }
  return null;
}

// Reads many rows and returns the first code that passes the checksum.
export function decodeEan13(imageData, { maxRows = 28 } = {}) {
  if (!imageData || !imageData.data || !imageData.width || !imageData.height) return null;
  const height = imageData.height;
  const step = Math.max(1, Math.floor(height / maxRows));
  for (let y = Math.floor(step / 2); y < height; y += step) {
    const gray = grayRow(imageData, y);
    const bits = binarize(gray);
    if (!bits) continue;
    const code = decodeBits(bits);
    if (code) return code;
  }
  return null;
}

// A photo can hold the barcode across the frame instead of along it. Swapping
// the axes lets the same reader look down the other direction.
export function transposeImage(imageData) {
  const { data, width, height } = imageData;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      const to = (x * height + y) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = data[from + 3];
    }
  }
  return { data: out, width: height, height: width };
}

// Looks along the rows, then along the columns. A photo of a tilted or upright
// package is read this way.
export function decodeEan13Any(imageData, options = {}) {
  const first = decodeEan13(imageData, options);
  if (first) return first;
  if (!imageData || !imageData.data || !imageData.width || !imageData.height) return null;
  return decodeEan13(transposeImage(imageData), options);
}

// UPC-A is EAN-13 with a leading zero.
export function toDisplayCode(code) {
  if (typeof code !== 'string') return { code: '', format: 'ean13' };
  if (code.length === 13 && code[0] === '0') return { code: code.slice(1), format: 'upca' };
  return { code, format: 'ean13' };
}

// ---------------------------------------------------------------- camera

export function cameraAvailable() {
  return Boolean(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function startCamera(video) {
  if (!cameraAvailable()) {
    throw new Error('The camera needs https:// or localhost. Use the photo button instead.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
  } catch (error) {
    const name = error && error.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new Error('The camera is blocked. Allow the camera for this site, then try again. A photo works without it.');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new Error('No camera found on this device. Use a photo instead.');
    }
    if (name === 'NotReadableError' || name === 'AbortError') {
      throw new Error('The camera is busy in another app. Close that app, then try again.');
    }
    throw new Error('The camera did not start. Use a photo instead.');
  }
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});
  return stream;
}

export function stopCamera(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

export function grabFrame(video, canvas, targetWidth = 640) {
  if (!video || !canvas || !video.videoWidth) return null;
  const scale = Math.min(1, targetWidth / video.videoWidth);
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

export function imageToImageData(image, canvas, maxSide = 900) {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}
