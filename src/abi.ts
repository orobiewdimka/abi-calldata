export type AbiParameter = {
  name?: string;
  type: string;
  components?: AbiParameter[];
};

export type AbiFunction = {
  type?: string;
  name?: string;
  inputs?: AbiParameter[];
};

export type EncodedCall = {
  signature: string;
  selector: string;
  calldata: string;
};

const MASK = (1n << 64n) - 1n;
const RATE = 136;
const ROTATION = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
];
const ROUND_CONSTANTS = [
  0x0000000000000001n,
  0x0000000000008082n,
  0x800000000000808an,
  0x8000000080008000n,
  0x000000000000808bn,
  0x0000000080000001n,
  0x8000000080008081n,
  0x8000000000008009n,
  0x000000000000008an,
  0x0000000000000088n,
  0x0000000080008009n,
  0x000000008000000an,
  0x000000008000808bn,
  0x800000000000008bn,
  0x8000000000008089n,
  0x8000000000008003n,
  0x8000000000008002n,
  0x8000000000000080n,
  0x000000000000800an,
  0x800000008000000an,
  0x8000000080008081n,
  0x8000000000008080n,
  0x0000000080000001n,
  0x8000000080008008n,
];

function rotl(value: bigint, shift: number): bigint {
  if (shift === 0) return value & MASK;
  const s = BigInt(shift);
  return ((value << s) | (value >> (64n - s))) & MASK;
}

function keccakF(state: bigint[]): void {
  for (let round = 0; round < 24; round++) {
    const c = new Array<bigint>(5).fill(0n);
    for (let x = 0; x < 5; x++) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y++) state[x + 5 * y] ^= d;
    }
    const b = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(state[x + 5 * y], ROTATION[x + 5 * y]);
      }
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        state[x + 5 * y] = b[x + 5 * y] ^ ((~b[((x + 1) % 5) + 5 * y] & MASK) & b[((x + 2) % 5) + 5 * y]);
      }
    }
    state[0] ^= ROUND_CONSTANTS[round];
  }
}

export function keccak256(input: Uint8Array): Uint8Array {
  const blocks = Math.ceil((input.length + 1) / RATE);
  const padded = new Uint8Array(blocks * RATE);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  const state = new Array<bigint>(25).fill(0n);
  for (let offset = 0; offset < padded.length; offset += RATE) {
    for (let i = 0; i < RATE; i++) {
      const lane = i >> 3;
      state[lane] ^= BigInt(padded[offset + i]) << BigInt((i & 7) * 8);
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const lane = i >> 3;
    out[i] = Number((state[lane] >> BigInt((i & 7) * 8)) & 0xffn);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function word(value: bigint): string {
  return (value & ((1n << 256n) - 1n)).toString(16).padStart(64, '0');
}

function padToWord(hex: string, emptyAsWord: boolean): string {
  if (hex.length === 0) return emptyAsWord ? '0'.repeat(64) : '';
  const rem = hex.length % 64;
  return rem === 0 ? hex : hex + '0'.repeat(64 - rem);
}

function stripHex(value: string): string {
  const hex = value.startsWith('0x') ? value.slice(2) : value;
  if (!/^[0-9a-fA-F]*$/.test(hex)) throw new Error(`invalid hex: ${value}`);
  if (hex.length % 2 !== 0) throw new Error('hex data must have an even length');
  return hex.toLowerCase();
}

export function canonicalType(param: AbiParameter): string {
  const type = param.type;
  if (type.startsWith('tuple')) {
    const suffix = type.slice('tuple'.length);
    const inner = (param.components ?? []).map(canonicalType).join(',');
    return `(${inner})${suffix}`;
  }
  return type;
}

export function parseAbiFunction(jsonText: string, name: string): AbiFunction {
  const parsed = JSON.parse(jsonText) as unknown;
  const holder = parsed as { abi?: unknown } | null;
  const list = Array.isArray(parsed) ? parsed : holder?.abi;
  if (!Array.isArray(list)) throw new Error('ABI must be an array or contain an abi array');
  const found = list.find((item): item is AbiFunction => {
    if (typeof item !== 'object' || item === null) return false;
    const entry = item as AbiFunction;
    return (entry.type === undefined || entry.type === 'function') && entry.name === name;
  });
  if (!found) throw new Error(`function not found: ${name}`);
  return found;
}

export function functionSignature(fn: AbiFunction): string {
  return `${fn.name ?? ''}(${(fn.inputs ?? []).map(canonicalType).join(',')})`;
}

function isDynamic(param: AbiParameter): boolean {
  const type = param.type;
  if (type === 'string' || type === 'bytes') return true;
  if (type.endsWith('[]')) return true;
  const fixed = /^(.*)\[(\d+)\]$/.exec(type);
  if (fixed) return isDynamic({ ...param, type: fixed[1] });
  if (type.startsWith('tuple')) return (param.components ?? []).some(isDynamic);
  return false;
}

export function parseArgument(param: AbiParameter, raw: string): unknown {
  const type = param.type;
  if (type === 'bool') return raw === 'true' || raw === '1';
  if (type === 'string') return raw;
  if (type === 'bytes' || /^bytes\d+$/.test(type)) return raw;
  if (/^u?int\d*$/.test(type)) return BigInt(raw);
  if (type === 'address') return raw;
  if (type.endsWith('[]')) {
    const inner = type.slice(0, -2);
    const item = { ...param, type: inner };
    if (raw.startsWith('[')) {
      const values = JSON.parse(raw) as unknown[];
      return values.map((value) => parseArgument(item, String(value)));
    }
    return raw.length === 0 ? [] : raw.split('|').map((value) => parseArgument(item, value));
  }
  return raw;
}

function encodeStatic(param: AbiParameter, value: unknown): string {
  const type = param.type;
  if (/^uint\d*$/.test(type)) return word(BigInt(value as bigint | string | number));
  if (/^int\d*$/.test(type)) return word(BigInt.asUintN(256, BigInt(value as bigint | string | number)));
  if (type === 'address') {
    const hex = stripHex(String(value)).padStart(40, '0');
    if (hex.length > 40) throw new Error('address is longer than 20 bytes');
    return hex.padStart(64, '0');
  }
  if (type === 'bool') return word(value ? 1n : 0n);
  const bytesMatch = /^bytes(\d+)$/.exec(type);
  if (bytesMatch) {
    const size = Number(bytesMatch[1]);
    const hex = stripHex(String(value));
    if (hex.length > size * 2) throw new Error(`bytes${size} value is too long`);
    return padToWord(hex, true);
  }
  if (type.startsWith('tuple')) return encodeTuple(param.components ?? [], value as unknown[]);
  const fixed = /^(.*)\[(\d+)\]$/.exec(type);
  if (fixed) {
    const item = { ...param, type: fixed[1] };
    const values = value as unknown[];
    if (values.length !== Number(fixed[2])) throw new Error('fixed array length mismatch');
    return values.map((entry) => encodeStatic(item, entry)).join('');
  }
  throw new Error(`unsupported static type: ${type}`);
}

function encodeDynamic(param: AbiParameter, value: unknown): string {
  const type = param.type;
  if (type === 'string' || type === 'bytes') {
    const hex = type === 'string'
      ? bytesToHex(new TextEncoder().encode(String(value)))
      : stripHex(String(value));
    return word(BigInt(hex.length / 2)) + padToWord(hex, false);
  }
  if (type.endsWith('[]')) {
    const item = { ...param, type: type.slice(0, -2) };
    const values = value as unknown[];
    const body = encodeTuple(values.map(() => item), values);
    return word(BigInt(values.length)) + body;
  }
  const fixed = /^(.*)\[(\d+)\]$/.exec(type);
  if (fixed) {
    const item = { ...param, type: fixed[1] };
    const values = value as unknown[];
    if (values.length !== Number(fixed[2])) throw new Error('fixed array length mismatch');
    return encodeTuple(values.map(() => item), values);
  }
  if (type.startsWith('tuple')) return encodeTuple(param.components ?? [], value as unknown[]);
  throw new Error(`unsupported dynamic type: ${type}`);
}

function encodeTuple(params: AbiParameter[], values: unknown[]): string {
  if (params.length !== values.length) {
    throw new Error(`expected ${params.length} values, got ${values.length}`);
  }
  const heads: string[] = [];
  const tails: string[] = [];
  let offset = params.length * 32;
  params.forEach((param, index) => {
    const value = values[index];
    if (isDynamic(param)) {
      heads.push(word(BigInt(offset)));
      const tail = encodeDynamic(param, value);
      tails.push(tail);
      offset += tail.length / 2;
    } else {
      heads.push(encodeStatic(param, value));
    }
  });
  return heads.join('') + tails.join('');
}

export function encodeParameters(params: AbiParameter[], values: unknown[]): string {
  return encodeTuple(params, values);
}

export function encodeFunctionCall(fn: AbiFunction, args: unknown[]): EncodedCall {
  const signature = functionSignature(fn);
  const selector = bytesToHex(keccak256(new TextEncoder().encode(signature))).slice(0, 8);
  const encoded = encodeParameters(fn.inputs ?? [], args);
  return { signature, selector: `0x${selector}`, calldata: `0x${selector}${encoded}` };
}
