import clsx from "clsx";
import { CloseOutlined } from "@ant-design/icons";
import Button from "@/components/Button";
import { WHATS_NEW_ROOT_CLASS } from "../../constants";
import { getSafeWhatsNewUrl } from "../../utils/links";

import type { FC } from "react";
import type { WhatsNewNotificationProps } from "../../types";

import "../../index.less";

const WhatsNewCard: FC<WhatsNewNotificationProps> = ({
  content,
  onPrimaryClick,
  onLearnMoreClick,
  onClose,
  className
}) => {
  const {
    tag,
    title,
    description,
    primaryButtonText,
    primaryUrl,
    learnMoreEnabled,
    learnMoreText,
    learnMoreUrl
  } = content;

  const safePrimaryUrl = getSafeWhatsNewUrl(primaryUrl);
  const safeLearnMoreUrl = getSafeWhatsNewUrl(learnMoreUrl);

  const showPrimary = Boolean(safePrimaryUrl && primaryButtonText);
  const showLearnMore =
    learnMoreEnabled !== false && Boolean(safeLearnMoreUrl && learnMoreText);

  return (
    <div className={clsx(WHATS_NEW_ROOT_CLASS, className)}>
      {tag ? <span className="whats-new-notification__tag">{tag}</span> : null}

      <button
        type="button"
        className="whats-new-notification__close"
        onClick={onClose}
      >
        <CloseOutlined aria-label={undefined} />
      </button>

      <div className="whats-new-notification__title">{title}</div>

      {description ? (
        <p className="whats-new-notification__description">{description}</p>
      ) : null}

      {showPrimary || showLearnMore ? (
        <div className="whats-new-notification__actions">
          {showPrimary ? (
            <Button
              type="primary"
              href={safePrimaryUrl ?? undefined}
              className="whats-new-notification__primary"
              onClick={onPrimaryClick}
            >
              {primaryButtonText}
            </Button>
          ) : null}

          {showLearnMore ? (
            <a
              href={safeLearnMoreUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="whats-new-notification__learn-more"
              onClick={onLearnMoreClick}
            >
              {learnMoreText}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default WhatsNewCard;
