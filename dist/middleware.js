import { ASSET, BINDING, canonicalAccount, NETWORK, rawFromXno, SCHEME } from "./nano.js";
import { checkNodeUrl, checkPayment, NodeUnavailable, PaymentRefused } from "./verify.js";
function decodePayment(header) {
    try {
        const p = JSON.parse(atob(header.trim().replace(/-/g, "+").replace(/_/g, "/")));
        if (p?.scheme !== SCHEME || p?.network !== NETWORK || typeof p.payload !== "object")
            return null;
        return p.payload;
    }
    catch {
        return null;
    }
}
/**
 * Charge each request in XNO. Without X-PAYMENT the response is 402 with x402-style
 * requirements (network nano:mainnet, scheme exact, amount in raw). With one, the send
 * block is checked against your node and claimed once before the handler runs.
 */
export function nanoPay(opts) {
    const payTo = canonicalAccount(opts.payTo);
    if (!payTo)
        throw new Error("nanoPay: payTo is not a valid Nano account");
    checkNodeUrl(opts.node.url);
    if (!opts.claims)
        throw new Error("nanoPay: a claim store is required");
    const priceFor = typeof opts.price === "function" ? opts.price : () => opts.price;
    return async (c, next) => {
        const path = new URL(c.req.url).pathname;
        const priceRaw = rawFromXno(priceFor(path));
        const requirements = {
            scheme: SCHEME,
            network: NETWORK,
            maxAmountRequired: priceRaw.toString(),
            resource: path,
            description: opts.description ?? "",
            mimeType: "application/json",
            payTo,
            asset: ASSET,
            maxTimeoutSeconds: 60,
            extra: { binding: BINDING },
        };
        const challenge = (error) => c.json({ x402Version: 1, accepts: [requirements], error }, 402);
        const header = c.req.header("X-PAYMENT") ?? c.req.header("PAYMENT-SIGNATURE");
        if (!header)
            return challenge("payment required");
        const payload = decodePayment(header);
        if (!payload)
            return challenge("payment is not a nano:mainnet exact payment");
        let paid;
        try {
            paid = await checkPayment(opts.node, {
                orderId: payload.orderId,
                blockHash: payload.block,
                payTo,
                priceRaw,
                maxAgeSec: opts.maxAgeSec,
            });
        }
        catch (e) {
            if (e instanceof PaymentRefused)
                return challenge(e.message);
            if (e instanceof NodeUnavailable)
                return c.json({ error: "payment check unavailable, retry with the same payment" }, 503);
            throw e;
        }
        if (!(await opts.claims.claim(paid.blockHash, paid.orderId)))
            return challenge("payment already used");
        c.set("nanoPayment", paid);
        c.header("X-PAYMENT-RESPONSE", paid.blockHash);
        await next();
    };
}
