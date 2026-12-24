import type { WhatsNewContext, WhatsNewItem } from "../types";

const CLIENT_PREFIX_REGEXP = /^\/c\/[^/]+(?=\/|$)/;

const normalizePath = (path: string): string => {
  const withoutQuery = path.split(/[?#]/)[0] ?? "";
  const withLeadingSlash = withoutQuery.startsWith("/")
    ? withoutQuery
    : "/" + withoutQuery;
  const withoutClient = withLeadingSlash.replace(CLIENT_PREFIX_REGEXP, "");
  const trimmed = withoutClient.replace(/\/+$/, "");
  return trimmed || "/";
};

const escapeRegExp = (value: string) => {
  return value.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
};

/**
 * Matches a path against a pattern. "*" matches any characters inside one
 * segment, "**" matches any number of segments. The client prefix "/c/:client"
 * is ignored on both sides. The pattern format is an assumption until the
 * backend contract is agreed.
 */
export const matchWhatsNewPath = (
  pathname: string,
  pattern: string
): boolean => {
  const path = normalizePath(pathname);
  const normalizedPattern = normalizePath(pattern);

  if (!normalizedPattern.includes("*")) {
    return path === normalizedPattern;
  }

  const source = normalizedPattern
    .split("/")
    .filter(segment => segment !== "")
    .map(segment => {
      if (segment === "**") return "(?:/.*)?";
      return "/" + segment.split("*").map(escapeRegExp).join("[^/]*");
    })
    .join("")
    .replace(/^\/\(\?:\/\.\*\)\?/, "(?:/.*)?");

  return new RegExp("^" + source + "$").test(path);
};

export const matchesAnyWhatsNewPath = (
  pathname: string,
  patterns?: string[]
): boolean => {
  if (!patterns?.length) return false;
  return patterns.some(pattern => matchWhatsNewPath(pathname, pattern));
};

const parseDate = (value?: string): number | null => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
};

/**
 * Whether the item may be shown in the given context (defensive checks;
 * the backend is expected to filter by service, role, status and dates).
 */
export const isWhatsNewNotificationEligible = (
  item: WhatsNewItem,
  context: WhatsNewContext
): boolean => {
  if (!item || item.status !== "active") return false;

  const rules = item.rules ?? { services: [] };

  if (rules.services?.length && !rules.services.includes(context.service)) {
    return false;
  }

  const now = (context.now ?? new Date()).getTime();
  const startsAt = parseDate(rules.startsAt);
  const endsAt = parseDate(rules.endsAt);

  if (startsAt !== null && now < startsAt) return false;
  if (endsAt !== null && now > endsAt) return false;

  if (rules.roles?.length) {
    const userRoles = context.roles ?? [];
    if (!rules.roles.some(role => userRoles.includes(role))) return false;
  }

  if (matchesAnyWhatsNewPath(context.pathname, rules.excludedPages)) {
    return false;
  }

  if (item.userState?.closed === true || item.userState?.visited === true) {
    return false;
  }

  if (matchesAnyWhatsNewPath(context.pathname, rules.targetPages)) {
    return false;
  }

  return true;
};

const getStartTime = (item: WhatsNewItem): number => {
  return parseDate(item.rules?.startsAt) ?? Number.NEGATIVE_INFINITY;
};

/**
 * Returns the notification to show: one eligible item, the newest by start
 * date. Items without a valid start date are treated as the oldest.
 * Returns null when nothing is eligible.
 */
export const selectWhatsNewNotification = (
  items: WhatsNewItem[] | null | undefined,
  context: WhatsNewContext
): WhatsNewItem | null => {
  if (!items?.length) return null;

  let selected: WhatsNewItem | null = null;

  for (const item of items) {
    if (!isWhatsNewNotificationEligible(item, context)) continue;

    if (!selected || getStartTime(item) > getStartTime(selected)) {
      selected = item;
    }
  }

  return selected;
};
