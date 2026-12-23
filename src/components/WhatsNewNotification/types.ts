import type { MouseEvent } from "react";

export type WhatsNewStatus = "active" | "disabled";

export interface WhatsNewContent {
  /** Type tag. The tag is not rendered when empty. */
  tag?: string;
  title: string;
  description?: string;
  primaryButtonText: string;
  /** Internal path or absolute URL. */
  primaryUrl: string;
  /** Whether to show "learn more". Defaults to true when learnMoreUrl is set. */
  learnMoreEnabled?: boolean;
  learnMoreText?: string;
  /** Tutorial URL, opened in a new tab. */
  learnMoreUrl?: string;
}

export interface WhatsNewRules {
  services: string[];
  excludedPages?: string[];
  /** Empty or missing means "all roles". */
  roles?: string[];
  /** ISO date. */
  startsAt?: string;
  /** ISO date. */
  endsAt?: string;
  /** Path patterns of the update section (for "already visited"). */
  targetPages?: string[];
}

export interface WhatsNewUserState {
  closed?: boolean;
  visited?: boolean;
}

export interface WhatsNewItem {
  id: string;
  status: WhatsNewStatus;
  content: WhatsNewContent;
  rules: WhatsNewRules;
  userState?: WhatsNewUserState;
}

export interface WhatsNewContext {
  service: string;
  /** Current path without the client prefix. */
  pathname: string;
  roles?: string[];
  /** Overrides the current time (manual checks). Defaults to new Date(). */
  now?: Date;
}

export interface WhatsNewNotificationProps {
  content: WhatsNewContent;
  onPrimaryClick?: (event: MouseEvent<HTMLElement>) => void;
  onLearnMoreClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onClose?: () => void;
  /** Only for service-level needs, without changing the look. */
  className?: string;
}

export interface WhatsNewNotificationsProps {
  items: WhatsNewItem[];
  context: WhatsNewContext;
  /** SPA navigation for internal links (e.g. react-router navigate). */
  navigate?: (url: string) => void;
  onClose?: (item: WhatsNewItem) => void;
  onPrimaryOpen?: (item: WhatsNewItem) => void;
  onVisited?: (item: WhatsNewItem) => void;
  onLearnMore?: (item: WhatsNewItem) => void;
  /** Hides the card (public dashboard, demo mode, tour). */
  hidden?: boolean;
  /** Defaults to document.body. */
  renderTo?: Element;
}
