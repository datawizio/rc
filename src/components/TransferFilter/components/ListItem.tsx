import { SyncOutlined } from "@ant-design/icons";
import clsx from "clsx";
import React from "react";
import Checkbox from "@/components/Checkbox";
import { GroupTag } from "./AutoUpdateBar";

import type { MouseEvent } from "react";
import type { GroupRowTag } from "../grouping";
import type { TransferFilterItem } from "../types";

export interface ListItemProps {
  item: TransferFilterItem;
  prefixCls: string;
  checked?: boolean;
  disabled?: boolean;
  marker?: boolean;
  tag?: GroupRowTag | null;
  onClick: (item: TransferFilterItem) => void;
  onDoubleClick?: (item: TransferFilterItem) => void;
  onToggleGroup?: (id: string) => void;
}

const ListItem: React.FC<ListItemProps> = ({
  item,
  checked,
  disabled,
  marker,
  tag,
  prefixCls,
  onClick,
  onDoubleClick,
  onToggleGroup
}) => {
  const inactive = disabled || item.disabled;
  const className = clsx({
    [`${prefixCls}-content-item`]: true,
    [`${prefixCls}-content-item-disabled`]: inactive,
    [`${prefixCls}-content-item-checked`]: checked
  });

  const handleDoubleClick = (event: MouseEvent<HTMLLIElement>) => {
    if (inactive || !onDoubleClick) return;
    event.preventDefault();
    onDoubleClick(item);
  };

  return (
    <li
      className={className}
      title={item.title}
      onClick={inactive ? undefined : () => onClick(item)}
      onDoubleClick={handleDoubleClick}
    >
      <Checkbox checked={checked} disabled={inactive} />
      {marker && <SyncOutlined className="dw-group-marker" />}
      <span className={`${prefixCls}-content-item-text`}>{item.title}</span>
      {tag && onToggleGroup && (
        <GroupTag
          label={tag.label}
          enabled={tag.enabled}
          onToggle={() => onToggleGroup(tag.id)}
        />
      )}
    </li>
  );
};

export default React.memo(ListItem);
