# hono-nano-pay

Charge per request in **Nano (XNO)** with [Hono](https://hono.dev). Payments go straight to your own account, and **your own node** checks them. There is no processor and no key on the server, and each payment is accepted once. It runs anywhere Hono runs: Workers, Deno, Bun and Node.

A request without payment gets a **402** with x402-style requirements: `network: "nano:mainnet"`, `scheme: "exact"`, `payTo`, and `maxAmountRequired` in raw (1 XNO = 10^30 raw).

```ts
import { Hono } from "hono";
import { nanoPay, MemoryClaimStore, type NanoPayVariables } from "hono-nano-pay";

const app = new Hono<{ Variables: NanoPayVariables }>();

app.use("/api/*", nanoPay({
  payTo: "nano_1yourshop...",
  price: "0.001",                                  // XNO per request, or (path) => price
  node: { url: "http://127.0.0.1:7076" },          // https, or http to a local/private address
  claims: new MemoryClaimStore(),                  // use a shared store in production
}));

app.get("/api/report", (c) => c.json({ paidBy: c.get("nanoPayment").payer }));
```

## Install

Node and Bun:

```
npm install github:dhyabi2/hono-nano-pay
```

Deno: import the source of a tag, and map `hono` and `@noble/hashes` in your `deno.json`:

```json
{
  "imports": {
    "hono": "jsr:@hono/hono@^4",
    "hono/": "jsr:/@hono/hono@^4/",
    "@noble/hashes/": "npm:/@noble/hashes@^1.8.0/",
    "hono-nano-pay": "https://raw.githubusercontent.com/dhyabi2/hono-nano-pay/v0.2.0/src/index.ts"
  }
}
```

Then `import { nanoPay, MemoryClaimStore } from "hono-nano-pay";` works as above. `deno task test` runs the Deno suite in this repository.

## Paying

1. Make a random order id: `newOrderId()`.
2. From your wallet, send **exactly** `maxAmountRequired` raw to `payTo`. On that send block, set the representative to `commitmentAccount(orderId, payTo, maxAmountRequired)`.
3. Once the block is confirmed, repeat the request with `X-PAYMENT: encodePayment(orderId, blockHash)`.

Only the block hash is on the ledger, and the order id stays secret until the payer presents it. So someone who sees the block on chain cannot spend it first. This binding (`xno-binding/v1/rep`) is the same one [go-micro-x402-nano](https://github.com/dhyabi2/go-micro-x402-nano) uses.

The middleware calls only `block_info` and checks that the block is:

- a confirmed `send` state block;
- to `payTo`;
- for exactly the price;
- carrying the commitment for that order id;
- seen within `maxAgeSec` (900 s by default).

The block and order id are then claimed in the `ClaimStore` before your handler runs. The response carries `X-PAYMENT-RESPONSE: <block hash>`.

| Outcome | Status |
|---|---|
| No payment, or a refused payment | 402 with requirements and a reason |
| Payment already used | 402 |
| Node unreachable | 503. Nothing is consumed, so retry with the same payment |

## Claim stores

`MemoryClaimStore` forgets everything on restart, and every instance has its own. In production, implement `ClaimStore` on a shared atomic store such as Workers KV, D1, Durable Objects or Redis. Of two concurrent `claim()` calls for one block, exactly one must return `true`. Use one store per receiving account across all your servers.

## Limits

- The payment is consumed before your handler runs, as in x402 settle-then-serve. If your handler fails, the payer has paid.
- Paying changes the sender account's representative until its next block, so pay from a dedicated spending account.
- Sends are final. Refund by sending XNO back.

## Tests

```
npm test          # Node, vitest
deno task test    # Deno, against the TypeScript source
```

The tests cover:

- address encoding against the burn and genesis accounts;
- commitment vectors shared with the Go package;
- the 402 body;
- single use on any path;
- every refusal: destination, over- and underpayment, someone else's block, an unbound representative, unconfirmed, not a send, too old;
- node failure;
- configuration checks.

## License

MIT
