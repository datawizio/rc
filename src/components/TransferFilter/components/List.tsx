import i18n from "i18next";
import clsx from "clsx";
import Checkbox from "@/components/Checkbox";
import Select from "@/components/Select";
import SearchInput from "@/components/LiteSearchInput";
import ListBody from "./ListBody";
import { AutoUpdateBar } from "./AutoUpdateBar";
import { buildGroupRows, groupKey } from "../grouping";

import { createRef, isValidElement, PureComponent } from "react";
import { isLocalDataSource, searchByArticle } from "../helper";

import type { ChangeEvent, ReactElement, ReactNode } from "react";
import type { DataNode } from "antd/es/tree";
import type { SelectValue } from "antd/es/tree-select";
import type { EventDataNode } from "@rc-component/tree/es/interface";
import type { PaginationType } from "antd/es/transfer/interface";
import type { Observable, Subscription } from "@/types/store";
import type { PartialBy } from "@/types/utils";
import type { GroupRow, VisibleGroup } from "../grouping";
import type {
  ICheckedItem,
  RenderResult,
  RenderResultObject,
  TransferDirection,
  TransferFilterItem,
  TransferFilterLoadDataParams,
  TransferFilterLoadDataResponse,
  TransferFilterValue
} from "../types";

const defaultRender = () => null;

function isRenderResultPlainObject(result: RenderResult) {
  return (
    result &&
    !isValidElement(result) &&
    Object.prototype.toString.call(result) === "[object Object]"
  );
}

export interface RenderedItem {
  renderedText: string;
  renderedEl: ReactNode;
  item: TransferFilterItem;
}

export interface TransferListProps {
  checkedKeys: string[];
  dataSource: TransferFilterItem[];
  direction: TransferDirection;
  noDataText: string;
  prefixCls: string;
  selectedText: string;
  searchText: string;
  titleText: string;
  type: "tree" | "list";
  value: TransferFilterValue;
  actions?: ReactElement;
  disabled?: boolean;
  local?: boolean;
  pagination?: PaginationType;
  showSearch?: boolean;
  showSelectAll?: boolean;
  $filters?: Observable;
  render?: (item: TransferFilterItem) => RenderResult;
  filterOption?: (filterText: string, item: TransferFilterItem) => boolean;
  loadData?: (
    params: TransferFilterLoadDataParams
  ) => Promise<TransferFilterLoadDataResponse>;
  loadDataByIds?: (params: any) => Promise<any>;
  onItemSelect: (item: ICheckedItem, check: boolean) => void;
  onItemsSelect?: (items: ICheckedItem[], check: boolean) => void;
  disableRoots?: boolean;
  virtual?: boolean;
  selectVisible?: boolean;
  groups?: VisibleGroup[];
  groupElements?: string;
  onCatalogItems?: (
    items: TransferFilterItem[],
    scope: { level?: string | number; parentId?: string } | null
  ) => void;
  onItemDoubleClick?: (item: TransferFilterItem) => void;
  onToggleGroup?: (id: string) => void;
  onSetGroupsEnabled?: (ids: string[], enabled: boolean) => void;
}

interface TransferListState {
  /** Filter input value */
  filters: { [key: string]: any };
  filterValue: string;
  page: number;
  count: number;
  totalPages: number;
  dataSource: TransferFilterItem[];
  loading: boolean;
  expandedKeys: string[];
  levels: number[] | null;
}

export default class TransferList extends PureComponent<
  TransferListProps,
  TransferListState
> {
  static defaultProps = {
    dataSource: [],
    titleText: "",
    showSearch: false
  };

  bodyRef: any;
  triggerScrollTimer: number | undefined = undefined;
  unwatchFilters: Subscription | null = null;
  pendingItems: TransferFilterItem[] = [];
  fetchingIds = false;
  dataRef: TransferFilterItem[] = [];
  presentation: {
    rows: Array<GroupRow<TransferFilterItem>>;
    shownGroups: VisibleGroup[];
  } | null = null;

  constructor(props: TransferListProps) {
    super(props);

    this.state = {
      filters: {},
      filterValue: "",
      page: 1,
      totalPages: 1,
      count: 0,
      dataSource: [],
      loading: false,
      expandedKeys: [],
      levels: []
    };

    this.bodyRef = createRef();
  }

  componentDidUpdate(prevProps: TransferListProps) {
    if (prevProps.value.include !== this.props.value.include) {
      if (this.props.direction === "right") {
        if (this.props.value.include === null) {
          this.dataRef = [];
          this.pendingItems = [];
          this.setState({ dataSource: [] });
          return;
        }
        if (
          this.props.value.include.length === 0 &&
          (prevProps.value.include === null ||
            prevProps.value.include.length > 0)
        ) {
          void this.loadPage();
        }
      }
    }

    if (this.props.direction === "right") {
      if (
        this.props.value.include !== null &&
        this.props.value.include.length === 0 &&
        this.props.value.exclude !== prevProps.value.exclude
      ) {
        void this.loadPage();
      }
    }
  }

  componentWillUnmount() {
    clearTimeout(this.triggerScrollTimer);
    if (this.props.$filters) {
      this.unwatchFilters?.();
    }
  }

  componentDidMount() {
    if (this.props.direction === "left") {
      void this.loadPage();
      return;
    }

    if (Array.isArray(this.props.value.include)) {
      if (this.props.value.include.length === 0) {
        void this.loadPage();
        return;
      }
      void this.loadDataByIds();
    }

    if (this.props.$filters) {
      this.unwatchFilters = this.props.$filters.watch(filters => {
        this.handleFiltersChange(filters);
      });
    }
  }

  addItems = (items: TransferFilterItem[]) => {
    const { direction, local } = this.props;
    const { dataSource, page, ...rest } = this.state;

    if (
      !isLocalDataSource(this.props.value.include, direction, local) &&
      this.props.value.include !== null
    ) {
      return;
    }

    const data = dataSource.concat(items);
    this.dataRef = data;

    this.setState({
      ...rest,
      dataSource: data,
      page: page ? page : 1,
      count: data.length,
      totalPages: Math.ceil(data.length / 100)
    });
  };

  removeItems = (items: string[]) => {
    const { direction, local } = this.props;
    const { dataSource, page, ...rest } = this.state;

    if (
      !isLocalDataSource(this.props.value.include, direction, local) &&
      this.props.value.include !== null
    ) {
      return;
    }
    const set = new Set(items.map(item => String(item)));
    const data = dataSource.filter(item => !set.has(String(item.key)));
    this.dataRef = data;
    const totalPages = Math.ceil(data.length / 100);
    const newPage = totalPages < page ? totalPages : page;
    this.bodyRef.current.onPageChange(newPage);

    this.setState({
      ...rest,
      dataSource: data,
      page: newPage ? newPage : 1,
      count: data.length,
      totalPages: Math.ceil(data.length / 100)
    });
  };

  isAllDisabled(filteredItems: TransferFilterItem[]) {
    if (!filteredItems.length) return true;
    const disabledKeys = this.getDisabledKeys(filteredItems);
    const { include, exclude } = this.props.value;

    if (this.props.direction === "left") {
      if (include === null || disabledKeys.size === filteredItems.length)
        return true;
      if (exclude.length >= 100 && filteredItems.length) {
        return filteredItems.every(item => exclude.includes(item.key));
      }
    }
  }

  getDisabledKeys = (filteredItems: TransferFilterItem[]) => {
    const { include, exclude } = this.props.value;
    const { direction, disableRoots } = this.props;

    const shouldDisable = (item: TransferFilterItem) => {
      if (direction === "left") {
        if (exclude?.length) {
          return (
            exclude.includes(item.key) || (disableRoots && item.pId === null)
          );
        }

        if (include?.length) {
          return (
            !include.includes(item.key) || (disableRoots && item.pId === null)
          );
        }
      }

      return disableRoots && item.pId === null;
    };

    const disabledKeys = filteredItems
      .filter(shouldDisable)
      .map(item => item.key);

    return new Set(disabledKeys);
  };

  selectionPool(filteredItems: TransferFilterItem[]) {
    if (this.presentation?.shownGroups.length) {
      return this.presentation.rows.map(row => row.item);
    }
    if (this.props.selectVisible && this.props.direction === "left") {
      return this.collectVisible();
    }
    return filteredItems;
  }

  collectVisible = (): TransferFilterItem[] => {
    const items = this.getFilteredItems(this.state.dataSource);
    const disabled = this.getDisabledKeys(items);
    const known = new Set(items.map(item => groupKey(item)));
    const children = new Map<string | null, TransferFilterItem[]>();

    items.forEach(item => {
      const parent =
        item.pId != null && item.pId !== "" && known.has(String(item.pId))
          ? String(item.pId)
          : null;
      const list = children.get(parent);
      if (list) list.push(item);
      else children.set(parent, [item]);
    });

    const expanded = new Set((this.state.expandedKeys || []).map(String));
    const visible: TransferFilterItem[] = [];

    const walk = (parent: string | null) => {
      (children.get(parent) ?? []).forEach(item => {
        const key = groupKey(item);
        if (!disabled.has(item.key)) visible.push(item);
        if (expanded.has(key)) walk(key);
      });
    };

    walk(null);
    return visible;
  };

  getVisibleItems = (): ICheckedItem[] => {
    return this.collectVisible().map(item => ({
      key: item.key,
      title: item.title ?? "",
      ...(item.article ? { article: item.article } : {})
    }));
  };

  onExpandedKeysChange = (expandedKeys: string[]) => {
    this.setState({ expandedKeys });
  };

  rememberItems = (items: TransferFilterItem[]) => {
    this.dataRef = items;
  };

  upsertItems = (items: TransferFilterItem[]) => {
    if (!items.length) return;

    if (this.fetchingIds) {
      this.pendingItems = this.pendingItems.concat(items);
      return;
    }

    const merged = this.mergeItems(this.dataRef, items);
    this.rememberItems(merged);
    this.setState({
      dataSource: merged,
      page: this.state.page || 1,
      count: merged.length,
      totalPages: Math.ceil(merged.length / 100),
      loading: false
    });
  };

  mergeItems = (
    current: TransferFilterItem[],
    extra: TransferFilterItem[]
  ) => {
    const byKey = new Map<string, TransferFilterItem>();
    current.forEach(item => {
      const key = groupKey(item);
      if (key) byKey.set(key, item);
    });
    extra.forEach(item => {
      const key = groupKey(item);
      if (!key) return;
      const previous = byKey.get(key);
      byKey.set(key, previous ? { ...previous, ...item, key: item.key } : item);
    });

    const used = new Set<string>();
    const ordered = current.map(item => {
      const key = groupKey(item);
      used.add(key);
      return byKey.get(key) ?? item;
    });
    extra.forEach(item => {
      const key = groupKey(item);
      if (!used.has(key)) ordered.push(byKey.get(key) ?? item);
    });
    return ordered;
  };

  getCheckStatus(filteredItems: TransferFilterItem[]) {
    let items = this.selectionPool(filteredItems);
    const disableAll = this.isAllDisabled(
      this.props.direction === "left" ? items : filteredItems
    );
    const disabledKeys = this.getDisabledKeys(items);
    const { checkedKeys } = this.props;
    const checkedSet = new Set(checkedKeys);
    if (checkedKeys.length === 0 || disableAll) {
      return "none";
    }

    if (this.props.direction === "right" && items.length > 100) {
      const page = this.state.page ? this.state.page - 1 : 0;
      items = items.slice(page * 100, (page + 1) * 100);
    }

    if (
      items.every(
        item => checkedSet.has(item.key) || disabledKeys.has(item.key)
      )
    ) {
      return "all";
    }
    return "part";
  }

  getCheckBox(
    filteredItems: TransferFilterItem[],
    onItemSelectAll: (dataSource: ICheckedItem[], check: boolean) => void,
    showSelectAll?: boolean,
    _disabled?: boolean // eslint-disable-line
  ): false | ReactElement {
    const checkStatus = this.getCheckStatus(filteredItems);
    const checkedAll = checkStatus === "all";
    const pool = this.selectionPool(filteredItems);
    const disableAll = this.isAllDisabled(
      this.props.direction === "left" ? pool : filteredItems
    );
    const disabledKeys = this.getDisabledKeys(pool);

    return (
      showSelectAll !== false && (
        <Checkbox
          disabled={disableAll}
          checked={checkedAll}
          indeterminate={checkStatus === "part"}
          onChange={() => {
            let items: ICheckedItem[] = checkedAll
              ? []
              : pool
                  .filter(item => !disabledKeys.has(item.key))
                  .map(({ key, title, article }) => ({
                    key,
                    title: title!,
                    ...(article ? { article } : {})
                  }));

            // Only select enabled items
            if (this.props.direction === "right") {
              if (pool.length > 100) {
                const page = this.state.page ? this.state.page - 1 : 0;
                items = items.slice(page * 100, (page + 1) * 100);
              }
              onItemSelectAll(items, !checkedAll);
              return;
            }
            onItemSelectAll(items, !checkedAll);
          }}
        />
      )
    );
  }

  handleFiltersChange(filters: any) {
    this.setState(
      {
        filters,
        page: 0,
        dataSource: []
      },
      () => {
        void this.loadPage();
      }
    );
  }

  loadDataByIds = async () => {
    if (!this.props.loadDataByIds) return;

    this.fetchingIds = true;
    this.setState({
      loading: true,
      dataSource: []
    });

    try {
      const { data } = await this.props.loadDataByIds({
        ids: this.props.value.include
      });
      const merged = this.mergeItems(data ?? [], this.pendingItems);
      this.pendingItems = [];
      this.rememberItems(merged);
      this.setState({
        count: merged.length,
        totalPages: Math.ceil(merged.length / 100),
        dataSource: merged,
        loading: false
      });
    } catch (error) {
      this.setState({ loading: false });
      throw error;
    } finally {
      this.fetchingIds = false;
    }
  };

  loadTreeData = async (treeNode: EventDataNode<DataNode>) => {
    const { loadData, value, type } = this.props;

    if (!loadData || (treeNode.children && treeNode.children.length > 0))
      return;

    const { data, count } = await loadData({
      type,
      expanded: treeNode.key as string,
      ...value
    });

    const full = count == null || count <= data.length;
    this.props.onCatalogItems?.(
      data,
      full ? { parentId: String(treeNode.key) } : null
    );

    const { dataSource } = this.state;

    const state: any = {
      dataSource: dataSource.concat(data)
    };

    this.setState(state);
  };

  async loadPage(paginationPage = 1) {
    const { loadData, value, type, direction } = this.props;

    if (!loadData) return;

    const { totalPages, filterValue, filters } = this.state;
    const page = paginationPage ?? 1;

    if (direction === "right" && value.include === null) return;

    if (page !== 1 && page > totalPages) return;

    this.setState({
      loading: true,
      dataSource: []
    });

    const filtersReq = {
      page,
      type,
      search: filterValue,
      ...value,
      ...filters,
      full: direction === "right"
    };

    const {
      data,
      totalPages: pages,
      count,
      expanded,
      levels
    } = await loadData(filtersReq);

    const search = (filterValue || "").trim();
    const level = filters.level ?? 1;
    const fullLevel =
      direction === "left" &&
      type === "tree" &&
      !search &&
      page === 1 &&
      (count == null || count <= data.length);

    if (direction === "left" && type === "tree") {
      this.props.onCatalogItems?.(data, fullLevel ? { level } : null);
    }

    const state: any = {
      page,
      count,
      levels,
      totalPages: pages,
      dataSource: data,
      loading: false
    };

    this.rememberItems(data);

    const expandedKeys = this.getExpandedKeys(
      expanded ?? [],
      this.getFilteredItems(data)
    );

    if (expandedKeys) state.expandedKeys = expandedKeys;

    this.setState(state);
  }

  updatePresentation(filteredItems: TransferFilterItem[]) {
    if (!this.props.groups?.length) {
      this.presentation = null;
      return;
    }

    const grouped = buildGroupRows(filteredItems, this.props.groups);
    this.presentation = grouped.shownGroups.length > 0 ? grouped : null;
  }

  getExpandedKeys(expanded: string[], filteredItems?: TransferFilterItem[]) {
    if (!this.props.disableRoots) {
      return expanded;
    }

    return filteredItems
      ?.filter(item => item.pId === null)
      .map(item => item.key);
  }

  getListBody(
    prefixCls: string,
    filterValue: string,
    filteredItems: TransferFilterItem[],
    expandedKeys: string[],
    checkedKeys: string[],
    loading?: boolean,
    showSearch?: boolean,
    disabled?: boolean,
    type?: "tree" | "list",
    virtual?: boolean
  ): ReactNode {
    const { include, exclude } = this.props.value;
    const isLeftDirection = this.props.direction === "left";

    const levels =
      this.state.levels?.length && isLeftDirection ? (
        <div className={`${prefixCls}-body-levels-wrapper`}>
          <Select
            value={this.state.filters.level || 1}
            options={this.generateLevelOptions(this.state.levels)}
            onChange={this.handleLevelChange.bind(this)}
            className="drawer-tree-select-levels"
          />
        </div>
      ) : null;

    const search = showSearch ? (
      <div className={`${prefixCls}-body-search-wrapper`}>
        <SearchInput
          placeholder={this.props.searchText}
          onChange={this.handleFilter}
          onClear={this.handleClear}
          value={filterValue}
          disabled={disabled}
        />
      </div>
    ) : null;

    const grouped = this.presentation;
    const autoUpdate =
      grouped && this.props.direction === "right" ? (
        <AutoUpdateBar
          elements={this.props.groupElements ?? ""}
          offCount={grouped.shownGroups.filter(group => !group.enabled).length}
          onCount={grouped.shownGroups.filter(group => group.enabled).length}
          searchNote={!!filterValue.trim()}
          onEnable={() =>
            this.props.onSetGroupsEnabled?.(
              grouped.shownGroups
                .filter(group => !group.enabled)
                .map(group => group.id),
              true
            )
          }
          onDisable={() =>
            this.props.onSetGroupsEnabled?.(
              grouped.shownGroups
                .filter(group => group.enabled)
                .map(group => group.id),
              false
            )
          }
        />
      ) : null;

    const rootsToDisable = this.props.disableRoots
      ? filteredItems.filter(item => item.pId === null).map(item => item.key)
      : [];

    const partialProps: PartialBy<TransferListProps, "checkedKeys" | "type"> = {
      ...this.props
    };

    delete partialProps.checkedKeys;
    delete partialProps.type;

    const bodyContent = (
      <ListBody
        ref={this.bodyRef}
        {...partialProps}
        expandedKeys={expandedKeys} // Expand tree roots if they are all disabled
        filteredItems={filteredItems}
        loading={loading}
        type={type}
        disableAll={isLeftDirection && (include === null || include.length > 0)}
        disabledKeys={(isLeftDirection ? exclude : []).concat(rootsToDisable)}
        enabledKeys={isLeftDirection && include !== null ? include : []}
        checkedKeys={checkedKeys}
        totalItemsCount={
          grouped
            ? grouped.rows.length
            : this.getTotalCount(filteredItems)
        }
        loadTreeData={this.loadTreeData}
        onPageChange={this.handlePageChange}
        virtual={virtual}
        groupRows={grouped?.rows ?? null}
        onItemDoubleClick={this.props.onItemDoubleClick}
        onToggleGroup={this.props.onToggleGroup}
        onExpandedKeysChange={this.onExpandedKeysChange}
      />
    );

    // BODY NODE
    const bodyNode =
      filteredItems.length || loading ? (
        bodyContent
      ) : (
        <div className={`${prefixCls}-body-not-found`}>
          {this.props.noDataText}
        </div>
      );

    // CLASSES
    const className = clsx(
      `${prefixCls}-body`,
      showSearch && `${prefixCls}-body-with-search`,
      this.props.pagination &&
        type !== "tree" &&
        `${prefixCls}-body-with-pagination`,
      grouped && `${prefixCls}-body-with-groups`
    );

    // RETURN
    return (
      <div className={className}>
        {levels}
        {search}
        {autoUpdate}
        {bodyNode}
      </div>
    );
  }

  generateLevelOptions(levels: number[] = []) {
    return levels.map(level => ({
      value: level,
      label: i18n.t("LEVEL_N", { level })
    }));
  }

  handleLevelChange(value: SelectValue = 1) {
    this.setState(
      (prevState: TransferListState) => {
        return {
          ...prevState,
          filterValue: "",
          filters: {
            ...prevState.filters,
            level: value
          }
        };
      },
      () => {
        void this.loadPage(1);
      }
    );
  }

  getFilteredItems(dataSource: TransferFilterItem[]): TransferFilterItem[] {
    const { direction, value, local } = this.props;

    if (isLocalDataSource(value.include, direction, local)) {
      return dataSource.filter(item => this.matchFilter(item));
    }

    return dataSource;
  }

  handleFilter = ({
    target: { value: filterValue }
  }: ChangeEvent<HTMLInputElement>) => {
    const { direction, value, local } = this.props;

    if (this.bodyRef.current) {
      this.bodyRef.current.resetPage();
    }

    if (isLocalDataSource(value.include, direction, local)) {
      this.setState({ filterValue, page: 1 });
      return;
    }
    this.setState({ filterValue, dataSource: [], page: 0 }, () => {
      void this.loadPage();
    });
  };

  handleClear = () => {
    const { direction, value, local } = this.props;
    if (isLocalDataSource(value.include, direction, local)) {
      this.setState({ filterValue: "", page: 1 });
      return;
    }
    this.setState({ filterValue: "", dataSource: [], page: 0 }, () => {
      void this.loadPage();
    });
  };

  handlePageChange = (page: number) => {
    const { direction, value, local } = this.props;

    if (isLocalDataSource(value.include, direction, local)) {
      this.setState({ page });
      return;
    }

    void this.loadPage(page);
  };

  matchFilter = (item: TransferFilterItem) => {
    const { filterValue } = this.state;

    return (
      (item.title &&
        item.title.toLowerCase().indexOf(filterValue.trim().toLowerCase()) >=
          0) ||
      searchByArticle(filterValue, item)
    );
  };

  getTotalCount(filteredItems: any[]) {
    const { value, direction, local } = this.props;
    const { count } = this.state;

    if (isLocalDataSource(value.include, direction, local))
      return filteredItems.length;

    if (direction === "left") return count;

    if (value.include === null) return 0;
    if (value.include.length === 0) return count;

    return value.include.length;
  }

  renderItem = (item: TransferFilterItem): RenderedItem => {
    const { render = defaultRender } = this.props;
    const renderResult: RenderResult = render(item);
    const isRenderResultPlain = isRenderResultPlainObject(renderResult);

    return {
      renderedText: isRenderResultPlain
        ? (renderResult as RenderResultObject).value
        : (renderResult as string),
      renderedEl: isRenderResultPlain
        ? (renderResult as RenderResultObject).label
        : (renderResult as ReactElement),
      item
    };
  };

  render() {
    const { filterValue, dataSource, expandedKeys, loading } = this.state;
    const {
      prefixCls,
      titleText,
      selectedText,
      checkedKeys,
      disabled,
      showSearch,
      actions,
      showSelectAll,
      type,
      virtual,
      onItemsSelect
    } = this.props;

    // Get filtered, checked item list

    const filteredItems = this.getFilteredItems(dataSource);
    this.updatePresentation(filteredItems);
    const totalCount =
      type === "list" ? this.getTotalCount(filteredItems) : null;

    // List Body

    const listBody = this.getListBody(
      prefixCls,
      filterValue,
      filteredItems,
      expandedKeys,
      checkedKeys,
      loading,
      showSearch,
      disabled,
      type,
      virtual
    );

    // List Footer

    const checkAllCheckbox = this.getCheckBox(
      filteredItems,
      onItemsSelect!,
      showSelectAll,
      disabled
    );

    // Render

    return (
      <div className={`${prefixCls}-container`}>
        {/* Title */}
        <div className={`${prefixCls}-title`}>
          <span className={`${prefixCls}-title-text`}>{titleText}</span>
          <div>{actions}</div>
        </div>
        <div className={prefixCls}>
          {/* Header */}
          <div className={`${prefixCls}-header`}>
            {checkAllCheckbox}
            <span className={`${prefixCls}-header-selected`}>
              {selectedText}: {checkedKeys.length}
              {totalCount !== null && ` / ${totalCount}`}
            </span>
          </div>

          {/* Body */}
          {listBody}
        </div>
      </div>
    );
  }
}
