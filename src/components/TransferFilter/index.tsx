import List from "./components/List";
import Operation from "./components/Operation";
import {
  computeVisibleGroups,
  isLevelGroupId,
  normalizeCatalogItems,
  packValue,
  parentOfGroupId,
  readSelection,
  reconcileSelection,
  registrationsForMove,
  sameSelection,
  selectionAfterAdd,
  selectionAfterRemove,
  TransferCatalog,
  withGroupsEnabled
} from "./grouping";
import { getAllItems } from "./helper";
import { parseValue, useTransfer } from "./hooks/useTransfer";
import { useConfig } from "@/hooks";
import { notification } from "@/utils/staticAppFunctions";
import { InfoCircleOutlined } from "@ant-design/icons";

import { useEffect, useMemo, useRef, useState } from "react";

import type { FC } from "react";
import type { AutoUpdateGroup } from "./types";
import type {
  ICheckedItem,
  TransferFilterItem,
  TransferFilterLoadDataParams,
  TransferFilterProps,
  TransferFilterValue
} from "./types";

import "./index.less";

const prefixCls = "ant-transfer";

interface MovePatch {
  direction?: "add" | "remove" | "clear";
  keys?: Array<string | number>;
  items?: ICheckedItem[];
  moveAll?: boolean;
  groups?: AutoUpdateGroup[];
  resetChecks?: boolean;
}

const withoutAutoUpdate = (
  value: TransferFilterValue
): TransferFilterValue => ({
  include: value.include,
  exclude: value.exclude
});

const TransferFilter: FC<TransferFilterProps> = ({
  local,
  operationDisabled,
  pagination,
  sourceActions,
  sourceFilters,
  sourceTitle,
  targetTitle,
  targetFilters,
  targetActions,
  type,
  tooltips,
  value,
  onChange,
  loadData,
  loadDataByIds,
  disableRoots,
  virtual,
  grouping: groupingProp,
  moveOnDoubleClick,
  groupElements
}) => {
  const { t } = useConfig();
  const grouping = !!groupingProp && type === "tree";

  const [
    {
      internalValue,
      sourceValue,
      targetValue,
      sourceChecked,
      sourceCheckedObj,
      targetChecked
    },
    dispatch
  ] = useTransfer(value);

  const targetListRef = useRef<List>(null);
  const sourceListRef = useRef<List>(null);
  const catalogRef = useRef(new TransferCatalog());
  const selectionRef = useRef(value);
  const queueRef = useRef(Promise.resolve());
  const aliveRef = useRef(true);
  const [catalogVersion, setCatalogVersion] = useState(0);

  const levelLabel = (level: string) => t("LEVEL_N", { level });

  const visibleGroups = useMemo(() => {
    if (!grouping) return [];
    const selected = new Set(
      (internalValue.include ?? []).map(key => String(key))
    );
    return computeVisibleGroups(
      internalValue.autoUpdate?.groups ?? [],
      selected,
      catalogRef.current,
      levelLabel
    );
    // catalogVersion republishes the catalog after an in-place ingest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grouping, internalValue, catalogVersion, t]);

  const enqueue = (task: () => Promise<void> | void) => {
    queueRef.current = queueRef.current
      .then(async () => {
        if (!aliveRef.current) return;
        await task();
      })
      .catch(() => undefined);
  };

  const publish = (
    next: TransferFilterValue,
    change: {
      added?: TransferFilterItem[];
      removed?: string[];
      resetChecks?: boolean;
    }
  ) => {
    if (!aliveRef.current) return;
    selectionRef.current = next;
    onChange?.(next);
    if (change.removed?.length)
      targetListRef.current?.removeItems(change.removed);
    if (change.added?.length) targetListRef.current?.upsertItems(change.added);
    dispatch({
      type: "setState",
      payload: {
        internalValue: next,
        ...(change.resetChecks
          ? { sourceChecked: [], sourceCheckedObj: {}, targetChecked: [] }
          : {}),
        ...parseValue(next)
      }
    });
  };

  const itemsFor = (keys: Array<string | number>, moved?: ICheckedItem[]) => {
    const known = new Map((moved ?? []).map(item => [String(item.key), item]));
    return keys.map(key => {
      const hit = known.get(String(key));
      if (hit) {
        return {
          key: hit.key,
          title: hit.title,
          id: hit.key
        } as TransferFilterItem;
      }
      const node = catalogRef.current.node(String(key));
      const raw = node?.rawKey ?? key;
      return {
        key: raw,
        title: node?.title ?? String(key),
        id: raw,
        pId: node?.parentId
      } as TransferFilterItem;
    });
  };

  const lookupId = (id: string | number): string | number => {
    const raw = typeof id === "string" ? catalogRef.current.raw(id) : id;
    return typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
  };

  const ensureTitles = async (parentIds: string[]) => {
    const missing = [...new Set(parentIds)].filter(id => {
      const title = catalogRef.current.title(id);
      return !title || title === id;
    });
    if (!missing.length || !loadDataByIds) return;
    const { data } = await loadDataByIds({
      ids: missing.map(id => lookupId(id))
    });
    catalogRef.current.ingest(normalizeCatalogItems(data ?? [], false), null);
  };

  const selectedLevel = () => sourceListRef.current?.state?.filters?.level || 1;

  const applyReconcile = async (patch: MovePatch) => {
    if (!aliveRef.current) return;
    const current = selectionRef.current;

    if (patch.direction === "clear") {
      publish({ include: null, exclude: [] }, { resetChecks: true });
      if (aliveRef.current) setCatalogVersion(version => version + 1);
      return;
    }

    if (
      patch.direction == null &&
      Array.isArray(current.include) &&
      current.include.length === 0
    ) {
      return;
    }

    let base = readSelection(current);
    if (patch.groups) base = { ...base, groups: patch.groups };
    if (patch.direction === "add" && patch.keys) {
      base = {
        ...base,
        ...selectionAfterAdd(base.include, base.exclude, patch.keys)
      };
    }
    if (patch.direction === "remove" && patch.keys) {
      base = {
        ...base,
        ...selectionAfterRemove(base.include, base.exclude, patch.keys)
      };
    }

    let registrations: Array<{ id: string; label: string }> = [];
    if (patch.direction === "add" || patch.direction === "remove") {
      const nextKeys = new Set((base.include ?? []).map(key => String(key)));
      const parents = catalogRef.current.completedParentIds(nextKeys);
      const knownParents = base.groups
        .filter(group => group.id.startsWith("parent:"))
        .map(group => parentOfGroupId(group.id));
      try {
        await ensureTitles(parents.concat(knownParents));
      } catch {
        // A missing title must not cancel the move. An unnamed group stays hidden.
      }
      if (!aliveRef.current) return;
      if (patch.direction === "add") {
        registrations = registrationsForMove(
          catalogRef.current,
          selectedLevel(),
          nextKeys,
          !!patch.moveAll,
          levelLabel
        );
      }
    }

    const next = reconcileSelection({
      include: base.include,
      exclude: base.exclude,
      groups: base.groups,
      removedKeys: patch.direction === "remove" ? (patch.keys ?? []) : [],
      registrations,
      catalog: catalogRef.current,
      levelLabel
    });

    if (!sameSelection(next, current)) {
      if (!aliveRef.current) return;
      const previous = new Set((current.include ?? []).map(key => String(key)));
      const nextInclude = next.include ?? [];
      const added = nextInclude.filter(key => !previous.has(String(key)));
      const removed = (current.include ?? [])
        .filter(key => !nextInclude.some(item => String(item) === String(key)))
        .map(key => String(key));
      publish(packValue(next), {
        added: itemsFor(added, patch.items),
        removed,
        resetChecks: patch.resetChecks
      });
    }

    if (!aliveRef.current) return;
    setCatalogVersion(version => version + 1);
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadGroupCatalog = async (groups: AutoUpdateGroup[]) => {
    if (!loadData) return;
    const levels = new Set<string>();
    const parents = new Set<string>();

    groups.forEach(group => {
      if (isLevelGroupId(group.id)) levels.add(group.id.slice("level:".length));
      else if (group.id.startsWith("parent:"))
        parents.add(parentOfGroupId(group.id));
    });

    for (const level of levels) {
      if (catalogRef.current.levelKeys(level)) continue;
      const params: TransferFilterLoadDataParams = {
        type: "tree",
        page: 1,
        include: null,
        exclude: []
      };
      if (String(level) !== "1") params.level = level;
      const response = await loadData(params, "reconcile");
      const full =
        response.count == null || response.count <= response.data.length;
      catalogRef.current.ingest(
        normalizeCatalogItems(response.data, !!disableRoots),
        full ? { level } : null
      );
    }

    for (const parentId of parents) {
      if (catalogRef.current.childKeys(parentId)) continue;
      const response = await loadData(
        {
          type: "tree",
          expanded: parentId,
          page: 1,
          include: null,
          exclude: []
        },
        "reconcile"
      );
      const full =
        response.data.length > 0 &&
        (response.count == null || response.count <= response.data.length);
      catalogRef.current.ingest(
        normalizeCatalogItems(response.data, !!disableRoots),
        full ? { parentId } : null
      );
    }

    await ensureTitles([...parents]);
  };

  useEffect(() => {
    if (!grouping) return;
    const groups = selectionRef.current.autoUpdate?.groups ?? [];
    if (!groups.length) return;

    let cancelled = false;
    enqueue(async () => {
      if (cancelled) return;
      try {
        await loadGroupCatalog(groups);
        if (cancelled) return;
        await applyReconcile({});
      } catch {
        // A failed catalog request leaves the saved selection in place.
      }
    });

    return () => {
      cancelled = true;
    };
    // Groups are read once, when the modal mounts this transfer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grouping]);

  const sourceLoadData = async (params: TransferFilterLoadDataParams) => {
    if (params.exclude) {
      delete (params as Partial<TransferFilterLoadDataParams>).exclude;
    }
    return await loadData!(params, "source");
  };

  const targetLoadData = async (params: TransferFilterLoadDataParams) => {
    params.lastLevel = true;
    return await loadData!(params, "target");
  };

  const onCatalogItems = (
    items: TransferFilterItem[],
    scope: { level?: string | number; parentId?: string } | null
  ) => {
    if (!aliveRef.current) return;
    catalogRef.current.ingest(
      normalizeCatalogItems(items, !!disableRoots),
      scope
    );
    setCatalogVersion(version => version + 1);
    if (!grouping) return;
    enqueue(() => applyReconcile({}));
  };

  const onLeftItemSelect = (selectedItem: ICheckedItem, checked: boolean) => {
    if (sourceCheckedObj[selectedItem.key]) {
      delete sourceCheckedObj[selectedItem.key];
    }

    const index = sourceChecked.indexOf(selectedItem.key);
    if (index > -1) {
      sourceChecked.splice(index, 1);
    }

    if (checked) {
      sourceCheckedObj[selectedItem.key] = selectedItem;
      sourceChecked.push(selectedItem.key);
    }

    dispatch({
      type: "setState",
      payload: {
        sourceChecked,
        sourceCheckedObj
      }
    });
  };

  const onLeftItemsSelect = (
    selectedItems: ICheckedItem[],
    checked?: boolean
  ) => {
    let sourceCheckedNew = null;
    if (checked === false) {
      const set = new Set<string>(selectedItems.map(item => item.key));
      sourceCheckedNew = sourceChecked.filter(item => {
        if (set.has(item)) {
          delete sourceCheckedObj[item];
          return false;
        }
        return true;
      });
    } else {
      selectedItems.forEach(item => {
        if (!sourceCheckedObj[item.key]) {
          sourceCheckedObj[item.key] = item;
          sourceChecked.push(item.key);
        }
      });
    }
    if (selectedItems.length === 0) {
      dispatch({
        type: "setState",
        payload: {
          sourceChecked: [],
          sourceCheckedObj: {}
        }
      });

      return;
    }
    dispatch({
      type: "setState",
      payload: {
        sourceChecked: sourceCheckedNew ? sourceCheckedNew : sourceChecked,
        sourceCheckedObj
      }
    });
  };

  const onRightItemsSelect = (
    selectedItems: ICheckedItem[],
    checked: boolean
  ) => {
    let newTargetChecked: string[] = [];

    if (checked) {
      const targetCheckedSet = new Set(targetChecked);
      newTargetChecked = [...targetChecked];
      selectedItems.forEach(item => {
        if (!targetCheckedSet.has(item.key)) {
          newTargetChecked.push(item.key);
        }
      });
    } else {
      newTargetChecked = [];
    }

    dispatch({
      type: "setState",
      payload: {
        targetChecked: newTargetChecked
      }
    });
  };

  const moveFlatRight = (items: ICheckedItem[]) => {
    if (items.length === 0) return;
    const current = selectionRef.current;
    const keys = items.map(item => item.key);
    let include = current.include;
    let exclude = current.exclude;

    if (include === null) {
      include = [...keys];
    } else if (include.length === 0) {
      const added = new Set(keys.map(key => String(key)));
      exclude = exclude.filter(item => !added.has(String(item)));
    } else {
      const existing = new Set(include.map(key => String(key)));
      include = include.concat(keys.filter(key => !existing.has(String(key))));
    }

    publish(
      {
        ...withoutAutoUpdate({ include, exclude }),
        ...(current.autoUpdate ? { autoUpdate: current.autoUpdate } : {})
      },
      { added: items, resetChecks: true }
    );
  };

  const moveFlatLeft = (keys: string[]) => {
    if (keys.length === 0) return;
    const current = selectionRef.current;
    let include = current.include;
    let exclude = current.exclude.slice();

    if (Array.isArray(include) && include.length === 0) {
      exclude = exclude.concat(keys);
    } else {
      const removed = new Set(keys);
      include = include?.filter(item => !removed.has(item)) ?? null;
      if (include?.length === 0) include = null;
    }

    publish(
      {
        include,
        exclude,
        ...(current.autoUpdate ? { autoUpdate: current.autoUpdate } : {})
      },
      { removed: keys, resetChecks: true }
    );
  };

  const moveToRight = () => {
    if (sourceChecked.length === 0) return;
    const items = sourceChecked.map(id => sourceCheckedObj[id]).filter(Boolean);

    if (grouping) {
      enqueue(() =>
        applyReconcile({
          direction: "add",
          keys: items.map(item => item.key),
          items,
          resetChecks: true
        })
      );
      return;
    }

    moveFlatRight(items);
  };

  const moveAllToRight = () => {
    if (grouping) {
      const items = sourceListRef.current?.getVisibleItems() ?? [];
      if (items.length === 0) return;
      enqueue(() =>
        applyReconcile({
          direction: "add",
          keys: items.map(item => item.key),
          items,
          moveAll: true,
          resetChecks: true
        })
      );
      return;
    }

    if (type === "tree") {
      const items = getAllItems(sourceListRef.current);
      if (items.length === 0) return;
      moveFlatRight(items);
      return;
    }

    publish({ include: [], exclude: [] }, { resetChecks: true });
  };

  const moveToLeft = () => {
    if (targetChecked.length === 0) return;

    if (grouping) {
      enqueue(() =>
        applyReconcile({
          direction: "remove",
          keys: targetChecked,
          resetChecks: true
        })
      );
      return;
    }

    moveFlatLeft(targetChecked);
  };

  const moveAllToLeft = () => {
    if (grouping) {
      enqueue(() => applyReconcile({ direction: "clear" }));
      return;
    }

    publish({ include: null, exclude: [] }, { resetChecks: true });
  };

  const moveByDoubleClick = (
    direction: "left" | "right",
    item: TransferFilterItem
  ) => {
    const moved: ICheckedItem = { key: item.key, title: item.title ?? "" };
    if (grouping) {
      enqueue(() =>
        direction === "left"
          ? applyReconcile({
              direction: "add",
              keys: [moved.key],
              items: [moved],
              resetChecks: true
            })
          : applyReconcile({
              direction: "remove",
              keys: [moved.key],
              resetChecks: true
            })
      );
      return;
    }

    if (direction === "left") moveFlatRight([moved]);
    else moveFlatLeft([moved.key]);
  };

  const setGroupsEnabled = (
    ids: string[],
    enabled: boolean,
    announce: boolean
  ) => {
    if (ids.length === 0) return;
    enqueue(async () => {
      const current = readSelection(selectionRef.current);
      await applyReconcile({
        groups: withGroupsEnabled(current.groups, ids, enabled)
      });
      if (!aliveRef.current || !announce) return;
      notification.info({
        icon: <InfoCircleOutlined className="dw-auto-update-notice-icon" />,
        title: t(enabled ? "AUTO_UPDATE_RULE_ON" : "AUTO_UPDATE_RULE_OFF", {
          count: ids.length,
          defaultValue: enabled
            ? "Rule enabled for {{count}} groups."
            : "Rule disabled for {{count}} groups."
        }),
        duration: 3,
        placement: "topRight"
      });
    });
  };

  const onRightItemSelect = (selectedItem: ICheckedItem, checked: boolean) => {
    const index = targetChecked.indexOf(selectedItem.key);
    if (index > -1) {
      targetChecked.splice(index, 1);
    }
    if (checked) {
      targetChecked.push(selectedItem.key);
    }
    dispatch({
      type: "setState",
      payload: {
        targetChecked
      }
    });
  };

  const paginationConfig = pagination && {
    ...(typeof pagination === "object" ? pagination : {}),
    showSizeChanger: false
  };

  return (
    <div className="dw-transfer-filter">
      <List
        ref={sourceListRef}
        direction="left"
        actions={sourceActions}
        checkedKeys={sourceChecked}
        local={local}
        pagination={paginationConfig}
        prefixCls={`${prefixCls}-list`}
        showSearch={true}
        titleText={sourceTitle}
        type={type}
        value={sourceValue}
        noDataText={t("NO_DATA")}
        searchText={t("SEARCH")}
        selectedText={t("SELECTED")}
        $filters={sourceFilters}
        loadData={sourceLoadData}
        onItemSelect={onLeftItemSelect}
        onItemsSelect={onLeftItemsSelect}
        disableRoots={disableRoots}
        virtual={virtual}
        selectVisible={grouping}
        onCatalogItems={onCatalogItems}
        onItemDoubleClick={
          moveOnDoubleClick
            ? item => moveByDoubleClick("left", item)
            : undefined
        }
      />
      <Operation
        className={`${prefixCls}-operation`}
        rightActive={true}
        leftActive={true}
        disabled={operationDisabled}
        tooltips={tooltips}
        moveAllToRight={moveAllToRight}
        moveToRight={moveToRight}
        moveAllToLeft={moveAllToLeft}
        moveToLeft={moveToLeft}
      />
      <List
        ref={targetListRef}
        actions={targetActions}
        checkedKeys={targetChecked}
        direction="right"
        disabled={false}
        local={local}
        prefixCls={`${prefixCls}-list`}
        showSearch={true}
        showSelectAll={true}
        titleText={targetTitle}
        type="list"
        value={targetValue}
        $filters={targetFilters}
        noDataText={t("NO_DATA")}
        searchText={t("SEARCH")}
        selectedText={t("SELECTED")}
        pagination={paginationConfig}
        loadData={targetLoadData}
        loadDataByIds={loadDataByIds}
        onItemSelect={onRightItemSelect}
        onItemsSelect={onRightItemsSelect}
        disableRoots={disableRoots}
        groups={grouping ? visibleGroups : undefined}
        groupElements={groupElements}
        onToggleGroup={id => {
          const group = selectionRef.current.autoUpdate?.groups.find(
            item => item.id === id
          );
          if (!group) return;
          setGroupsEnabled([id], !group.enabled, false);
        }}
        onSetGroupsEnabled={(ids, enabled) =>
          setGroupsEnabled(ids, enabled, true)
        }
        onItemDoubleClick={
          moveOnDoubleClick
            ? item => moveByDoubleClick("right", item)
            : undefined
        }
      />
    </div>
  );
};

export default TransferFilter;
