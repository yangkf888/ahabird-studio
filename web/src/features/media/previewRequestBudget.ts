// The server owns request limits. Pause on a real 429 and briefly space out
// speculative, offscreen work so a pan or manual refresh can move to the front.
export function createPreviewRequestBudget(now = Date.now) {
  let blockedUntil = 0;
  let automaticBlockedUntil = 0;
  let nextBackground = 0;
  return {
    take(priority: "background" | "visible" | "interactive") {
      const time = now();
      const available = Math.max(blockedUntil, priority === "interactive" ? 0 : automaticBlockedUntil,
        priority === "background" ? nextBackground : 0);
      if (time < available) return available - time;
      if (priority === "background") nextBackground = time + 80;
      return 0;
    },
    backoff(cause: unknown) {
      if (!cause || typeof cause !== "object" || !("status" in cause) || cause.status !== 429) return false;
      const seconds = "retryAfterSeconds" in cause ? cause.retryAfterSeconds : null;
      if (typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds > 0) {
        blockedUntil = Math.max(blockedUntil, now() + seconds * 1000 + 250);
      } else {
        // Without a server deadline, pause automation but keep manual recovery usable.
        automaticBlockedUntil = Math.max(automaticBlockedUntil, now() + 60000);
      }
      return true;
    }
  };
}
