const ABSOLUTE_URL_REGEXP = /^[a-z][a-z\d+\-.]*:/i;

const getBaseUrl = () => {
  return typeof window !== "undefined"
    ? window.location.href
    : "http://localhost/";
};

/**
 * Returns the trimmed URL if it is safe to render, otherwise null.
 * Allowed: http(s) URLs, protocol-relative URLs and relative paths.
 * Rejected: javascript:, data:, vbscript: and any other scheme.
 */
export const getSafeWhatsNewUrl = (url?: string | null): string | null => {
  if (typeof url !== "string") return null;

  const trimmed = url.trim();
  if (!trimmed) return null;

  if (ABSOLUTE_URL_REGEXP.test(trimmed)) {
    try {
      const { protocol } = new URL(trimmed);
      return protocol === "http:" || protocol === "https:" ? trimmed : null;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith("//")) {
    try {
      const { protocol } = new URL(trimmed, getBaseUrl());
      return protocol === "http:" || protocol === "https:" ? trimmed : null;
    } catch {
      return null;
    }
  }

  return trimmed;
};

export const isSafeWhatsNewUrl = (url?: string | null): boolean => {
  return getSafeWhatsNewUrl(url) !== null;
};

/**
 * Internal link: a path starting with "/" (but not "//"), or an absolute
 * http(s) URL of the same origin.
 */
export const isInternalWhatsNewUrl = (
  url: string,
  origin: string | undefined = typeof window !== "undefined"
    ? window.location.origin
    : undefined
): boolean => {
  const trimmed = url.trim();

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }

  if (!origin) return false;

  try {
    const parsed = new URL(trimmed, getBaseUrl());
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === origin
    );
  } catch {
    return false;
  }
};

/**
 * Converts an internal URL to a path (+ search + hash) suitable for SPA navigation.
 */
export const toWhatsNewNavigationPath = (url: string): string => {
  const trimmed = url.trim();

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, getBaseUrl());
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return trimmed;
  }
};
