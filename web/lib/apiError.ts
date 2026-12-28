// API failures use RFC 9457 problem objects at the top level (`detail` is a
// sentence). Older mocks and FastAPI validation errors may still carry a
// string, a list, or a nested `detail` object, so every caller goes through
// here and never renders "[object Object]".
export function apiError(
  body: unknown,
  status: number,
  retryAfter?: string | null,
): string {
  if (status === 429 && retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      const minutes = Math.ceil(seconds / 60);
      return `Too many requests. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
    }
  }
  const obj = body as { detail?: unknown } | null;
  const detail = obj?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item as { msg?: string })?.msg)
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length) return messages.join(". ");
  }
  if (detail && typeof detail === "object") {
    const inner = (detail as { detail?: unknown }).detail;
    if (typeof inner === "string") return inner;
  }
  return `The server could not complete this request (${status}). Try again in a moment.`;
}
