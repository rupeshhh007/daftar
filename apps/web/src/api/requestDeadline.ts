const REQUEST_TIMEOUT_MS = 30_000;

/** Bound JSON requests, including body reads. Never replay an uncertain mutation. */
export async function withRequestDeadline<T>(perform: (signal: AbortSignal) => Promise<T>, parent?: AbortSignal | null): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let abortParent: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Request timed out. Refresh the current state before retrying."));
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    if (parent) {
      abortParent = () => { reject(new DOMException("Request cancelled", "AbortError")); controller.abort(); };
      if (parent.aborted) abortParent();
      else parent.addEventListener("abort", abortParent, { once: true });
    }
  });
  try {
    if (controller.signal.aborted) return await deadline;
    return await Promise.race([perform(controller.signal), deadline]);
  } finally {
    clearTimeout(timer!);
    if (parent && abortParent) parent.removeEventListener("abort", abortParent);
  }
}
