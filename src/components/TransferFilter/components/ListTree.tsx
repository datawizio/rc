import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tree } from "antd";
import { useTreeData } from "../hooks/useTreeData";
import { ButtonAddAll } from "./ButtonAddAll";

import type { Key, FC, ReactNode } from "react";
import type { DataNode } from "@rc-component/tree-select/es/interface";
import type { EventDataNode } from "@rc-component/tree/es/interface";
import type { ICheckedItem } from "../types";

export interface ListTreeProps {
  filteredItems: DataNode[];
  disabledKeys: string[];
  disableAll: boolean;
  virtual?: boolean;
  enabledKeys: string[];
  checkedKeys: string[];
  expandedKeys: string[];
  loadData: (node: EventDataNode<DataNode>) => Promise<void>;
  onItemSelect: (item: ICheckedItem) => void;
  onItemsSelect: (items: ICheckedItem[], checked: boolean) => void;
  onItemDoubleClick?: (item: { key: string; title?: string }) => void;
  onExpandedKeysChange?: (keys: string[]) => void;
}

export const ListTree: FC<ListTreeProps> = ({
  filteredItems,
  disabledKeys,
  disableAll,
  virtual,
  enabledKeys,
  checkedKeys,
  expandedKeys,
  loadData,
  onItemSelect,
  onItemsSelect,
  onItemDoubleClick,
  onExpandedKeysChange
}) => {
  const [internalExpandedKeys, setInternalExpandedKeys] =
    useState<string[]>(expandedKeys);
  const frameRef = useRef<HTMLDivElement>(null);
  const [virtualHeight, setVirtualHeight] = useState(386);

  useLayoutEffect(() => {
    if (!virtual) return;
    const container = frameRef.current?.parentElement;
    if (!container) return;

    const update = () => {
      const next = container.clientHeight;
      if (next > 0) {
        setVirtualHeight(current => (current === next ? current : next));
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [virtual]);

  const treeData = useTreeData(
    filteredItems,
    disableAll,
    disabledKeys,
    enabledKeys,
    checkedKeys,
    onItemsSelect,
    null,
    {
      getLabelProp: node => node.title as ReactNode,
      simpleMode: true
    }
  );

  const checkedSet = useMemo(() => new Set(checkedKeys), [checkedKeys]);

  const titleRender = (node: any) => {
    const move = () => {
      if (node.disabled || !onItemDoubleClick) return;
      onItemDoubleClick({
        key: node.key,
        title: node.sourceTitle
      });
    };

    return (
      <>
        <span
          onDoubleClick={event => {
            event.preventDefault();
            event.stopPropagation();
            move();
          }}
        >
          {node.sourceTitle}
        </span>
        <ButtonAddAll
          node={node}
          selected={checkedSet}
          onClick={onItemsSelect}
        />
      </>
    );
  };

  const handleExpand = (expanded: Key[]) => {
    const keys = expanded as string[];
    setInternalExpandedKeys(keys);
    onExpandedKeysChange?.(keys);
  };

  const handleCheck = (
    _: unknown,
    { node }: { node: EventDataNode<DataNode> }
  ) => {
    onItemSelect({ key: node.key as string, title: node.sourceTitle });
  };

  const handleSelect = (
    _: unknown,
    { node }: { node: EventDataNode<DataNode> }
  ) => {
    handleCheck(_, { node });
  };

  useEffect(() => {
    setInternalExpandedKeys(expandedKeys);
  }, [expandedKeys]);

  return (
    <div ref={frameRef} className={virtual ? "dw-transfer-tree" : undefined}>
      <Tree
        blockNode
        checkable
        checkStrictly
        expandAction={false}
        expandedKeys={internalExpandedKeys}
        checkedKeys={checkedKeys}
        selectedKeys={[]}
        treeData={treeData}
        loadData={loadData}
        loadedKeys={[]}
        height={virtual ? virtualHeight : undefined}
        titleRender={titleRender}
        onExpand={handleExpand}
        onCheck={handleCheck}
        onSelect={handleSelect}
      />
    </div>
  );
};
