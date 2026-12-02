import ListItem from "./ListItem";
import SkeletonListItem from "@/components/Transfer/components/SkeletonListItem";

import { Component, Fragment } from "react";
import { Pagination } from "antd";
import clsx from "clsx";
import { ListTree } from "./ListTree";
import { isLocalDataSource } from "../helper";

import type { FC, ReactNode } from "react";
import type { PaginationType } from "antd/es/transfer/interface";
import type { TransferListProps } from "./List";
import type { GroupRow } from "../grouping";
import type { ICheckedItem, TransferFilterItem } from "../types";

type PartialTransferListProps = Omit<TransferListProps, "checkedKeys" | "type">;

export interface TransferListBodyProps extends PartialTransferListProps {
  filteredItems: TransferFilterItem[];
  ref: any;
  totalItemsCount: number;
  checkedKeys: string[];
  loading?: boolean;
  type?: "tree" | "list";
  pagination?: PaginationType;
  loadTreeData?: any;
  expandedKeys?: string[];
  disabledKeys?: string[];
  enabledKeys?: string[];
  disableAll?: boolean;
  virtual?: boolean;
  groupRows?: Array<GroupRow<TransferFilterItem>> | null;
  onItemDoubleClick?: (item: TransferFilterItem) => void;
  onToggleGroup?: (id: string) => void;
  onExpandedKeysChange?: (keys: string[]) => void;
  onPageChange?: (page: number) => void;
}

interface TransferListBodyState {
  current: number;
}

const parsePagination = (
  pagination?: PaginationType
): Extract<PaginationType, object> | null => {
  if (!pagination) {
    return null;
  }

  const defaultPagination = {
    pageSize: 100
  };

  if (typeof pagination === "object") {
    return {
      ...defaultPagination,
      ...pagination
    };
  }

  return defaultPagination;
};

class ListBody extends Component<TransferListBodyProps, TransferListBodyState> {
  state = {
    current: 1
  };

  onItemSelect = (item: TransferFilterItem) => {
    const { onItemSelect, checkedKeys } = this.props;
    const checked = checkedKeys.indexOf(item.key) >= 0;
    onItemSelect(
      {
        key: item.key,
        title: item.title!,
        ...(item?.article ? { article: item?.article } : {})
      },
      !checked
    );
  };

  onItemsSelect = (items: ICheckedItem[], checked: boolean) => {
    this.props.onItemsSelect?.(items, checked);
  };

  resetPage = () => {
    this.setState({ current: 1 });
  };

  onPageChange = (current: number) => {
    this.setState({ current });
    this.props.onPageChange?.(current);
  };

  getItems = () => {
    const { filteredItems, direction, value, local, groupRows } = this.props;
    const { current } = this.state;
    const page = groupRows ?? filteredItems;

    if (groupRows || isLocalDataSource(value.include, direction, local)) {
      return page.slice((current - 1) * 100, current * 100);
    }
    return filteredItems;
  };

  render() {
    const { current } = this.state;
    const {
      prefixCls,
      filteredItems,
      expandedKeys,
      checkedKeys,
      disabled: globalDisabled,
      loading,
      disabledKeys,
      disableAll,
      enabledKeys,
      type,
      virtual,
      pagination,
      loadTreeData,
      totalItemsCount,
      groupRows,
      onItemDoubleClick,
      onToggleGroup,
      onExpandedKeysChange
    } = this.props;

    let paginationNode: ReactNode = null;

    const enabledSet = new Set(enabledKeys);
    const disabledSet = new Set(disabledKeys);
    const mergedPagination = parsePagination(pagination);
    const displayItems = this.getItems();
    // An empty virtual tree is still as tall as the list, so a skeleton
    // rendered after it is clipped. Show the skeleton in its place.
    const initialLoading = Boolean(loading && filteredItems.length === 0);

    if (type !== "tree" && mergedPagination) {
      paginationNode = (
        <Pagination
          simple={true}
          size="small"
          disabled={globalDisabled}
          className={`${prefixCls}-pagination`}
          total={totalItemsCount}
          current={current}
          onChange={this.onPageChange}
          {...mergedPagination}
        />
      );
    }

    return (
      <>
        <ul
          className={clsx(
            `${prefixCls}-content`,
            virtual &&
              type === "tree" &&
              !initialLoading &&
              `${prefixCls}-content-virtual`
          )}
        >
          {type === "tree" && !initialLoading ? (
            <ListTree
              checkedKeys={checkedKeys}
              disabledKeys={disabledKeys!}
              disableAll={disableAll!}
              enabledKeys={enabledKeys!}
              filteredItems={filteredItems}
              loadData={loadTreeData}
              expandedKeys={expandedKeys!}
              virtual={virtual}
              onItemSelect={this.onItemSelect}
              onItemsSelect={this.onItemsSelect}
              onItemDoubleClick={onItemDoubleClick}
              onExpandedKeysChange={onExpandedKeysChange}
            />
          ) : (
            displayItems.map(entry => {
              const row = groupRows
                ? (entry as (typeof groupRows)[number])
                : null;
              const item = row ? row.item : (entry as TransferFilterItem);
              item.key = item.key ?? item.id;

              const disabled = disableAll
                ? !enabledSet.has(item.key)
                : disabledSet.has(item.key);

              const checked = checkedKeys.indexOf(item.key) >= 0;

              return (
                <Fragment key={item.key}>
                  <ListItem
                    disabled={globalDisabled || disabled}
                    item={item}
                    checked={checked}
                    prefixCls={prefixCls}
                    marker={row?.marker}
                    tag={row?.tag}
                    onClick={this.onItemSelect}
                    onDoubleClick={onItemDoubleClick}
                    onToggleGroup={onToggleGroup}
                  />
                  {row?.dividerAfter && <li className="dw-group-divider" />}
                </Fragment>
              );
            })
          )}
          {loading && (
            <SkeletonListItem count={filteredItems.length === 0 ? 10 : 2} />
          )}
        </ul>
        {paginationNode}
      </>
    );
  }
}

const ListBodyWrapper: FC<TransferListBodyProps> = props => (
  <ListBody {...props} />
);

export default ListBodyWrapper;
