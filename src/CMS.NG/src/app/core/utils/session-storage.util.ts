export function readSession<T>(key: string, fallback: T): T {
  try {
    const json = sessionStorage.getItem(key);
    return json ? (JSON.parse(json) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeSession(key: string, value: unknown): void {
  sessionStorage.setItem(key, JSON.stringify(value));
}
