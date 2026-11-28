export const MAX_API_BODY_BYTES = 64 * 1024;

export type JsonBodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: 400 | 413 | 415; message: string };

export async function readJsonBody(request: Request, maxBytes = MAX_API_BODY_BYTES): Promise<JsonBodyResult> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, message: "Request body is too large." };
  }

  if (!request.body) return { ok: true, value: {} };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, message: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, message: "Request body could not be read." };
  }

  if (!total) return { ok: true, value: {} };
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return { ok: false, status: 415, message: "Content-Type must be application/json." };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, message: "Request body must be a JSON object." };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, message: "Request body must contain valid JSON." };
  }
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export type RateWindow = { count: number; startedAt: number };

export function consumeRateLimit(
  windows: Map<string, RateWindow>,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
  maxKeys = 10_000,
): boolean {
  for (const [storedKey, window] of windows) {
    if (now - window.startedAt >= windowMs) windows.delete(storedKey);
  }
  let current = windows.get(key);
  if (!current || now - current.startedAt >= windowMs) {
    current = { count: 0, startedAt: now };
    windows.set(key, current);
  }
  current.count += 1;
  windows.delete(key);
  windows.set(key, current);
  while (windows.size > maxKeys) {
    const oldestKey = windows.keys().next().value;
    if (oldestKey === undefined) break;
    windows.delete(oldestKey);
  }
  return current.count <= limit;
}
