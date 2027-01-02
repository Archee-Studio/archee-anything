import { escapeHtml } from "./html";

interface QrVersionSpec {
  readonly version: number;
  readonly size: number;
  readonly dataCodewords: number;
  readonly ecCodewords: number;
  readonly alignCenter: number;
}

const VERSION_SPECS: readonly QrVersionSpec[] = [
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, alignCenter: 18 },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, alignCenter: 22 },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, alignCenter: 26 },
  { version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, alignCenter: 30 },
];

function buildGfTables(): { exp: Uint8Array; log: Uint8Array } {
  const exp = new Uint8Array(512);
  const log = new Uint8Array(256);
  let value = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = value;
    log[value] = i;
    value <<= 1;
    if (value >= 256) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    exp[i] = exp[i - 255] ?? 0;
  }
  return { exp, log };
}

const GF = buildGfTables();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF.exp[(GF.log[a] ?? 0) + (GF.log[b] ?? 0)] ?? 0;
}

function reedSolomonGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF.exp[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      const coeff = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coeff;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coeff, factor);
    }
    poly = next;
  }
  return poly;
}

function computeEcBytes(data: readonly number[], ecCount: number): number[] {
  const generator = reedSolomonGenerator(ecCount);
  const remainder = new Array<number>(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ (remainder[0] ?? 0);
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < ecCount; i++) {
      remainder[i] = (remainder[i] ?? 0) ^ gfMul(generator[i + 1] ?? 0, factor);
    }
  }
  return remainder;
}

function encodeFormatBits(ecLevelBits: number, maskPattern: number): number {
  const data = (ecLevelBits << 3) | maskPattern;
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit--) {
    if (((rem >> bit) & 1) !== 0) {
      rem ^= 0x537 << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

const DEFAULT_SPEC: QrVersionSpec = {
  version: 5,
  size: 37,
  dataCodewords: 108,
  ecCodewords: 26,
  alignCenter: 30,
};

function selectSpec(byteLength: number): QrVersionSpec {
  for (const spec of VERSION_SPECS) {
    if (byteLength + 2 <= spec.dataCodewords) {
      return spec;
    }
  }
  return DEFAULT_SPEC;
}

export interface QrMatrix {
  size: number;
  modules: boolean[][];
}

export function encodeQrMatrix(text: string): QrMatrix {
  const rawBytes = new TextEncoder().encode(text);
  const spec = selectSpec(rawBytes.length);
  const maxBytes = spec.dataCodewords - 2;
  if (rawBytes.length > maxBytes) {
    throw new Error(`QR payload exceeds ${maxBytes} UTF-8 bytes (got ${rawBytes.length})`);
  }
  const payload = rawBytes;

  const bits: number[] = [];
  const pushBits = (value: number, count: number): void => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const byte of payload) {
    pushBits(byte, 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | (bits[i + b] ?? 0);
    }
    dataCodewords.push(byte);
  }

  let padIndex = 0;
  const padBytes = [0xec, 0x11];
  while (dataCodewords.length < spec.dataCodewords) {
    dataCodewords.push(padBytes[padIndex % 2] ?? 0xec);
    padIndex += 1;
  }

  const ecBytes = computeEcBytes(dataCodewords, spec.ecCodewords);
  const allCodewords = [...dataCodewords, ...ecBytes];
  const allBits: number[] = [];
  for (const cw of allCodewords) {
    for (let b = 7; b >= 0; b--) {
      allBits.push((cw >> b) & 1);
    }
  }

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const setFixed = (row: number, col: number, dark: boolean): void => {
    if (row < 0 || row >= size || col < 0 || col >= size) return;
    const modRow = modules[row];
    const resRow = reserved[row];
    if (modRow && resRow) {
      modRow[col] = dark;
      resRow[col] = true;
    }
  };

  const placeFinder = (top: number, left: number): void => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(r, c, inOuter && (onBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  const ac = spec.alignCenter;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setFixed(ac + dr, ac + dc, dark);
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  setFixed(size - 8, 8, true);

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      const r1 = reserved[8];
      const r2 = reserved[i];
      if (r1) r1[i] = true;
      if (r2) r2[8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    const r1 = reserved[8];
    const r2 = reserved[i];
    if (r1) r1[i] = true;
    if (r2) r2[8] = true;
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[row]?.[c]) continue;
        const bit = (allBits[bitIdx] ?? 0) === 1;
        bitIdx += 1;
        const masked = (row + c) % 2 === 0 ? !bit : bit;
        const modRow = modules[row];
        if (modRow) modRow[c] = masked;
      }
    }
    upward = !upward;
  }

  const format = encodeFormatBits(0b01, 0);
  for (let i = 0; i < 6; i++) setFixed(8, i, ((format >> (14 - i)) & 1) === 1);
  setFixed(8, 7, ((format >> 8) & 1) === 1);
  setFixed(8, 8, ((format >> 7) & 1) === 1);
  setFixed(7, 8, ((format >> 6) & 1) === 1);
  for (let i = 0; i < 6; i++) setFixed(5 - i, 8, ((format >> (5 - i)) & 1) === 1);

  for (let i = 0; i < 7; i++) setFixed(size - 1 - i, 8, ((format >> (14 - i)) & 1) === 1);
  for (let i = 0; i < 8; i++) setFixed(8, size - 8 + i, ((format >> (7 - i)) & 1) === 1);

  return { size, modules };
}

export function renderQrSvg(text: string, pixelSize = 160): string {
  const { size, modules } = encodeQrMatrix(text);
  const quiet = 2;
  const total = size + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    const row = modules[r];
    if (!row) continue;
    for (let c = 0; c < size; c++) {
      if (row[c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR code for ${escapeHtml(text)}"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#131b26">${rects.join("")}</g></svg>`;
}
