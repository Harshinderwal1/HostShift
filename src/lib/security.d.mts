export type JsonBodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: 400 | 413 | 415; message: string };

export type RateWindow = { count: number; startedAt: number };

export declare const MAX_API_BODY_BYTES: number;
export declare function readJsonBody(request: Request, maxBytes?: number): Promise<JsonBodyResult>;
export declare function isSameOriginMutation(request: Request): boolean;
export declare function consumeRateLimit(
  windows: Map<string, RateWindow>,
  key: string,
  limit: number,
  windowMs: number,
  now?: number,
  maxKeys?: number,
): boolean;
