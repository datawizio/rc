import { InfoCircleOutlined, SyncOutlined } from "@ant-design/icons";
import { Button, Tooltip } from "antd";
import i18n from "i18next";

import type { FC, MouseEvent } from "react";

interface AutoUpdateBarProps {
  elements: string;
  offCount: number;
  onCount: number;
  searchNote: boolean;
  onEnable: () => void;
  onDisable: () => void;
}

const translate = (key: string, defaultValue: string, options?: object) =>
  i18n.t(key, { defaultValue, ...options });

export const AutoUpdateBar: FC<AutoUpdateBarProps> = ({
  elements,
  offCount,
  onCount,
  searchNote,
  onEnable,
  onDisable
}) => {
  const mixed = offCount > 0 && onCount > 0;
  const allOn = onCount > 0 && offCount === 0;
  const checked = allOn ? "true" : mixed ? "mixed" : "false";

  const onClick = () => {
    if (offCount > 0) onEnable();
    else onDisable();
  };

  const stop = (event: MouseEvent) => {
    event.stopPropagation();
  };

  return (
    <div className="dw-auto-update">
      <Button
        type="text"
        htmlType="button"
        className="dw-auto-update-toggle"
        role="checkbox"
        aria-checked={checked}
        onClick={onClick}
      >
        <span className="dw-auto-update-copy">
          <span>
            {translate(
              "AUTO_UPDATE_GROUPS_LABEL",
              "Automatically add new {{elements}} in the selected groups",
              { elements }
            )}
          </span>
          <Tooltip
            title={translate(
              "AUTO_UPDATE_GROUPS_HINT",
              "All new {{elements}} in the selected groups will be added to the dashboard automatically",
              { elements }
            )}
          >
            <span
              className="dw-auto-update-info"
              onClick={stop}
              onMouseDown={stop}
            >
              <InfoCircleOutlined />
            </span>
          </Tooltip>
        </span>
        <span className={`dw-auto-update-box is-${checked}`} aria-hidden>
          {allOn && <span className="dw-auto-update-check" />}
          {mixed && <span className="dw-auto-update-mixed" />}
        </span>
      </Button>
      {searchNote && (
        <div className="dw-auto-update-note">
          {translate(
            "AUTO_UPDATE_SEARCH_NOTE",
            "Based on the current search"
          )}
        </div>
      )}
    </div>
  );
};

interface GroupTagProps {
  label: string;
  enabled: boolean;
  onToggle: () => void;
}

export const GroupTag: FC<GroupTagProps> = ({ label, enabled, onToggle }) => {
  const stop = (event: MouseEvent) => {
    event.stopPropagation();
  };

  return (
    <button
      type="button"
      className={`dw-group-tag${enabled ? " is-on" : ""}`}
      aria-pressed={enabled}
      title={
        enabled
          ? translate(
              "AUTO_UPDATE_GROUP_OFF",
              "Turn off auto-update for this group"
            )
          : translate(
              "AUTO_UPDATE_GROUP_ON",
              "Turn on auto-update for this group"
            )
      }
      onMouseDown={stop}
      onClick={event => {
        stop(event);
        onToggle();
      }}
    >
      <span className="dw-group-tag-icon" aria-hidden>
        <SyncOutlined />
      </span>
      <span className="dw-group-tag-label">
        <span className="dw-group-tag-label-text">{label}</span>
      </span>
    </button>
  );
};
