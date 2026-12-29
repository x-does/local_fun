// Keep the current page playable when browser policy or quota denies storage.
function safeStorage(kind: "localStorage" | "sessionStorage") {
  const fallback = new Map<string, string | null>();
  return {
    getItem(key: string) {
      if (fallback.has(key)) return fallback.get(key) ?? null;
      try {
        return window[kind].getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string) {
      try {
        window[kind].setItem(key, value);
        fallback.delete(key);
      } catch {
        fallback.set(key, value);
      }
    },
    removeItem(key: string) {
      try {
        window[kind].removeItem(key);
        fallback.delete(key);
      } catch {
        fallback.set(key, null);
      }
    },
  };
}
export const localStorage = safeStorage("localStorage");
export const sessionStorage = safeStorage("sessionStorage");
