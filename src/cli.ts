import { readFileSync } from 'node:fs';
import { encodeFunctionCall, parseAbiFunction, parseArgument } from './abi.ts';

function usage(): never {
  console.error('usage: abienc <abi.json> <function> --args <csv> [--jsonl]');
  process.exit(2);
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.length < 2) usage();
  const abiPath = argv[0];
  const fnName = argv[1];
  let argsRaw = '';
  let jsonl = false;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--args') {
      argsRaw = argv[++i] ?? '';
    } else if (argv[i] === '--jsonl') {
      jsonl = true;
    } else {
      console.error(`unknown option: ${argv[i]}`);
      process.exit(2);
    }
  }
  try {
    const fn = parseAbiFunction(readFileSync(abiPath, 'utf8'), fnName);
    const inputs = fn.inputs ?? [];
    const rawArgs = argsRaw.length === 0 ? [] : argsRaw.split(',');
    if (rawArgs.length !== inputs.length) {
      throw new Error(`expected ${inputs.length} args, got ${rawArgs.length}`);
    }
    const values = inputs.map((param, index) => parseArgument(param, rawArgs[index]));
    const encoded = encodeFunctionCall(fn, values);
    if (jsonl) console.log(JSON.stringify(encoded));
    else console.log(encoded.calldata);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`abienc: ${message}`);
    process.exit(1);
  }
}

main();
