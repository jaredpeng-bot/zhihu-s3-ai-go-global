import { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  ListFilter,
  MoreHorizontal,
  Plus,
  Search,
  X,
  ArrowUpRight,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Button } from "./ui/button";
import { stageLabels, type Customer, type CustomerStage } from "../data";

export function Stage({ stage }: { stage: CustomerStage }) {
  return (
    <span className={"stage stage-" + stage}>
      <i />
      {stageLabels[stage] || stage}
    </span>
  );
}
export function CompanyAvatar({
  name,
  large = false,
}: {
  name: string;
  large?: boolean;
}) {
  return (
    <span
      className={"company-avatar " + (large ? "large" : "")}
      data-letter={name.charCodeAt(0) % 4}
    >
      {name
        .split(" ")
        .map((v) => v[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export interface SavedView {
  id: string;
  name: string;
  country: string;
  stage: string;
  search: string;
  sorting: SortingState;
  visibility: VisibilityState;
}
export function CustomerTable({
  customers,
  onSelect,
  onAdd,
  onBulk,
  onStage,
  notify,
  savedViews,
  onSaveViews,
}: {
  customers: Customer[];
  onSelect: (c: Customer) => void;
  onAdd: () => void;
  onBulk: (ids: string[], stage: CustomerStage) => void;
  onStage: (c: Customer, stage: CustomerStage) => void;
  notify: (text: string) => void;
  savedViews: SavedView[];
  onSaveViews: (views: SavedView[]) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]),
    [visibility, setVisibility] = useState<VisibilityState>({
      email: false,
      owner: false,
    }),
    [selection, setSelection] = useState({}),
    [search, setSearch] = useState(""),
    [view, setView] = useState("all"),
    [country, setCountry] = useState("all"),
    [stage, setStage] = useState("all");
  function chooseView(id: string) {
    setView(id);
    const saved = savedViews.find((v) => v.id === id);
    if (saved) {
      setCountry(saved.country);
      setStage(saved.stage);
      setSearch(saved.search);
      setSorting(saved.sorting);
      setVisibility(saved.visibility);
    } else {
      setCountry("all");
      setStage("all");
      setSearch("");
      setSorting([]);
    }
  }
  const columns = useMemo<ColumnDef<Customer>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="选择当前页客户"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={"选择 " + row.original.name}
            checked={row.getIsSelected()}
            onClick={(e) => e.stopPropagation()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      },
      {
        accessorKey: "name",
        header: "公司名称",
        cell: ({ row }) => (
          <div className="company-cell">
            <CompanyAvatar name={row.original.name} />
            <div>
              <button
                className="record-name"
                onClick={() => onSelect(row.original)}
              >
                {row.original.name}
              </button>
              <small>{row.original.domain}</small>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "country",
        header: "国家 / 地区",
        cell: ({ row }) => (
          <span className="country-cell">
            <span className="country-code">{row.original.flag}</span>
            {row.original.country}
          </span>
        ),
      },
      {
        accessorKey: "contact",
        header: "联系人",
        cell: ({ row }) => (
          <span className="contact-cell">
            <span className="mini-avatar">{row.original.contact[0]}</span>
            {row.original.contact}
          </span>
        ),
      },
      {
        accessorKey: "stage",
        header: "客户阶段",
        cell: ({ row }) => (
          <select
            aria-label={row.original.name + " 客户阶段"}
            className={"inline-stage stage-" + row.original.stage}
            value={row.original.stage}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) =>
              onStage(row.original, e.target.value as CustomerStage)
            }
          >
            {Object.entries(stageLabels).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
        ),
      },
      {
        accessorKey: "score",
        header: "匹配度",
        cell: ({ getValue }) => (
          <span className="score-cell">
            <span className="score-track">
              <i style={{ width: getValue<number>() + "%" }} />
            </span>
            {getValue<number>() || "—"}
          </span>
        ),
      },
      {
        accessorKey: "lastActivity",
        header: "最近活动",
        cell: ({ getValue }) => (
          <span className="muted tabular">
            {getValue<string>().replace("2026-", "")}
          </span>
        ),
      },
      { accessorKey: "category", header: "产品兴趣" },
      { accessorKey: "email", header: "邮箱" },
      { accessorKey: "owner", header: "负责人" },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <button
            aria-label={"查看 " + row.original.name}
            className="row-action"
            onClick={() => onSelect(row.original)}
          >
            <ArrowUpRight size={16} />
          </button>
        ),
      },
    ],
    [onSelect, onStage],
  );
  const data = useMemo(
    () =>
      customers.filter(
        (c) =>
          (view === "all" ||
            (view === "focus" && c.score >= 85) ||
            (view === "following" && c.stage === "contacted") ||
            (view === "archived" && c.stage === "archived") ||
            savedViews.some((v) => v.id === view)) &&
          (country === "all" || c.country === country) &&
          (stage === "all" || c.stage === stage),
      ),
    [customers, view, country, stage, savedViews],
  );
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility: visibility,
      rowSelection: selection,
      globalFilter: search,
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    onGlobalFilterChange: setSearch,
    getRowId: (r) => r.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });
  const selected = table.getSelectedRowModel().rows.map((r) => r.original.id);
  function exportCsv() {
    const rows = table.getFilteredRowModel().rows.map((r) => r.original);
    const quote = (v: unknown) =>
      '"' + String(v ?? "").replaceAll('"', '""') + '"';
    const csv =
      "\uFEFF" +
      [
        ["公司", "国家", "联系人", "阶段", "邮箱"],
        ...rows.map((c) => [
          c.name,
          c.country,
          c.contact,
          stageLabels[c.stage],
          c.email,
        ]),
      ]
        .map((row) => row.map(quote).join(","))
        .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "zhihai-customers.csv";
    a.click();
    URL.revokeObjectURL(url);
    notify("已导出当前筛选结果");
  }
  return (
    <div className="data-workspace">
      <div className="view-tabs" role="tablist" aria-label="客户视图">
        {[
          ["all", "全部客户", customers.length],
          ["focus", "重点跟进", customers.filter((c) => c.score >= 85).length],
          [
            "following",
            "跟进中",
            customers.filter((c) => c.stage === "contacted").length,
          ],
          ["archived", "已归档", null],
          ...savedViews.map((s) => [s.id, s.name, null]),
        ].map(([id, label, count]) => (
          <button
            role="tab"
            aria-selected={view === id}
            key={id}
            className={view === id ? "active" : ""}
            onClick={() => chooseView(String(id))}
          >
            {label}
            {count !== null && <span>{count}</span>}
          </button>
        ))}
        <button
          className="new-view"
          aria-label="保存当前视图"
          onClick={() => {
            const id = "view-" + Date.now(),
              name = "自定义视图 " + (savedViews.length + 1);
            onSaveViews([
              ...savedViews,
              { id, name, country, stage, search, sorting, visibility },
            ]);
            setView(id);
            notify("视图与筛选已保存到当前项目");
          }}
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="table-toolbar">
        <div className="table-search">
          <Search size={15} />
          <input
            aria-label="搜索客户"
            placeholder="搜索公司、联系人或国家…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              className="icon-button"
              aria-label="清空搜索"
              onClick={() => setSearch("")}
            >
              <X size={13} />
            </button>
          )}
        </div>
        <div className="toolbar-right">
          <Dropdown.Root>
            <Dropdown.Trigger asChild>
              <Button size="sm">
                <ListFilter />
                筛选
                {(country !== "all" || stage !== "all") && (
                  <span className="filter-dot" />
                )}
              </Button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content className="dropdown filter-menu" align="end">
                <p>筛选客户</p>
                <label>
                  国家 / 地区
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  >
                    <option value="all">全部国家</option>
                    {[...new Set(customers.map((c) => c.country))].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  客户阶段
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                  >
                    <option value="all">全部阶段</option>
                    {Object.entries(stageLabels).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="sm"
                  onClick={() => {
                    setCountry("all");
                    setStage("all");
                  }}
                >
                  清除筛选
                </Button>
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
          <Button
            size="sm"
            onClick={() =>
              setSorting([{ id: "score", desc: sorting[0]?.desc !== true }])
            }
          >
            <ArrowDown />
            排序
          </Button>
          <Dropdown.Root>
            <Dropdown.Trigger asChild>
              <Button size="sm">
                <Columns3 />
                显示列
                <ChevronDown />
              </Button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content className="dropdown" align="end">
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.id !== "select" && c.id !== "actions")
                  .map((column) => (
                    <Dropdown.CheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(v) => column.toggleVisibility(v)}
                      className="dropdown-item"
                    >
                      <span>{column.getIsVisible() ? "✓" : "　"}</span>
                      {String(column.columnDef.header)}
                    </Dropdown.CheckboxItem>
                  ))}
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
          <Button size="icon" aria-label="导出客户 CSV" onClick={exportCsv}>
            <Download />
          </Button>
        </div>
      </div>
      {(country !== "all" || stage !== "all") && (
        <div className="active-filters">
          {country !== "all" && (
            <button onClick={() => setCountry("all")}>
              {country}
              <X size={12} />
            </button>
          )}
          {stage !== "all" && (
            <button onClick={() => setStage("all")}>
              {stageLabels[stage as CustomerStage]}
              <X size={12} />
            </button>
          )}
        </div>
      )}
      {selected.length > 0 && (
        <div className="bulk-bar">
          <span>已选择 {selected.length} 家客户</span>
          <Button
            size="sm"
            onClick={() => {
              onBulk(selected, "contacted");
              setSelection({});
            }}
          >
            标记跟进中
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onBulk(selected, "archived");
              setSelection({});
            }}
          >
            归档
          </Button>
          <button className="text-button" onClick={() => setSelection({})}>
            取消选择
          </button>
        </div>
      )}
      <div className="table-scroll">
        <table className="business-table">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th key={header.id} className={"column-" + header.column.id}>
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button onClick={header.column.getToggleSortingHandler()}>
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                        <ArrowUpDown size={11} />
                      </button>
                    ) : (
                      flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} data-selected={row.getIsSelected()}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className={"column-" + cell.column.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.getRowModel().rows.length && (
          <div className="empty-state">
            <Search size={27} />
            <h3>没有找到符合条件的客户</h3>
            <p>调整搜索或筛选，也可以添加新的客户。</p>
            <Button
              onClick={() => {
                setSearch("");
                setCountry("all");
                setStage("all");
                setView("all");
              }}
            >
              清除筛选
            </Button>
            <Button onClick={onAdd}>添加客户</Button>
          </div>
        )}
      </div>
      <div className="table-footer">
        <span>
          {table.getFilteredRowModel().rows.length} 家客户{" "}
          <span className="footer-separator">·</span>{" "}
          匹配度为示例规则分值，非信用评级
        </span>
        <div>
          <span>
            {table.getState().pagination.pageIndex + 1} /{" "}
            {Math.max(1, table.getPageCount())}
          </span>
          <Button
            size="icon"
            aria-label="上一页"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon"
            aria-label="下一页"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
