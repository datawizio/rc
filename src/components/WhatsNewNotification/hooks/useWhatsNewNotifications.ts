import { useCallback, useEffect, useState } from "react";
import {
  isWhatsNewNotificationEligible,
  matchesAnyWhatsNewPath,
  selectWhatsNewNotification
} from "../utils/selectNotification";
import {
  isInternalWhatsNewUrl,
  toWhatsNewNavigationPath
} from "../utils/links";

import type { MouseEvent } from "react";
import type { WhatsNewNotificationsProps } from "../types";

type HookProps = Pick<
  WhatsNewNotificationsProps,
  | "items"
  | "context"
  | "navigate"
  | "onClose"
  | "onPrimaryOpen"
  | "onVisited"
  | "onLearnMore"
  | "hidden"
>;

const addId = (ids: string[], id: string) => {
  return ids.includes(id) ? ids : [...ids, id];
};

const isPlainLeftClick = (event: MouseEvent<HTMLElement>) => {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
};

/**
 * Selects the notification to show and handles close, navigation and visit
 * events. Nothing is persisted here: the service decides where to store state.
 */
export const useWhatsNewNotifications = ({
  items,
  context,
  navigate,
  onClose,
  onPrimaryOpen,
  onVisited,
  onLearnMore,
  hidden = false
}: HookProps) => {
  // Optimistic local state for the current session only.
  const [closedIds, setClosedIds] = useState<string[]>([]);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);

  const { pathname } = context;

  // The user opened the update section another way (menu, direct link).
  useEffect(() => {
    const newlyVisited = (items ?? []).filter(item => {
      const targetPages = item.rules?.targetPages;
      if (!targetPages?.length) return false;
      if (!matchesAnyWhatsNewPath(pathname, targetPages)) return false;

      // Only for notifications that would otherwise be shown to this user.
      return isWhatsNewNotificationEligible(
        { ...item, rules: { ...item.rules, targetPages: [] } },
        context
      );
    });

    const fresh = newlyVisited.filter(item => !visitedIds.includes(item.id));
    if (!fresh.length) return;

    setVisitedIds(ids => fresh.reduce((acc, item) => addId(acc, item.id), ids));
    fresh.forEach(item => onVisited?.(item));
  }, [items, context, pathname, visitedIds, onVisited]);

  const available = (items ?? []).filter(
    item => !closedIds.includes(item.id) && !visitedIds.includes(item.id)
  );

  const selected = hidden
    ? null
    : selectWhatsNewNotification(available, context);

  const handleClose = useCallback(() => {
    if (!selected) return;
    setClosedIds(ids => addId(ids, selected.id));
    onClose?.(selected);
  }, [selected, onClose]);

  const handlePrimaryClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (!selected) return;

      // Whether this marks the notification as viewed is not decided yet
      // (waiting for backend agreement), so the card is not hidden here.
      onPrimaryOpen?.(selected);

      const url = selected.content.primaryUrl;

      if (
        navigate &&
        isPlainLeftClick(event) &&
        !event.defaultPrevented &&
        isInternalWhatsNewUrl(url)
      ) {
        event.preventDefault();
        navigate(toWhatsNewNavigationPath(url));
      }
    },
    [selected, onPrimaryOpen, navigate]
  );

  const handleLearnMoreClick = useCallback(() => {
    if (!selected) return;
    onLearnMore?.(selected);
  }, [selected, onLearnMore]);

  return {
    selected,
    handleClose,
    handlePrimaryClick,
    handleLearnMoreClick
  };
};
