// Runs under Deno: `deno task test`. Same checks as the Node suite's core cases,
// against the TypeScript source with the import map in deno.json.
import { Hono } from "hono";
import { assertEquals } from "@std/assert";
import {
  commitment, commitmentAccount, encodeAccount, encodePayment, MemoryClaimStore, nanoPay,
  type NanoPayVariables, newOrderId, rawFromXno,
} from "../src/index.ts";

const BURN = "nano_1111111111111111111111111111111111111111111111111111hifc8npp";
const HASH = "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90";
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

Deno.test("commitment vectors match the other ports", () => {
  assertEquals(encodeAccount(new Uint8Array(32)), BURN);
  assertEquals(hex(commitment("order-0001", BURN, "50000000000000000000000000000")),
    "86e75a339b908cc926a478c1a0e5eb5dd6fc612c1d3251eb661faa78135c36cf");
  assertEquals(commitmentAccount("order-0001", BURN, "50000000000000000000000000000"),
    "nano_33q9dassq66es6mcay83n5kypqgpzjikr9bkc9ope9xch1borfphgehj4ozj");
});

Deno.test("402, then one bound payment is served once", async () => {
  const payTo = encodeAccount(new Uint8Array(32).fill(0x22));
  const payer = encodeAccount(new Uint8Array(32).fill(0x11));
  const order = newOrderId();
  const price = rawFromXno("0.001").toString();
  const block = {
    block_account: payer, amount: price, confirmed: "true", subtype: "send",
    local_timestamp: String(Math.floor(Date.now() / 1000) - 60),
    contents: { type: "state", representative: commitmentAccount(order, payTo, price), link_as_account: payTo },
  };
  const nodeFetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    return Response.json(body.hash === HASH ? block : { error: "Block not found" });
  }) as typeof fetch;
  const app = new Hono<{ Variables: NanoPayVariables }>();
  app.use("/paid/*", nanoPay({ payTo, price: "0.001", node: { url: "https://node.example/rpc", fetch: nodeFetch }, claims: new MemoryClaimStore() }));
  app.get("/paid/*", (c) => c.json({ payer: c.get("nanoPayment").payer }));

  const unpaid = await app.request("/paid/report");
  assertEquals(unpaid.status, 402);
  assertEquals((await unpaid.json()).accepts[0].maxAmountRequired, price);

  const headers = { "X-PAYMENT": encodePayment(order, HASH) };
  const paid = await app.request("/paid/report", { headers });
  assertEquals(paid.status, 200);
  assertEquals(paid.headers.get("X-PAYMENT-RESPONSE"), HASH);
  assertEquals((await paid.json()).payer, payer);
  const again = await app.request("/paid/report", { headers });
  assertEquals(again.status, 402);
  await again.body?.cancel();
});
