import { useEffect, useState } from "react";
import { ArrowRight, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import { CustomerTable, CompanyAvatar, Stage } from "./customer-table";
import {
  sampleCustomers,
  stageLabels,
  formatMoney,
  type Customer,
} from "../data";
import { Onboarding } from "./onboarding";
import type { ProjectView, TradeEngine } from "../engine";

export type Entity = { type: "customer" | "supplier" | "order"; id: string };
export type Actions = {
  open: (e: Entity) => void;
  quote: (id: string) => void;
  workflow: (nav: string, tab?: string, id?: string) => void;
  focus: (role: string) => void;
  notify: (s: string) => void;
  go: (page: string) => void;
};
export function Empty({
  title,
  description,
  action,
  onClick,
}: {
  title: string;
  description: string;
  action?: string;
  onClick?: () => void;
}) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <p>{description}</p>
      {action && (
        <Button variant="default" onClick={onClick}>
          {action}
          <ArrowRight size={14} />
        </Button>
      )}
    </div>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: [string, string][];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <nav className="view-tabs" aria-label="业务子模块">
      {items.map(([id, label]) => (
        <button
          key={id}
          className={value === id ? "active" : ""}
          aria-current={value === id ? "page" : undefined}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
export function CustomerWorkspace({
  view,
  engine,
  customers,
  actions,
  onAdd,
  onImport,
  initialTab,
}: {
  view: ProjectView;
  engine: TradeEngine;
  customers: Customer[];
  actions: Actions;
  onAdd: () => void;
  onImport: () => void;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(
      initialTab || (customers.length ? "customers" : "methods"),
    ),
    [preview, setPreview] = useState(false),
    [keywords, setKeywords] = useState(""),
    [queries, setQueries] = useState("");
  const currentMarket = view.onboarding.marketConfirmed
    ? view.markets.find((m) => m.id === view.state.marketId)
    : null;
  const currentCategory = view.onboarding.categoryConfirmed
    ? view.categories.find((c) => c.id === view.state.categoryId)
    : null;
  const call = (name: string, ...args: any[]) => {
    try {
      return engine.invoke(name, ...args);
    } catch (e) {
      actions.notify((e as Error).message);
    }
  };
  const outreachDraft = currentCategory
    ? `Hi [Name],\nWe are preparing ${currentCategory.en || currentCategory.name} sourcing for ${currentMarket?.en || currentMarket?.name || "your market"}. MOQ, specifications and lead time will be confirmed in writing before any order. Would a brief specification sheet be helpful?`
    : `Hi [Name],\nWe are exploring B2B supply cooperation. Specifications, MOQ and lead time will be confirmed in writing before any quote. Would you like to connect?`;
  return (
    <>
      <Tabs
        items={[
          ["methods", "运营教获客"],
          ["customers", "客户管理"],
          ["inquiry", "询盘"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "methods" && (
        <section className="surface task-surface">
          <span className="eyebrow">DISCOVER WITH INTENT</span>
          <h2>三步找对客户，草稿确认后再联系。</h2>
          <p>
            当前方向：{currentCategory ? currentCategory.name : "待确认品类"}
            {currentMarket ? ` · ${currentMarket.name}` : ""}。
            下方只生成检索式与联系草稿，不自动发信，也不声称已找到真实买家。
          </p>
          <ol className="guide-steps">
            <li>在 Facebook 群组 / LinkedIn / Google 用下方检索式找目标买家或分销商。</li>
            <li>核对对方官网、社媒活跃度与采购品类，再手工录入“客户管理”。</li>
            <li>复制下方联系草稿，补齐真实规格后由你本人发送。</li>
          </ol>
          <label className="field">
            产品 / 客户关键词
            <input
              className="input"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder={
                currentCategory
                  ? `例如：${currentCategory.name} 经销商`
                  : "例如：宠物牵引绳 经销商"
              }
            />
          </label>
          <Button
            variant="default"
            disabled={!keywords.trim() && !currentCategory}
            onClick={() => {
              const kw = (
                keywords.trim() ||
                currentCategory?.en ||
                currentCategory?.name ||
                ""
              ).trim();
              const region = currentMarket?.en || currentMarket?.name || "";
              setQueries(
                [
                  `${kw} ${region} importer distributor`.trim(),
                  `${kw} ${region} wholesale buyer contact`.trim(),
                  `site:facebook.com "${kw}" wholesale OR retail`.trim(),
                ].join("\n"),
              );
            }}
          >
            生成检索清单
            <Search size={14} />
          </Button>
          {queries && (
            <>
              <pre className="query-output">{queries}</pre>
              <div className="inline-actions">
                <Button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(queries)
                      .then(() => actions.notify("检索式已复制"))
                      .catch(() => actions.notify("请手动复制检索式"))
                  }
                >
                  复制检索式
                </Button>
                <Button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(outreachDraft)
                      .then(() => actions.notify("联系草稿已复制（不会自动发送）"))
                      .catch(() => actions.notify("请手动复制草稿"))
                  }
                >
                  复制英文联系草稿
                </Button>
              </div>
            </>
          )}
          <div className="inline-actions">
            <button
              className="text-button"
              onClick={() => actions.focus("ops")}
            >
              向运营询问平台获客方法
            </button>
            <button
              className="text-button"
              onClick={() => setTab("customers")}
            >
              前往客户管理录入买家 →
            </button>
          </div>
        </section>
      )}
      {tab === "customers" && (
        <>
          <div className="table-toolbar">
            <span className="toolbar-caption">
              {preview
                ? "只读示例预览 · 不写入当前项目"
                : `${customers.length} 家 · 当前项目（阶段与归档在表格字段中筛选）`}
            </span>
            <div className="inline-actions">
              <Button onClick={() => setPreview(!preview)}>
                {preview ? "返回真实客户" : "只读示例"}
              </Button>
              <Button onClick={onImport}>导入 CSV</Button>
              <Button variant="default" onClick={onAdd}>
                <Plus size={14} />
                添加客户
              </Button>
            </div>
          </div>
          {preview ? (
            <>
              <p className="data-notice">
                以下公司、联系人和评分均为虚构示例；无法创建报价或变更阶段。
              </p>
              <div className="table-scroll">
                <table className="business-table">
                  <thead>
                    <tr>
                      <th>示例公司</th>
                      <th>国家</th>
                      <th>联系人</th>
                      <th>阶段</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sampleCustomers.map((c) => (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td>{c.country}</td>
                        <td>{c.contact}</td>
                        <td>{stageLabels[c.stage]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <CustomerTable
              customers={customers.filter((c) => !c.sample)}
              onSelect={(c) => actions.open({ type: "customer", id: c.id })}
              onAdd={onAdd}
              onBulk={(ids, stage) => call("bulkStatus", ids, stage)}
              onStage={(c, stage) => call("updateCustomer", c.id, { stage })}
              notify={actions.notify}
              savedViews={view.state.uiV2?.savedViews || []}
              onSaveViews={(v) => call("saveViews", v)}
            />
          )}
        </>
      )}
      {tab === "inquiry" && (
        <section className="surface task-surface">
          <h2>从原始询盘开始核验与沟通。</h2>
          <p>
            保留买家原话、来源与付款条件，诊断与话术草稿进入同一个客户档案。已有客户资料不会因查看而被示例覆盖。
          </p>
          {customers.length ? (
            <>
              <label className="field">
                选择真实客户
                <select
                  className="input"
                  aria-label="询盘客户"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      call("pickCustomer", e.target.value);
                      actions.workflow("acquire", "inquiry");
                    }
                  }}
                >
                  <option value="">请选择</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button variant="default" onClick={() => actions.focus("sales")}>
                与业务员核对询盘与回复草稿
              </Button>
            </>
          ) : (
            <Empty
              title="暂无客户询盘"
              description="先在客户管理录入真实客户，再粘贴原始询盘与沟通需求。"
              action="添加客户"
              onClick={onAdd}
            />
          )}
        </section>
      )}
    </>
  );
}
export function SupplierWorkspace({
  view,
  actions,
  onAdd,
}: {
  view: ProjectView;
  actions: Actions;
  onAdd: () => void;
}) {
  const [tab, setTab] = useState("discover"),
    [query, setQuery] = useState(""),
    [regionHint, setRegionHint] = useState(""),
    [planOpen, setPlanOpen] = useState(false);
  // 旧「样品与核验」入口并入供应商管理/详情，不再保留独立标签。
  const activeTab = tab === "samples" ? "manage" : tab;
  const currentMarket = view.onboarding.marketConfirmed
    ? view.markets.find((m) => m.id === view.state.marketId)
    : null;
  const currentCategory = view.onboarding.categoryConfirmed
    ? view.categories.find((c) => c.id === view.state.categoryId)
    : null;
  const list = view.state.suppliers.filter((s: any) =>
    (s.name + " " + s.belt).toLowerCase().includes(query.toLowerCase()),
  );
  const productLabel = currentCategory?.name || "当前产品（请先在市场与选品确认）";
  const productEn = currentCategory?.en || "target product";
  const marketLabel = currentMarket?.name || "目标市场（待确认）";
  const beltHint = regionHint.trim() || currentCategory?.belt || "义乌 / 宁波 / 东莞 / 深圳（按实际品类核对）";
  const searchKeywords = [
    `${currentCategory?.name || "产品名"} 源头工厂 定制 OEM ${regionHint.trim()}`.trim(),
    `${currentCategory?.name || "产品名"} 外贸出口 工厂 支持小单打样`,
    `${productEn} manufacturer OEM low MOQ ${currentMarket?.en || ""}`.trim(),
  ].join("\n");
  const rfqDraft = `您好，我们正在为 ${marketLabel} 寻找 ${productLabel} 合作工厂。\n请提供以下书面信息（用于比选，不代表正式下单）：\n1. 100 / 500 / 1000 件阶梯单价（注明是否含税、含出口外箱）\n2. 定制 Logo / 包装的最小起订量（MOQ）\n3. 打样费用、打样周期及量产交期\n4. 现有出口检测或合规资料（如适用：${currentMarket?.certReq?.join(" / ") || "按目标国要求核对"}）\n\n---\nEnglish RFQ Draft (Manual send only):\nHi, we are sourcing ${productEn} for ${currentMarket?.en || "export"}. Could you share tiered pricing (100/500/1000 pcs), custom MOQ, sample fee & lead time, mass production lead time, and available compliance test reports?`;
  return (
    <>
      <Tabs
        items={[
          ["discover", "发现与比选"],
          ["manage", "供应商管理"],
        ]}
        value={activeTab}
        onChange={setTab}
      />
      {activeTab === "discover" && (
        <section className="surface task-surface supplier-guide">
          <div className="section-heading">
            <div>
              <span className="eyebrow">SUPPLIER SOURCING GUIDE</span>
              <h2>按产品反推找厂方案与询价草稿</h2>
            </div>
            <Button
              variant="default"
              size="sm"
              onClick={() => setPlanOpen((v) => !v)}
            >
              {planOpen ? "收起寻找方案" : "生成寻找方案"}
            </Button>
          </div>
          <p>
            当前方向：<b>{productLabel}</b> → <b>{marketLabel}</b>。
            当前未接入实时供应商搜索接口，不伪造“已找到 N 家工厂”，仅提供检索方法、产业带线索与可复制询价草稿。
          </p>
          {planOpen && (
            <div className="sourcing-plan">
              <div className="record-properties">
                <div>
                  <dt>建议寻找类型</dt>
                  <dd>支持小单打样、有外贸出口或 OEM 经验的源头工厂</dd>
                </div>
                <div>
                  <dt>推荐平台与渠道</dt>
                  <dd>1688 找工厂 / Alibaba / 行业展会 / 产业带实地或视频验厂</dd>
                </div>
                <div>
                  <dt>参考产业带</dt>
                  <dd>{beltHint}（请按实际材质与工艺核实）</dd>
                </div>
              </div>
              <label className="field">
                选填地域 / 产业带关键词
                <input
                  className="input"
                  aria-label="选填地域"
                  value={regionHint}
                  onChange={(e) => setRegionHint(e.target.value)}
                  placeholder="例如：宁波、东莞、义乌"
                />
              </label>
              <div>
                <small className="inline-note">检索关键词（中/英）</small>
                <pre className="query-output">{searchKeywords}</pre>
              </div>
              <div>
                <small className="inline-note">
                  联系与询价草稿（人工核对后发送，不自动外发）
                </small>
                <pre className="query-output">{rfqDraft}</pre>
              </div>
              <div className="inline-actions">
                <Button
                  size="sm"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(searchKeywords)
                      .then(() => actions.notify("找厂关键词已复制"))
                      .catch(() => actions.notify("请手动复制关键词"))
                  }
                >
                  复制关键词
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(rfqDraft)
                      .then(() => actions.notify("询价草稿已复制（不会自动发送）"))
                      .catch(() => actions.notify("请手动复制询价草稿"))
                  }
                >
                  复制询价草稿
                </Button>
                <button
                  className="text-button"
                  onClick={() => actions.focus("sales")}
                >
                  让业务员协助调整询价清单
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {activeTab === "discover" && (
        <p className="inline-note">
          本页只帮助寻找与询价；需要录入工厂时，请切到「供应商管理」新建。
        </p>
      )}
      {activeTab === "manage" && (
        <>
      <div className="table-toolbar">
        <label className="search-field">
          <Search size={14} />
          <input
            aria-label="搜索供应商"
            placeholder="名称 / 地域"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Button variant="default" onClick={onAdd}>
          <Plus size={14} />
          添加供应商
        </Button>
      </div>
      {list.length ? (
        <div className="table-scroll">
          <table className="business-table">
            <thead>
              <tr>
                <th>供应商</th>
                <th>所在地</th>
                <th>单价 / MOQ</th>
                <th>来源与核验</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s: any) => {
                const isPrimary = s.id === view.state.supplierId;
                const isVerified = isPrimary && !!view.state.approvals?.factLock;
                return (
                  <tr key={s.id}>
                    <td>
                      <b>{s.name}</b>
                      <small className="cell-sub">
                        {s.sample
                          ? "示例（只读）"
                          : isVerified
                            ? "已确认且已核验"
                            : isPrimary
                              ? "首选 · 待核验"
                              : "候选"}
                      </small>
                    </td>
                    <td>{s.belt}</td>
                    <td>
                      {s.price == null ? "待核价" : formatMoney(s.price, "CNY")}{" "}
                      / {s.moq ?? "待核验"}
                    </td>
                    <td>
                      {s.source || "待核验"}
                      <small className="cell-sub">{s.cert}</small>
                    </td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() =>
                          actions.open({ type: "supplier", id: s.id })
                        }
                      >
                        查看与核验
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title="暂无供应商记录"
          description="请用上方寻找方案检索并联系工厂，收到书面回复后手动录入候选；未知单价与交期留空，不补 0。"
          action="添加供应商"
          onClick={onAdd}
        />
      )}
        </>
      )}
    </>
  );
}
export function OrderWorkspace({
  view,
  actions,
  customers,
}: {
  view: ProjectView;
  actions: Actions;
  customers: Customer[];
}) {
  const [tab, setTab] = useState("drafts"),
    [buyer, setBuyer] = useState("");
  const drafts = Object.values<any>(view.state.uiV2?.quoteDrafts || {});
  return (
    <>
      <Tabs
        items={[
          ["drafts", "报价草稿"],
          ["orders", "订单追踪"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="table-toolbar">
        <label className="field compact-field">
          报价客户
          <select
            aria-label="报价客户"
            value={buyer}
            onChange={(e) => setBuyer(e.target.value)}
          >
            <option value="">请选择客户</option>
            {customers
              .filter((c) => !c.sample)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <Button
          variant="default"
          disabled={!buyer}
          onClick={() => actions.quote(buyer)}
        >
          <Plus size={14} />
          创建报价
        </Button>
      </div>
      {tab === "drafts" &&
        (drafts.length ? (
          <div className="table-scroll">
            <table className="business-table">
              <thead>
                <tr>
                  <th>客户</th>
                  <th>更新时间</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.customerId}>
                    <td>
                      {customers.find((c) => c.id === d.customerId)?.name ||
                        "关联缺失"}
                    </td>
                    <td>{new Date(d.updatedAt).toLocaleString()}</td>
                    <td>草稿 · 未批准</td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() => actions.quote(d.customerId)}
                      >
                        继续报价
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="从客户开始第一份报价"
            description="无需先完成核价即可保存草稿；正式批准仍需供应商、成本、询盘与风控核验。"
          />
        ))}
      {tab === "orders" &&
        (view.state.orders.length ? (
          <div className="table-scroll">
            <table className="business-table">
              <thead>
                <tr>
                  <th>订单</th>
                  <th>客户</th>
                  <th>下一节点</th>
                  <th>发货日期</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {view.state.orders.map((o: any) => (
                  <tr key={o.id}>
                    <td>
                      {o.id}
                      <small className="cell-sub">
                        {o.sample ? "示例" : "用户记录"}
                      </small>
                    </td>
                    <td>{o.buyer}</td>
                    <td>
                      {o.nodes.find((n: any) => !n.done)?.name || "已结案"}
                    </td>
                    <td>{o.shipDate || "待确认"}</td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() =>
                          actions.open({ type: "order", id: o.id })
                        }
                      >
                        查看订单
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="暂无批准订单"
            description="报价草稿经用户批准后，沿原有规则生成订单与物流节点。"
          />
        ))}
    </>
  );
}
export function OverviewV3({
  view,
  actions,
  engine,
}: {
  view: ProjectView;
  actions: Actions;
  engine?: TradeEngine;
}) {
  const next = !view.state.memory.known.includes("budget")
    ? "profile"
    : !view.onboarding.categoryConfirmed
      ? "markets"
      : !view.state.supplierId
        ? "suppliers"
        : !view.state.customers.length
          ? "customers"
          : "orders";
  return (
    <>
      <section className="surface task-surface overview-next">
        <span className="eyebrow">NEXT ACTION</span>
        <h2>
          {next === "profile"
            ? "先把你的个人约束说明白。"
            : next === "markets"
              ? "确认适合当前条件的方向。"
              : next === "suppliers"
                ? "核实供应能力，再准备报价。"
                : next === "customers"
                  ? "把找到的客户记录下来。"
                  : "继续跟进报价与订单。"}
        </h2>
        <p>每一步共享同一份项目资料。</p>
        <Button variant="default" onClick={() => actions.go(next)}>
          继续下一步
          <ArrowRight size={14} />
        </Button>
      </section>
      <div className="summary-strip">
        <div>
          <span>真实客户</span>
          <strong>
            {view.state.customers.filter((c: any) => !c.sample).length}
          </strong>
        </div>
        <div>
          <span>供应商记录</span>
          <strong>
            {view.state.suppliers.filter((s: any) => !s.sample).length}
          </strong>
        </div>
        <div>
          <span>已批准订单</span>
          <strong>
            {view.state.orders.filter((o: any) => !o.sample).length}
          </strong>
        </div>
      </div>
      <section className="surface task-surface">
        <div className="section-heading">
          <h3>总管提醒</h3>
          <button className="text-button" onClick={() => actions.focus("boss")}>
            与总管核对
          </button>
        </div>
        <NotificationList view={view} actions={actions} engine={engine} />
      </section>
    </>
  );
}
export function NotificationList({
  view,
  actions,
  engine,
}: {
  view: ProjectView;
  actions: Actions;
  engine?: TradeEngine;
}) {
  return (
    <div className="notification-list">
      {view.notifications.length ? (
        view.notifications.map((n) => (
          <button
            className="task-item"
            key={n.id}
            onClick={() => {
              engine?.invoke("markNotification", n.id);
              if (n.type === "global")
                actions.go(n.rule === "profile" ? "profile" : "markets");
              else if (n.entityId)
                actions.open({ type: n.type, id: n.entityId });
            }}
          >
            <span>
              <b>{n.title}</b>
              <small>{n.detail}</small>
            </span>
            <span className="tiny-label">
              {n.read ? "已读 · 待处理" : "待查看"}
            </span>
            <ArrowRight size={14} />
          </button>
        ))
      ) : (
        <p className="muted">暂无待处理提醒。新事件会按项目事实自动更新。</p>
      )}
    </div>
  );
}
export function MarketsV3({
  view,
  engine,
  actions,
}: {
  view: ProjectView;
  engine: TradeEngine;
  actions: Actions;
}) {
  const [tab, setTab] = useState("market");
  useEffect(() => {
    if (
      ["budget", "time", "english", "supply", "risk"].every((k) =>
        view.state.memory.known.includes(k),
      )
    ) {
      if (view.onboarding.step === 1) engine.invoke("confirmConstraints");
      else engine.invoke("onboardingStep", 2);
    }
  }, []);
  const products: any[] = view.state.uiV2?.products || [];
  const currentProductId: string | null = view.state.uiV2?.currentProductId || null;
  const activeProduct = products.find((p) => p.id === currentProductId) || null;
  const prodSuppliers = (view.state.uiV2?.productSuppliers || []).filter(
    (r: any) => !activeProduct || r.productId === activeProduct.id,
  );
  const prodCustomers = (view.state.uiV2?.productCustomers || []).filter(
    (r: any) => !activeProduct || r.productId === activeProduct.id,
  );
  const prodOrders = (view.state.orders || []).filter(
    (o: any) => !o.sample && (!activeProduct || o.productId === activeProduct.id),
  );
  const prodDrafts = Object.values<any>(view.state.uiV2?.quoteDrafts || {}).filter(
    (d: any) => !activeProduct || !d.productId || d.productId === activeProduct.id,
  );
  const unlinkedOrders = (view.state.orders || []).filter(
    (o: any) => !o.sample && !o.productId,
  );
  return (
    <>
      <section className="surface product-chain-bar">
        <div className="section-heading">
          <div className="inline-actions">
            <span className="eyebrow">PRODUCT WORKSPACE</span>
            {products.length > 0 ? (
              <select
                aria-label="切换当前产品"
                className="input compact-select"
                value={currentProductId || ""}
                onChange={(e) => {
                  try {
                    engine.invoke("selectProduct", e.target.value || null);
                  } catch (err) {
                    actions.notify((err as Error).message);
                  }
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.marketId ? ` · ${p.marketId}` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <small className="muted">待确认市场与品类后自动生成产品</small>
            )}
          </div>
          <Button
            size="sm"
            onClick={() => {
              const name = window.prompt("输入新产品名称（如：硅胶折叠碗）：");
              if (!name?.trim()) return;
              try {
                engine.invoke("createProduct", { name: name.trim() });
                actions.notify("已创建新产品并切换上下文");
              } catch (err) {
                actions.notify((err as Error).message);
              }
            }}
          >
            <Plus size={13} />
            新建产品
          </Button>
        </div>
        <div className="chain-steps" aria-label="产品业务链条">
          <button className="chain-pill" onClick={() => setTab("market")}>
            市场与品类：
            <b>
              {activeProduct?.name ||
                (view.onboarding.categoryConfirmed
                  ? view.categories.find((c) => c.id === view.state.categoryId)
                      ?.name
                  : "待确认")}
            </b>
          </button>
          <span className="chain-sep">→</span>
          <button className="chain-pill" onClick={() => actions.go("suppliers")}>
            供应商：<b>{prodSuppliers.length} 家</b>
          </button>
          <span className="chain-sep">→</span>
          <button className="chain-pill" onClick={() => actions.go("customers")}>
            客户：<b>{prodCustomers.length} 家</b>
          </button>
          <span className="chain-sep">→</span>
          <button className="chain-pill" onClick={() => actions.go("orders")}>
            报价草稿 <b>{prodDrafts.length}</b> · 订单 <b>{prodOrders.length}</b>
          </button>
        </div>
        {unlinkedOrders.length > 0 && activeProduct && (
          <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            另有 {unlinkedOrders.length} 笔历史订单待关联产品，可在订单详情或点击此处
            <button
              className="text-button"
              style={{ marginLeft: 4 }}
              onClick={() => {
                unlinkedOrders.forEach((o: any) =>
                  engine.invoke("linkOrderProduct", o.id, activeProduct.id),
                );
                actions.notify("已将待关联历史订单绑定到当前产品");
              }}
            >
              全部关联到当前产品
            </button>
          </p>
        )}
      </section>
      <Tabs
        items={[
          ["market", "市场对比"],
          ["category", "品类匹配"],
          ["cost", "成本测算"],
        ]}
        value={tab}
        onChange={(id) => {
          setTab(id);
          if (id === "market" && view.onboarding.step >= 2)
            engine.invoke("onboardingStep", 2);
          if (id === "category" && view.onboarding.marketConfirmed)
            engine.invoke("onboardingStep", 3);
        }}
      />
      {tab === "cost" ? (
        <CostEstimate view={view} engine={engine} notify={actions.notify} />
      ) : (
        <Onboarding
          view={view}
          engine={engine}
          notify={actions.notify}
          openSupplier={() => actions.go("suppliers")}
          onStepChat={() => actions.focus("planner")}
        />
      )}
    </>
  );
}

function CostEstimate({
  view,
  engine,
  notify,
}: {
  view: ProjectView;
  engine: TradeEngine;
  notify: (s: string) => void;
}) {
  const saved = view.state.uiV2?.estimate;
  const [form, setForm] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        [
          "purchase",
          "domestic",
          "freight",
          "cert",
          "qty",
          "fx",
          "margin",
          "source",
        ].map((key) => [
          key,
          String(
            key === "source"
              ? saved?.source || ""
              : (saved?.cost?.[key] ?? saved?.quote?.[key] ?? ""),
          ),
        ]),
      ),
    ),
    [changed, setChanged] = useState(false);
  return (
    <section className="surface task-surface">
      <h2>基于实际输入测算。</h2>
      <p>
        独立测算不要求先有客户，也不会改写现有报价或历史订单。未知费用请留空，确为零时请说明来源。
      </p>
      <form
        className="customer-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            engine.invoke("saveEstimate", form);
            setChanged(false);
            notify("测算已保存，不影响客户报价");
          } catch (error) {
            notify((error as Error).message);
          }
        }}
      >
        <div className="form-grid">
          {[
            ["purchase", "采购单价（元/件）"],
            ["domestic", "国内费用（元/件）"],
            ["freight", "物流费用（元/件）"],
            ["cert", "合规分摊（元/件）"],
            ["qty", "数量"],
            ["fx", "汇率 CNY/USD"],
            ["margin", "目标毛利率（小数）"],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                aria-label={"测算" + label}
                type="number"
                step="any"
                min="0"
                value={form[key]}
                placeholder="未知请留空"
                onChange={(e) => {
                  setForm({ ...form, [key]: e.target.value });
                  setChanged(true);
                }}
              />
            </label>
          ))}
        </div>
        <label>
          输入来源
          <textarea
            aria-label="测算输入来源"
            value={form.source}
            onChange={(e) => {
              setForm({ ...form, source: e.target.value });
              setChanged(true);
            }}
          />
        </label>
        <Button type="submit" variant="default">
          保存并测算
        </Button>
        {!changed &&
          saved &&
          (saved.result.suggestPrice != null ? (
            <div className="formula-result">
              <b>试算参考：{formatMoney(saved.result.suggestPrice)} / 件</b>
              <p>
                单件成本 ÷ [汇率 × (1 − 目标毛利率)]；来源：{saved.source}
                。输入未外部核验，不能当作正式报价。
              </p>
            </div>
          ) : (
            <p className="data-notice">
              参数未齐，尚不能计算；未知值没有作为0参与计算。
            </p>
          ))}
      </form>
    </section>
  );
}
export function QuoteComposer({
  id,
  view,
  engine,
  actions,
  onDone,
}: {
  id: string;
  view: ProjectView;
  engine: TradeEngine;
  actions: Actions;
  onDone: () => void;
}) {
  const customer = view.state.customers.find((c: any) => c.id === id);
  const d = view.state.uiV2?.quoteDrafts?.[id];
  const [form, setForm] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        [
          "purchase",
          "domestic",
          "freight",
          "cert",
          "qty",
          "fx",
          "margin",
          "source",
        ].map((k) => [
          k,
          String(
            k === "source"
              ? d?.source || ""
              : (d?.cost?.[k] ?? d?.quote?.[k] ?? ""),
          ),
        ]),
      ),
    ),
    [buyer, setBuyer] = useState(false),
    [terms, setTerms] = useState(false),
    [changed, setChanged] = useState(false);
  function save() {
    try {
      engine.invoke("saveQuoteDraft", id, form);
      setChanged(false);
      actions.notify("报价草稿已保存，尚未批准");
    } catch (e) {
      actions.notify((e as Error).message);
    }
  }
  return (
    <div className="customer-form quote-composer">
      <div className="quote-buyer">
        <span className="eyebrow">QUOTATION DRAFT</span>
        <h2>{customer?.name || "客户不存在"}</h2>
        <small>客户ID：{id} · 草稿不等于正式订单</small>
      </div>
      <div className="form-grid">
        {[
          ["purchase", "采购单价（元/件）"],
          ["domestic", "国内费用（元/件）"],
          ["freight", "物流费用（元/件）"],
          ["cert", "合规分摊（元/件）"],
          ["qty", "数量"],
          ["fx", "汇率 CNY/USD"],
          ["margin", "目标毛利率（小数）"],
        ].map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              step="any"
              min="0"
              aria-label={label}
              value={form[key]}
              placeholder="未知请留空"
              onChange={(e) => {
                setForm({ ...form, [key]: e.target.value });
                setChanged(true);
              }}
            />
          </label>
        ))}
      </div>
      <label>
        来源/核验记录
        <textarea
          aria-label="报价来源"
          value={form.source}
          onChange={(e) => {
            setForm({ ...form, source: e.target.value });
            setChanged(true);
          }}
          placeholder="采购报价单、货代询价、汇率时间等；费用确为0也需说明"
        />
      </label>
      <Button variant="default" onClick={save}>
        保存报价草稿
      </Button>
      {view.quote.suggestPrice != null && d && !changed && (
        <div className="formula-result">
          <b>试算建议：{formatMoney(view.quote.suggestPrice)} / 件</b>
          <p>
            单件成本 ÷ [汇率 × (1 −
            目标毛利率)]。仅基于已录入输入，正式批准前需核验。
          </p>
        </div>
      )}
      <div className="readiness">
        <h3>批准前核对</h3>
        {view.gaps.length ? (
          <ul>
            {view.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        ) : (
          <p>输入完整，仍需用户确认买家及付款条件。</p>
        )}
        <label className="check-label">
          <input
            type="checkbox"
            checked={buyer}
            onChange={(e) => setBuyer(e.target.checked)}
          />
          已核验买家与需求
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
          />
          已确认付款条款与风险
        </label>
        <Button
          disabled={changed || !d || !!view.gaps.length || !buyer || !terms}
          onClick={() => {
            try {
              const order = engine.invoke("approveDraft", id, buyer, terms);
              onDone();
              actions.open({ type: "order", id: order });
            } catch (e) {
              actions.notify((e as Error).message);
            }
          }}
        >
          批准报价并创建订单
        </Button>
      </div>
    </div>
  );
}
export function EntityDetails({
  selection,
  view,
  engine,
  actions,
}: {
  selection: Entity;
  view: ProjectView;
  engine: TradeEngine;
  actions: Actions;
}) {
  const [tab, setTab] = useState("overview");
  const x = (
    selection.type === "customer"
      ? view.state.customers
      : selection.type === "supplier"
        ? view.state.suppliers
        : view.state.orders
  ).find((x: any) => x.id === selection.id);
  const [note, setNote] = useState(x?.note || ""),
    [evidence, setEvidence] = useState(""),
    [checked, setChecked] = useState({
      sample: false,
      compliance: false,
      cost: false,
    });
  useEffect(() => {
    setTab("overview");
    setNote(x?.note || "");
    setEvidence("");
    setChecked({ sample: false, compliance: false, cost: false });
  }, [selection.type, selection.id]);
  if (!x)
    return (
      <Empty
        title="记录不存在"
        description="此对象可能已删除，请返回列表刷新。"
      />
    );
  const call = (n: string, ...args: any[]) => {
    try {
      return engine.invoke(n, ...args);
    } catch (e) {
      actions.notify((e as Error).message);
    }
  };
  return (
    <div className="customer-form entity-detail">
      <header className="entity-heading">
        <CompanyAvatar name={x.name || x.buyer || x.id} large />
        <div>
          <h2>{x.name || x.id}</h2>
          <small>{x.sample ? "示例 · 只读" : "用户录入 · 待外部核验"}</small>
        </div>
      </header>
      <Button
        onClick={() =>
          actions.focus(selection.type === "customer" ? "sales" : "boss")
        }
      >
        向 AI 团队询问此对象
        <Sparkles size={14} />
      </Button>
      {selection.type === "customer" && (
        <>
          <Tabs
            items={[
              ["overview", "概览"],
              ["activity", "活动与订单"],
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "overview" ? (
            <>
              <dl className="record-properties">
                {[
                  ["国家", x.country],
                  ["联系人", x.contact],
                  ["邮箱", x.email],
                  ["负责人", x.owner || "未分配"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v || "待补充"}</dd>
                  </div>
                ))}
              </dl>
              <label>
                阶段
                <select
                  value={x.stage || "new"}
                  onChange={(e) =>
                    call("updateCustomer", x.id, { stage: e.target.value })
                  }
                >
                  {Object.entries(stageLabels).map(([id, s]) => (
                    <option key={id} value={id}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                跟进日期
                <input
                  type="date"
                  aria-label="客户跟进日期"
                  value={x.followUpDate || ""}
                  onChange={(e) =>
                    call("updateCustomer", x.id, {
                      followUpDate: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                备注
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onBlur={() => {
                    if (note !== (x.note || ""))
                      call("updateCustomer", x.id, { note });
                  }}
                />
              </label>
              <Button
                variant="default"
                disabled={x.sample}
                onClick={() => actions.quote(x.id)}
              >
                创建报价
                <ArrowRight size={14} />
              </Button>
            </>
          ) : (
            <>
              {(() => {
                const orders = view.state.orders.filter(
                  (o: any) => o.customerId === x.id,
                );
                const draft = view.state.uiV2?.quoteDrafts?.[x.id];
                return (
                  <>
                    <p>
                      关联订单：<b>{orders.length}</b> 笔
                      {draft ? " · 另有 1 份未批准报价草稿" : ""}
                    </p>
                    {x.inquiry?.text && (
                      <div className="data-notice">
                        <b>原始询盘（{x.inquiry.channel || "来源待补充"}）：</b>
                        {x.inquiry.text}
                      </div>
                    )}
                    {orders.length ? (
                      orders.map((o: any) => {
                        const nextNode = o.nodes?.find((n: any) => !n.done);
                        return (
                          <button
                            className="task-item"
                            key={o.id}
                            onClick={() =>
                              actions.open({ type: "order", id: o.id })
                            }
                          >
                            <span>
                              <b>{o.id}</b>
                              <small>
                                {o.product || "未标注产品"} ·{" "}
                                {nextNode
                                  ? "待处理：" + nextNode.name
                                  : "全部节点已完成"}
                                {o.shipDate ? " · 截关 " + o.shipDate : ""}
                              </small>
                            </span>
                            <ArrowRight size={14} />
                          </button>
                        );
                      })
                    ) : (
                      <p className="muted">
                        暂无正式订单，可在概览页创建报价草稿。
                      </p>
                    )}
                  </>
                );
              })()}
              {view.state.logs
                .filter(
                  (l: any) =>
                    l.entityId === x.id ||
                    String(l.action || "").includes(x.name),
                )
                .slice(0, 8)
                .map((l: any, i: number) => (
                  <p className="activity-item" key={i}>
                    {l.time} · {l.action}
                  </p>
                ))}
            </>
          )}
        </>
      )}
      {selection.type === "supplier" && (
        <>
          <dl className="record-properties">
            {[
              ["所在地", x.belt],
              ["MOQ", x.moq ?? "待核验"],
              [
                "单价",
                x.price == null ? "待核价" : formatMoney(x.price, "CNY"),
              ],
              ["来源", x.source || "待核验"],
              ["合规", x.cert],
            ].map(([k, v]) => (
              <div key={String(k)}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <Button
            variant="default"
            disabled={x.sample || view.state.supplierId === x.id}
            onClick={() => call("confirmSupplier", x.id)}
          >
            {view.state.supplierId === x.id ? "当前正式供应商" : "确认此供应商"}
          </Button>
          <h3>样品、合规与成本核验</h3>
          {[
            ["sample", "已核验样品"],
            ["compliance", "已核对合规文件"],
            ["cost", "已核对书面成本"],
          ].map(([k, label]) => (
            <label className="check-label" key={k}>
              <input
                type="checkbox"
                checked={(checked as any)[k]}
                onChange={(e) =>
                  setChecked({ ...checked, [k]: e.target.checked })
                }
              />
              {label}
            </label>
          ))}
          <label>
            凭证/来源
            <textarea
              aria-label="供应商核验凭证"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
            />
          </label>
          <Button
            disabled={
              !Object.values(checked).every(Boolean) ||
              !evidence.trim() ||
              view.state.supplierId !== x.id
            }
            onClick={() =>
              call("verifySupplier", x.id, { ...checked, evidence })
            }
          >
            保存核验记录
          </Button>
          <button
            className="text-button"
            onClick={() => actions.workflow("supplier", "lock", x.id)}
          >
            打开样品与详细核验表单
          </button>
        </>
      )}
      {selection.type === "order" && (
        <>
          <Tabs
            items={[
              ["overview", "概览"],
              ["quote", "报价"],
              ["docs", "单证"],
              ["logistics", "物流"],
              ["risk", "风控"],
              ["activity", "活动"],
            ]}
            value={tab}
            onChange={setTab}
          />
          <p>
            <b>客户：</b>
            {x.buyer}{" "}
            {x.customerId && (
              <button
                className="text-button"
                onClick={() =>
                  actions.open({ type: "customer", id: x.customerId })
                }
              >
                查看客户
              </button>
            )}
          </p>
          <p>
            <b>供应商：</b>
            {x.supplier?.name || "未关联"}{" "}
            {x.supplierId && (
              <button
                className="text-button"
                onClick={() =>
                  actions.open({ type: "supplier", id: x.supplierId })
                }
              >
                查看供应商
              </button>
            )}
          </p>
          {tab === "quote" ? (
            <>
              <h3>批准时的报价快照</h3>
              <p>
                {formatMoney(x.quote.price)} × {x.quote.qty}；汇率 {x.quote.fx}
              </p>
              <p>来源：{x.provenance || "旧记录，来源待补充"}</p>
            </>
          ) : tab === "docs" || tab === "risk" ? (
            <>
              <p>沿用原单证校验与风险规则。未知资料不会自动补为真实信息。</p>
              <Button
                variant="default"
                onClick={() => actions.workflow("business", "order", x.id)}
              >
                查看单证与风控
              </Button>
            </>
          ) : (
            <>
              <ol className="order-timeline">
                {x.nodes.map((n: any, i: number) => (
                  <li key={i} className={n.done ? "done" : ""}>
                    <b>{n.name}</b>
                    <span>
                      {n.done ? n.evidence || "已记录" : "待前序 / 待凭证"}
                    </span>
                  </li>
                ))}
              </ol>
              {tab === "logistics" && (
                <p className="data-notice">
                  人工节点与凭证记录；未接入承运商实时轨迹。
                </p>
              )}
              <Button
                variant="default"
                onClick={() => actions.workflow("business", "trace", x.id)}
              >
                记录下一节点
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}
