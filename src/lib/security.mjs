export const MAX_API_BODY_BYTES = 64 * 1024;

export async function readJsonBody(request, maxBytes = MAX_API_BODY_BYTES) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, message: "Request body is too large." };
  }

  if (!request.body) return { ok: true, value: {} };
  const reader = request.body.getReader();
  const chunks = [];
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
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { ok: false, status: 415, message: "Content-Type must be application/json." };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, message: "Request body must be a JSON object." };
    }
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, status: 400, message: "Request body must contain valid JSON." };
  }
}

export function isSameOriginMutation(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function consumeRateLimit(windows, key, limit, windowMs, now = Date.now(), maxKeys = 10_000) {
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
