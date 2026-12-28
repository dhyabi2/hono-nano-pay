import type { MiddlewareHandler } from "hono";
import type { ClaimStore } from "./claims.js";
import { type CheckedPayment, type NodeOptions } from "./verify.js";
export interface NanoPayOptions {
    /** The nano_ account that receives payments. */
    payTo: string;
    /** Price per request in XNO ("0.001"), or a function of the request path. */
    price: string | ((path: string) => string);
    /** Your node's RPC: https, or http to a local/private address. Only block_info is called. */
    node: NodeOptions;
    /** Where used payments are recorded. Share it across every server paid to payTo. */
    claims: ClaimStore;
    description?: string;
    /** Refuse send blocks the node first saw longer ago than this (default 900 s; 0 = off). */
    maxAgeSec?: number;
}
export type NanoPayVariables = {
    nanoPayment: CheckedPayment;
};
/**
 * Charge each request in XNO. Without X-PAYMENT the response is 402 with x402-style
 * requirements (network nano:mainnet, scheme exact, amount in raw). With one, the send
 * block is checked against your node and claimed once before the handler runs.
 */
export declare function nanoPay(opts: NanoPayOptions): MiddlewareHandler<{
    Variables: NanoPayVariables;
}>;
