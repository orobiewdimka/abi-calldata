# abi-calldata

Encode Ethereum function calldata from a JSON ABI and comma-separated arguments. The encoder uses a small built-in Keccak-256 implementation, so it runs with Node 22 and no npm dependencies.

```sh
node --experimental-strip-types src/cli.ts erc20.json transfer --args 0xabc,100
```

Run the tests with:

```sh
node --experimental-strip-types --test tests/*.test.ts
```
