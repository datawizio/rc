import { createPortal } from "react-dom";
import WhatsNewCard from "./components/WhatsNewCard";
import { useWhatsNewNotifications } from "./hooks/useWhatsNewNotifications";

import type { FC } from "react";
import type { WhatsNewNotificationsProps } from "./types";

const WhatsNewNotifications: FC<WhatsNewNotificationsProps> = props => {
  const { renderTo } = props;

  const { selected, handleClose, handlePrimaryClick, handleLearnMoreClick } =
    useWhatsNewNotifications(props);

  if (!selected || typeof document === "undefined") return null;

  return createPortal(
    <WhatsNewCard
      content={selected.content}
      onPrimaryClick={handlePrimaryClick}
      onLearnMoreClick={handleLearnMoreClick}
      onClose={handleClose}
    />,
    renderTo ?? document.body
  );
};

export default WhatsNewNotifications;
