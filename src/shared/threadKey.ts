function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function deriveThreadKey(pageUrl: string, threadTitle?: string): string {
  const normalizedUrl = (() => {
    try {
      const parsed = new URL(pageUrl);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return pageUrl;
    }
  })();
  const normalizedTitle = (threadTitle ?? "").trim().toLowerCase();
  return `th_${fnv1a(`${normalizedUrl}|${normalizedTitle}`)}`;
}

