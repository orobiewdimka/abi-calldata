import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeFunctionCall,
  encodeParameters,
  parseAbiFunction,
  parseArgument,
} from '../src/abi.ts';

const erc20Abi = JSON.stringify([
  {
    type: 'function',
    name: 'transfer',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
]);

test('encodes ERC-20 transfer calldata', () => {
  const fn = parseAbiFunction(erc20Abi, 'transfer');
  const result = encodeFunctionCall(fn, ['0x0000000000000000000000000000000000000abc', 100n]);
  assert.equal(result.signature, 'transfer(address,uint256)');
  assert.equal(result.selector, '0xa9059cbb');
  assert.equal(result.calldata.length, 2 + 8 + 128);
  assert.ok(result.calldata.endsWith('0000000000000000000000000000000000000000000000000000000000000064'));
});

test('encodes dynamic string offset and payload', () => {
  const encoded = encodeParameters([{ type: 'string' }], ['hello']);
  assert.ok(encoded.startsWith('0'.repeat(62) + '20'));
  assert.ok(encoded.includes('0'.repeat(62) + '05'));
  assert.ok(encoded.includes('68656c6c6f'));
});

test('parses uint and bool arguments', () => {
  assert.equal(parseArgument({ type: 'uint256' }, '42'), 42n);
  assert.equal(parseArgument({ type: 'bool' }, 'true'), true);
  assert.equal(parseArgument({ type: 'bool' }, '0'), false);
});

test('encodes negative int256', () => {
  assert.equal(encodeParameters([{ type: 'int256' }], [-1n]), 'f'.repeat(64));
});

test('rejects missing arguments', () => {
  assert.throws(() => encodeParameters([{ type: 'uint256' }], []), /expected 1 values, got 0/);
});
