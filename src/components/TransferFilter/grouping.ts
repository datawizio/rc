import type { AutoUpdateGroup, TransferFilterValue } from "./types";

/**
 * Groups are a history, not a fresh guess on every render.
 *
 * Registration order is the priority. One pass keeps a group only when every
 * one of its keys is selected and none of them was already claimed by an
 * earlier group. A later group is dropped whole — never shown with a hole.
 * Level groups registered by ">>" or by "select all" therefore stay in front
 * of the parent groups that describe the same items.
 */

export interface CatalogNode {
  /** String form used for membership. Saved selections keep `rawKey`. */
  key: string;
  rawKey: string | number;
  title: string;
  parentId: string | null;
  level: string | null;
}

export interface VisibleGroup {
  id: string;
  label: string;
  keys: string[];
  enabled: boolean;
}

export interface GroupRowTag {
  id: string;
  label: string;
  enabled: boolean;
}

export interface GroupRow<T> {
  item: T;
  tag: GroupRowTag | null;
  marker: boolean;
  dividerAfter: boolean;
}

export interface CatalogScope {
  level?: string | number;
  parentId?: string;
}

const LEVEL_PREFIX = "level:";
const PARENT_PREFIX = "parent:";

export const levelGroupId = (level: string | number) =>
  `${LEVEL_PREFIX}${level}`;

export const parentGroupId = (parentId: string) =>
  `${PARENT_PREFIX}${parentId}`;

export const isLevelGroupId = (id: string) => id.startsWith(LEVEL_PREFIX);

export const levelOfGroupId = (id: string) => id.slice(LEVEL_PREFIX.length);

export const parentOfGroupId = (id: string) => id.slice(PARENT_PREFIX.length);

export const groupKey = (item: { key?: unknown; id?: unknown }) => {
  const key = item.key ?? item.id;
  return key === undefined || key === null ? "" : String(key);
};

export class TransferCatalog {
  private nodes = new Map<string, CatalogNode>();
  private levels = new Map<string, string[]>();
  private children = new Map<string, string[]>();

  ingest(items: CatalogNode[], scope: CatalogScope | null) {
    items.forEach(item => {
      if (item.key) this.nodes.set(item.key, item);
    });
    if (!scope) return;

    if (scope.parentId && items.length > 0) {
      this.children.set(
        scope.parentId,
        items.map(item => item.key)
      );
    }

    if (
      scope.level === undefined ||
      scope.level === null ||
      scope.level === ""
    ) {
      return;
    }

    const levelKey = String(scope.level);
    const sameLevel = items.filter(item => item.level === levelKey);
    const unscoped = items.every(item => item.level == null);
    if (!unscoped && sameLevel.length === 0) return;

    const levelItems = unscoped ? items : sameLevel;
    this.levels.set(
      levelKey,
      levelItems.map(item => item.key)
    );

    const pure =
      unscoped ||
      items.every(item => item.level == null || item.level === levelKey);
    if (!pure) {
      // Level 1 is requested without a level param, so the API returns the
      // root together with every direct child. Those child lists are complete.
      // Deeper parents are not — their children arrive only on expand.
      this.recordRootChildren(items);
      return;
    }

    const byParent = new Map<string, string[]>();
    levelItems.forEach(item => {
      if (!item.parentId) return;
      const list = byParent.get(item.parentId);
      if (list) list.push(item.key);
      else byParent.set(item.parentId, [item.key]);
    });
    byParent.forEach((childKeys, parentId) => {
      this.children.set(parentId, childKeys);
    });
  }

  /**
   * A mixed level payload is complete for a root only when every other row is
   * that root or one of its direct children.
   */
  private recordRootChildren(items: CatalogNode[]) {
    const rootIds = new Set(
      items.filter(item => item.parentId === null).map(item => item.key)
    );
    if (rootIds.size === 0) return;

    const onlyRootChildren = items.every(
      item => item.parentId === null || rootIds.has(item.parentId!)
    );
    if (!onlyRootChildren) return;

    const byRoot = new Map<string, string[]>();
    items.forEach(item => {
      if (!item.parentId || !rootIds.has(item.parentId)) return;
      const list = byRoot.get(item.parentId);
      if (list) list.push(item.key);
      else byRoot.set(item.parentId, [item.key]);
    });
    byRoot.forEach((childKeys, rootId) => {
      if (childKeys.length > 0) this.children.set(rootId, childKeys);
    });
  }

  levelKeys(level: string | number): string[] | null {
    return this.levels.get(String(level)) ?? null;
  }

  childKeys(parentId: string): string[] | null {
    return this.children.get(parentId) ?? null;
  }

  title(id: string): string | undefined {
    const title = this.nodes.get(id)?.title;
    return title || undefined;
  }

  node(id: string): CatalogNode | undefined {
    return this.nodes.get(id);
  }

  /** Key in the type the catalog API used, so include/exclude stay comparable. */
  raw(id: string): string | number {
    return this.nodes.get(id)?.rawKey ?? id;
  }

  completedParentIds(target: Set<string>): string[] {
    const complete: string[] = [];
    this.children.forEach((childKeys, parentId) => {
      if (childKeys.length === 0) return;
      if (childKeys.every(key => target.has(key))) complete.push(parentId);
    });
    return this.idsInTreeOrder(complete);
  }

  /** Preorder of the catalog, same priority the prototype uses for parent groups. */
  private idsInTreeOrder(ids: string[]): string[] {
    if (ids.length < 2) return ids;
    const wanted = new Set(ids);
    const ordered: string[] = [];
    const seen = new Set<string>();

    const childrenOf = (key: string): string[] => {
      const known = this.children.get(key);
      if (known) return known;
      const fromNodes: string[] = [];
      this.nodes.forEach(node => {
        if (node.parentId === key) fromNodes.push(node.key);
      });
      return fromNodes;
    };

    const visit = (key: string) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (wanted.has(key)) ordered.push(key);
      childrenOf(key).forEach(child => visit(child));
    };

    this.nodes.forEach(node => {
      if (node.parentId === null) visit(node.key);
    });
    ids.forEach(id => {
      if (!seen.has(id)) visit(id);
    });
    return ordered;
  }
}

export const normalizeCatalogItems = (
  items: Array<Record<string, any>>,
  disableRoots: boolean
): CatalogNode[] => {
  const nodes: CatalogNode[] = [];

  items.forEach(item => {
    const rawKey = item.key ?? item.id;
    const key = groupKey(item);
    if (!key || rawKey === undefined || rawKey === null) return;

    const parentRaw = item.pId;
    const parentId =
      parentRaw === undefined || parentRaw === null || parentRaw === ""
        ? null
        : String(parentRaw);

    if (disableRoots && parentId === null) return;

    const level =
      item.level === undefined || item.level === null || item.level === ""
        ? null
        : String(item.level);

    nodes.push({
      key,
      rawKey,
      title: String(item.title ?? item.sourceTitle ?? key),
      parentId,
      level
    });
  });

  return nodes;
};

export const resolveGroupKeys = (
  id: string,
  catalog: TransferCatalog
): string[] | null => {
  if (isLevelGroupId(id)) return catalog.levelKeys(levelOfGroupId(id));
  if (id.startsWith(PARENT_PREFIX))
    return catalog.childKeys(parentOfGroupId(id));
  return null;
};

const covers = (keys: string[], target: Set<string>, covered: Set<string>) => {
  for (const key of keys) {
    if (covered.has(key) || !target.has(key)) return false;
  }
  return true;
};

export const computeVisibleGroups = (
  groups: AutoUpdateGroup[],
  target: Set<string>,
  catalog: TransferCatalog,
  levelLabel: (level: string) => string
): VisibleGroup[] => {
  const visible: VisibleGroup[] = [];
  const covered = new Set<string>();

  groups.forEach(group => {
    const keys = resolveGroupKeys(group.id, catalog);
    if (!keys || keys.length === 0 || !covers(keys, target, covered)) return;

    const parentId = isLevelGroupId(group.id) ? "" : parentOfGroupId(group.id);
    // A raw parent id is not a group name. Hide the tag until the catalog
    // knows the parent, and never show a group that lost a member.
    let label: string;
    if (parentId) {
      const title = catalog.title(parentId);
      if (!title || title === parentId) return;
      label = title;
    } else {
      label = levelLabel(levelOfGroupId(group.id));
    }

    keys.forEach(key => covered.add(key));
    visible.push({
      id: group.id,
      label,
      keys,
      enabled: group.enabled
    });
  });

  return visible;
};

export const registrationsForMove = (
  catalog: TransferCatalog,
  selectedLevel: string | number,
  nextKeys: Set<string>,
  moveAll: boolean,
  levelLabel: (level: string) => string
) => {
  const registrations: Array<{ id: string; label: string }> = [];
  const levelKeys = catalog.levelKeys(selectedLevel);
  const levelComplete =
    !!levelKeys &&
    levelKeys.length > 0 &&
    levelKeys.every(key => nextKeys.has(key));

  if (
    (moveAll && (levelKeys === null || levelKeys.length > 0)) ||
    levelComplete
  ) {
    registrations.push({
      id: levelGroupId(selectedLevel),
      label: levelLabel(String(selectedLevel))
    });
  }

  catalog.completedParentIds(nextKeys).forEach(parentId => {
    registrations.push({
      id: parentGroupId(parentId),
      label: catalog.title(parentId) || parentId
    });
  });

  return registrations;
};

const registerGroups = (
  groups: AutoUpdateGroup[],
  registrations: Array<{ id: string; label: string }>
) => {
  if (registrations.length === 0) return groups;

  const seen = new Set(groups.map(group => group.id));
  const next = groups.slice();

  registrations.forEach(registration => {
    if (seen.has(registration.id)) return;
    seen.add(registration.id);
    next.push({
      id: registration.id,
      label: registration.label,
      enabled: false
    });
  });

  return next;
};

export interface SelectionState {
  include: Array<string | number> | null;
  exclude: Array<string | number>;
  groups: AutoUpdateGroup[];
}

const asSet = (keys: Array<string | number>) =>
  new Set(keys.map(key => String(key)));

export const selectionAfterAdd = (
  include: Array<string | number> | null,
  exclude: Array<string | number>,
  keys: Array<string | number>
): Pick<SelectionState, "include" | "exclude"> => {
  if (include === null) return { include: [...keys], exclude };
  if (include.length === 0) {
    const added = asSet(keys);
    return {
      include,
      exclude: exclude.filter(item => !added.has(String(item)))
    };
  }

  const existing = asSet(include);
  const fresh = keys.filter(key => !existing.has(String(key)));
  return { include: include.concat(fresh), exclude };
};

export const selectionAfterRemove = (
  include: Array<string | number> | null,
  exclude: Array<string | number>,
  keys: Array<string | number>
): Pick<SelectionState, "include" | "exclude"> => {
  if (Array.isArray(include) && include.length === 0) {
    return { include, exclude: exclude.concat(keys) };
  }

  const removed = asSet(keys);
  const next = include?.filter(item => !removed.has(String(item))) ?? null;
  return { include: next && next.length > 0 ? next : null, exclude };
};

export const withGroupsEnabled = (
  groups: AutoUpdateGroup[],
  ids: string[],
  enabled: boolean
) => {
  if (ids.length === 0) return groups;
  const selected = new Set(ids);
  return groups.map(group =>
    selected.has(group.id) ? { ...group, enabled } : group
  );
};

export const reconcileSelection = (input: {
  include: Array<string | number> | null;
  exclude: Array<string | number>;
  groups: AutoUpdateGroup[];
  removedKeys: Array<string | number>;
  registrations: Array<{ id: string; label: string }>;
  catalog: TransferCatalog;
  levelLabel: (level: string) => string;
}): SelectionState => {
  const removed = asSet(input.removedKeys);
  let groups = registerGroups(input.groups, input.registrations);
  const include = asSet(input.include ?? []);

  groups.forEach(group => {
    if (!group.enabled) return;
    const keys = resolveGroupKeys(group.id, input.catalog);
    if (!keys) return;
    keys.forEach(key => {
      if (!removed.has(key)) include.add(key);
    });
  });

  const visibleIds = new Set(
    computeVisibleGroups(groups, include, input.catalog, input.levelLabel).map(
      group => group.id
    )
  );

  groups = groups.map(group => {
    const known = resolveGroupKeys(group.id, input.catalog) !== null;
    if (known && !visibleIds.has(group.id) && group.enabled) {
      return { ...group, enabled: false };
    }

    if (!isLevelGroupId(group.id) && group.id.startsWith(PARENT_PREFIX)) {
      const title = input.catalog.title(parentOfGroupId(group.id));
      if (title && title !== group.label) return { ...group, label: title };
    }

    return group;
  });

  const original = input.include ?? [];
  const originalKeys = asSet(original);
  const unchanged =
    originalKeys.size === include.size &&
    [...include].every(key => originalKeys.has(key));

  let nextInclude: Array<string | number> | null;
  if (input.include === null && include.size === 0) {
    nextInclude = null;
  } else if (unchanged) {
    nextInclude = input.include;
  } else {
    const kept = original.filter(key => include.has(String(key)));
    const added = [...include]
      .filter(key => !originalKeys.has(key))
      .map(key => input.catalog.raw(key));
    nextInclude = kept.concat(added);
  }

  return {
    include: nextInclude,
    exclude: input.exclude,
    groups
  };
};

export const packValue = (selection: SelectionState): TransferFilterValue => {
  const value: TransferFilterValue = {
    include: selection.include as TransferFilterValue["include"],
    exclude: selection.exclude as TransferFilterValue["exclude"]
  };
  if (selection.groups.length > 0) {
    value.autoUpdate = { groups: selection.groups };
  }
  return value;
};

export const readSelection = (value: TransferFilterValue): SelectionState => ({
  include: value.include ? value.include.slice() : value.include,
  exclude: value.exclude ? value.exclude.slice() : [],
  groups: value.autoUpdate?.groups?.map(group => ({ ...group })) ?? []
});

export const sameSelection = (
  next: SelectionState,
  current: TransferFilterValue
): boolean => {
  const currentInclude = current.include;
  if ((next.include === null) !== (currentInclude === null)) return false;
  if (next.include && currentInclude) {
    if (next.include.length !== currentInclude.length) return false;
    for (let index = 0; index < next.include.length; index += 1) {
      if (String(next.include[index]) !== String(currentInclude[index])) {
        return false;
      }
    }
  }

  const currentExclude = current.exclude ?? [];
  if (next.exclude.length !== currentExclude.length) return false;
  for (let index = 0; index < next.exclude.length; index += 1) {
    if (String(next.exclude[index]) !== String(currentExclude[index])) {
      return false;
    }
  }

  const currentGroups = current.autoUpdate?.groups ?? [];
  if (next.groups.length !== currentGroups.length) return false;
  for (let index = 0; index < next.groups.length; index += 1) {
    const left = next.groups[index];
    const right = currentGroups[index];
    if (
      left.id !== right.id ||
      left.enabled !== right.enabled ||
      left.label !== right.label
    ) {
      return false;
    }
  }

  return true;
};

export const buildGroupRows = <T extends { key?: unknown; id?: unknown }>(
  items: T[],
  groups: VisibleGroup[]
) => {
  const byKey = new Map<string, T>();
  items.forEach(item => {
    const key = groupKey(item);
    if (key) byKey.set(key, item);
  });

  const used = new Set<string>();
  const sections: Array<{ group: VisibleGroup | null; items: T[] }> = [];
  const shownGroups: VisibleGroup[] = [];

  groups.forEach(group => {
    const sectionItems: T[] = [];
    group.keys.forEach(key => {
      const item = byKey.get(String(key));
      if (!item) return;
      sectionItems.push(item);
      used.add(String(key));
    });
    if (sectionItems.length === 0) return;
    sections.push({ group, items: sectionItems });
    shownGroups.push(group);
  });

  const loose = items.filter(item => !used.has(groupKey(item)));
  if (loose.length > 0) sections.push({ group: null, items: loose });

  const rows: Array<GroupRow<T>> = [];
  sections.forEach((section, sectionIndex) => {
    section.items.forEach((item, itemIndex) => {
      rows.push({
        item,
        tag:
          section.group && itemIndex === 0
            ? {
                id: section.group.id,
                label: section.group.label,
                enabled: section.group.enabled
              }
            : null,
        marker: !!section.group?.enabled,
        dividerAfter:
          itemIndex === section.items.length - 1 &&
          sectionIndex < sections.length - 1
      });
    });
  });

  return { rows, shownGroups };
};
