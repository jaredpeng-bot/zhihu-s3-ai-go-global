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

export type Entity = {
  type: "customer" | "supplier" | "order" | "product";
  id: string;
};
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
    [selectedProductId, setSelectedProductId] = useState(
      view.state.uiV2?.currentProductId || "",
    );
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
          <h2>选一个产品，再找客户。</h2>
          {(() => {
            const products: any[] = view.state.uiV2?.products || [];
            const product =
              products.find((item) => item.id === selectedProductId) ||
              products.find(
                (item) => item.id === view.state.uiV2?.currentProductId,
              ) ||
              products[0] ||
              null;
            const market = product?.marketId
              ? view.markets.find((item: any) => item.id === product.marketId)
              : currentMarket;
            const category = product?.categoryId
              ? view.categories.find((item: any) => item.id === product.categoryId)
              : currentCategory;
            const query = encodeURIComponent(
              [product?.name || category?.name || "", market?.en || ""]
                .filter(Boolean)
                .join(" "),
            );
            const links = [
              [
                "Facebook 群组 / 主页",
                `https://www.facebook.com/search/groups/?q=${query}`,
              ],
              [
                "LinkedIn 采购负责人",
                `https://www.linkedin.com/search/results/people/?keywords=${query}`,
              ],
              [
                "Google 经销商 / 进口商",
                `https://www.google.com/search?q=${encodeURIComponent(
                  `${product?.name || category?.name || ""} ${
                    market?.en || ""
                  } importer distributor`,
                )}`,
              ],
            ];
            const tasks = (view.state.uiV2?.acquisitionTasks || []).filter(
              (task: any) => !product || !task.productId || task.productId === product.id,
            );
            if (!products.length) {
              return (
                <Empty
                  title="先在市场与选品创建产品"
                  description="获客动作要挂在具体产品上；没有产品时不会编造关键词或客户。"
                  action="去市场与选品"
                  onClick={() => actions.go("markets")}
                />
              );
            }
            return (
              <>
                <label className="field">
                  为哪个产品找客户
                  <select
                    className="input"
                    value={product?.id || ""}
                    onChange={(event) => setSelectedProductId(event.target.value)}
                  >
                    {products.map((item: any) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {item.marketId ? ` · ${item.marketId}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="muted">
                  当前方向：{category?.name || "品类待补充"} ·{" "}
                  {market?.name || "市场待补充"}。本页只提供入口、方法与草稿，不声称已找到客户。
                </p>
                <div className="inline-actions">
                  {links.map(([label, url]) => (
                    <a
                      key={label}
                      className="button-link"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {label} ↗
                    </a>
                  ))}
                </div>
                <h3>怎么做</h3>
                <div className="guide-cards">
                  {[
                    [
                      "15 秒产品视频分镜",
                      "① 手持产品 3 秒展示细节 ② 使用场景 5 秒 ③ 包装/定制 4 秒 ④ 结尾一句英文卖点。手机竖拍即可，不露脸也可以。",
                    ],
                    [
                      "Facebook 第一条",
                      "先完善主页：头像、封面、一句英文简介、联系方式。第一条发产品视频 + 3 张细节图 + 一句「MOQ 与交期可私信确认」。",
                    ],
                    [
                      "LinkedIn 找人",
                      "搜「产品词 + importer / distributor / sourcing」；优先看职位含 Purchasing / Sourcing 的人；先评论再私信，不群发。",
                    ],
                    [
                      "开发信结构",
                      "一句来意 + 产品与市场匹配点 + 可提供的资料（规格/认证/样品）+ 一个明确问题。未知信息写待确认，不编价格。",
                    ],
                  ].map(([title, text]) => (
                    <article className="guide-card" key={title}>
                      <b>{title}</b>
                      <p>{text}</p>
                    </article>
                  ))}
                </div>
                <div className="inline-actions">
                  <Button
                    variant="default"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(outreachDraft)
                        .then(() => actions.notify("联系草稿已复制（不会自动发送）"))
                        .catch(() => actions.notify("请手动复制草稿"))
                    }
                  >
                    复制英文联系草稿
                  </Button>
                  <button
                    className="text-button"
                    onClick={() => actions.focus("ops")}
                  >
                    向运营询问平台获客方法
                  </button>
                </div>
                <h3>获客动作清单</h3>
                {tasks.length ? (
                  tasks.map((task: any) => (
                    <label className="check-label" key={task.id}>
                      <input
                        type="checkbox"
                        checked={!!task.done}
                        onChange={() => {
                          try {
                            engine.invoke("toggleAcquisitionTask", task.id);
                          } catch (error) {
                            actions.notify((error as Error).message);
                          }
                        }}
                      />
                      {task.title}
                    </label>
                  ))
                ) : (
                  <p className="muted">
                    和右侧运营聊完后，采纳它的建议，动作会出现在这里。
                  </p>
                )}
              </>
            );
          })()}
        </section>
      )}
      {tab === "customers" && (
        <section className="surface task-surface contact-list">
          <div className="section-heading">
            <div>
              <span className="eyebrow">CONTACTS</span>
              <h2>客户联系人</h2>
            </div>
            <Button variant="default" onClick={onAdd}>
              <Plus size={14} />
              添加客户
            </Button>
          </div>
          {customers.filter((customer) => !customer.sample).length ? (
            <ul className="contact-rows">
              {customers
                .filter((customer) => !customer.sample)
                .map((customer) => (
                  <li key={customer.id}>
                    <button
                      className="contact-row"
                      onClick={() =>
                        actions.open({ type: "customer", id: customer.id })
                      }
                    >
                      <CompanyAvatar name={customer.name} />
                      <span className="contact-main">
                        <b>{customer.name}</b>
                        <small>
                          {customer.country || "国家待补充"} ·{" "}
                          {customer.contact || "联系人待补充"}
                          {customer.email ? " · " + customer.email : ""}
                        </small>
                      </span>
                      <span className="contact-stage">
                        {stageLabels[customer.stage] || "新线索"}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <Empty
              title="还没有客户"
              description="从获客页找到客户后，在右上角手动添加；示例客户不会写进真实项目。"
              action="添加客户"
              onClick={onAdd}
            />
          )}
        </section>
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
  engine,
  actions,
  customers,
}: {
  view: ProjectView;
  engine: TradeEngine;
  actions: Actions;
  customers: Customer[];
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    customerId: "",
    productId: view.state.uiV2?.currentProductId || "",
    qty: "",
    unitPrice: "",
    deliveryDate: "",
    terms: "",
  });
  const products: any[] = view.state.uiV2?.products || [];
  const orders = (view.state.orders || []).filter((order: any) => !order.sample);
  const submit = () => {
    try {
      const id = engine.invoke("createOrderFromForm", form);
      actions.notify("订单已创建，未核验项会保留在详情里");
      setFormOpen(false);
      setForm({ ...form, qty: "", unitPrice: "", terms: "" });
      actions.open({ type: "order", id });
    } catch (error) {
      actions.notify((error as Error).message);
    }
  };
  return (
    <section className="surface task-surface">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ORDERS</span>
          <h2>订单追踪</h2>
        </div>
        <Button variant="default" onClick={() => setFormOpen((value) => !value)}>
          <Plus size={14} />
          创建订单
        </Button>
      </div>
      {formOpen && (
        <form
          className="customer-form order-create-form"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="form-grid">
            <label>
              客户
              <select
                aria-label="订单客户"
                value={form.customerId}
                onChange={(event) =>
                  setForm({ ...form, customerId: event.target.value })
                }
              >
                <option value="">请选择真实客户</option>
                {customers
                  .filter((customer) => !customer.sample)
                  .map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              产品
              <select
                aria-label="订单产品"
                value={form.productId}
                onChange={(event) =>
                  setForm({ ...form, productId: event.target.value })
                }
              >
                <option value="">请选择产品</option>
                {products.map((product: any) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              数量
              <input
                aria-label="订单数量"
                type="number"
                min="1"
                value={form.qty}
                onChange={(event) =>
                  setForm({ ...form, qty: event.target.value })
                }
              />
            </label>
            <label>
              单价（可空，未知留空）
              <input
                aria-label="订单单价"
                type="number"
                min="0"
                value={form.unitPrice}
                onChange={(event) =>
                  setForm({ ...form, unitPrice: event.target.value })
                }
              />
            </label>
            <label>
              交货日期（可空）
              <input
                aria-label="订单交货日期"
                type="date"
                value={form.deliveryDate}
                onChange={(event) =>
                  setForm({ ...form, deliveryDate: event.target.value })
                }
              />
            </label>
            <label>
              付款条款（可空）
              <input
                aria-label="订单条款"
                value={form.terms}
                onChange={(event) =>
                  setForm({ ...form, terms: event.target.value })
                }
                placeholder="例如：30% T/T 定金，70% 见提单"
              />
            </label>
          </div>
          <p className="inline-note">
            创建的是订单草稿：未知单价、供应商、成本与付款凭证会保留为待核验，不会自动批准。
          </p>
          <div className="inline-actions">
            <Button onClick={() => setFormOpen(false)}>取消</Button>
            <Button variant="default" type="submit">
              创建订单草稿
            </Button>
          </div>
        </form>
      )}
      {orders.length ? (
        <div className="table-scroll">
          <table className="business-table">
            <thead>
              <tr>
                <th>订单</th>
                <th>客户</th>
                <th>产品</th>
                <th>进度</th>
                <th>下一节点</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order: any) => {
                const done = (order.nodes || []).filter((node: any) => node.done)
                  .length;
                const total = (order.nodes || []).length;
                const next = (order.nodes || []).find(
                  (node: any) => !node.done,
                );
                return (
                  <tr key={order.id}>
                    <td>
                      <b>{order.id}</b>
                      <small className="cell-sub">
                        {order.draft ? "草稿 · 待核验" : "已创建"}
                      </small>
                    </td>
                    <td>{order.buyer || "待补充"}</td>
                    <td>{order.product || order.productId || "待补充"}</td>
                    <td>
                      {done}/{total}
                    </td>
                    <td>{next?.name || "已结案"}</td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() =>
                          actions.open({ type: "order", id: order.id })
                        }
                      >
                        查看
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
          title="还没有订单"
          description="选客户、产品和数量就能先建订单草稿；供应商、成本与凭证可后补。"
          action="创建第一笔订单"
          onClick={() => setFormOpen(true)}
        />
      )}
    </section>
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
  const orders = (view.state.orders || []).filter(
    (order: any) => !order.sample,
  );
  const draftCount = orders.filter((order: any) => order.draft === true).length;
  const products: any[] = view.state.uiV2?.products || [];
  const currentProduct =
    products.find(
      (product: any) => product.id === view.state.uiV2?.currentProductId,
    ) ||
    products[0] ||
    null;
  const productOrders = currentProduct
    ? orders.filter((order: any) => order.productId === currentProduct.id)
    : [];
  const pendingOrder = productOrders.find((order: any) =>
    (order.nodes || []).some((node: any) => !node.done),
  );
  const drafts = Object.values<any>(view.state.uiV2?.quoteDrafts || {}).filter(
    (draft: any) =>
      !currentProduct ||
      !draft.productId ||
      draft.productId === currentProduct.id,
  );
  const productSuppliers = (view.state.uiV2?.productSuppliers || []).filter(
    (rel: any) => currentProduct && rel.productId === currentProduct.id,
  );
  const productCustomers = (view.state.uiV2?.productCustomers || []).filter(
    (rel: any) => currentProduct && rel.productId === currentProduct.id,
  );
  const followUp = productSuppliers
    .map((rel: any) => {
      const replies = Array.isArray(rel.replies) ? rel.replies : [];
      const last = replies[replies.length - 1];
      return last?.decision === "follow_up" ? { rel, last } : null;
    })
    .find(Boolean);
  const followUpSupplier = followUp
    ? view.state.suppliers.find(
        (supplier: any) => supplier.id === followUp.rel.supplierId,
      )
    : null;
  const profileMissing = ["budget", "time", "english", "supply", "risk"].some(
    (key) =>
      !view.onboarding.known.includes(key) &&
      !Object.hasOwn(view.state.pending?.profile || {}, key),
  );
  const next = (() => {
    if (view.onboarding.status === "in_progress" && profileMissing)
      return {
        title: "继续确认个人条件",
        reason: "至少补齐预算、时间、英语、供应链与风险偏好，才能给出可靠方向。",
        run: () => actions.go("profile"),
      };
    if (!view.onboarding.marketConfirmed || !view.onboarding.categoryConfirmed)
      return {
        title: "确认适合当前条件的方向",
        reason: "市场与品类还没确认；先把硬门槛和规则理由看一遍。",
        run: () => actions.go("markets"),
      };
    if (!currentProduct)
      return {
        title: "创建第一个产品",
        reason: "产品是供应商、客户和订单的共同挂载点。",
        run: () => actions.go("markets"),
      };
    if (pendingOrder)
      return {
        title: "继续处理订单 " + pendingOrder.id,
        reason: "这笔订单还有未完成节点，优先补齐下一步。",
        run: () => actions.open({ type: "order", id: pendingOrder.id }),
      };
    if (drafts.length)
      return {
        title: "继续完善报价草稿",
        reason: "已有草稿仍缺供应商、成本或凭证；补齐后再决定是否创建订单。",
        run: () => actions.quote(drafts[0].customerId),
      };
    if (followUp)
      return {
        title:
          "向「" +
          (followUpSupplier?.name || followUp.rel.supplierId) +
          "」补问",
        reason:
          followUp.last.nextQuestion ||
          "上次回信选择补问，先把费用、交期或规格问清楚。",
        run: () =>
          actions.open({
            type: "supplier",
            id: followUp.rel.supplierId,
          }),
      };
    if (!productSuppliers.length)
      return {
        title: "为「" + currentProduct.name + "」找第一家候选",
        reason: "当前产品还没有关联供应商，先找厂并记录候选。",
        run: () => actions.go("suppliers"),
      };
    const hasProductCustomer = productCustomers.some((rel: any) =>
      view.state.customers.some(
        (customer: any) => customer.id === rel.customerId && !customer.sample,
      ),
    );
    if (!hasProductCustomer)
      return {
        title: "记录第一位真实客户",
        reason:
          "「" +
          currentProduct.name +
          "」还没有关联客户；把找到的买家录入客户管理。",
        run: () => actions.go("customers"),
      };
    return {
      title: "继续跟进客户与订单",
      reason: "主链已就绪，从当前客户或订单继续推进。",
      run: () => actions.go("orders"),
    };
  })();
  return (
    <>
      <section className="surface task-surface overview-next">
        <span className="eyebrow">NEXT ACTION</span>
        <h2>{next.title}</h2>
        <p>{next.reason}</p>
        <Button variant="default" onClick={next.run}>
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
          <span>订单记录</span>
          <strong>
            {orders.length}
            {draftCount ? "（草稿 " + draftCount + "）" : ""}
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
  const [tab, setTab] = useState(
      view.onboarding.status === "completed" ? "products" : "market",
    ),
    [wizardOpen, setWizardOpen] = useState(false);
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
      {!wizardOpen && (
        <>
      <Tabs
        items={[
          ["products", "我的产品"],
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
      {tab === "products" ? (
        <section className="surface task-surface">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PRODUCT PORTFOLIO</span>
              <h2>一个产品，一条完整业务链。</h2>
            </div>
            <Button variant="default" onClick={() => setWizardOpen(true)}>
              <Plus size={14} />
              创建新产品
            </Button>
          </div>
          {products.length ? (
            <div className="table-scroll">
              <table className="business-table">
                <thead>
                  <tr>
                    <th>产品</th>
                    <th>市场</th>
                    <th>品类</th>
                    <th>供应商</th>
                    <th>客户</th>
                    <th>订单</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product: any) => {
                    const suppliers = (view.state.uiV2?.productSuppliers || []).filter(
                      (r: any) => r.productId === product.id,
                    ).length;
                    const customers = (view.state.uiV2?.productCustomers || []).filter(
                      (r: any) => r.productId === product.id,
                    ).length;
                    const orders = (view.state.orders || []).filter(
                      (o: any) => !o.sample && o.productId === product.id,
                    ).length;
                    return (
                      <tr key={product.id}>
                        <td>
                          <b>{product.name}</b>
                          <small className="cell-sub">
                            {product.id === currentProductId
                              ? "当前产品"
                              : product.status === "archived"
                                ? "已归档"
                                : "产品"}
                          </small>
                        </td>
                        <td>
                          {product.marketId
                            ? view.markets.find(
                                (m: any) => m.id === product.marketId,
                              )?.name || product.marketId
                            : "待补充"}
                        </td>
                        <td>
                          {product.categoryId
                            ? view.categories.find(
                                (c: any) => c.id === product.categoryId,
                              )?.name || product.categoryId
                            : "待补充"}
                        </td>
                        <td>{suppliers}</td>
                        <td>{customers}</td>
                        <td>{orders}</td>
                        <td>
                          <Button
                            size="sm"
                            onClick={() =>
                              actions.open({
                                type: "product",
                                id: product.id,
                              })
                            }
                          >
                            查看详情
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
              title="还没有产品"
              description="创建产品会先选择目标市场与品类，再生成产品；不会用默认值替你决定。"
            />
          )}
        </section>
      ) : tab === "cost" ? (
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
      )}
      {wizardOpen && (
        <ProductWizard
          view={view}
          engine={engine}
          notify={actions.notify}
          onAskPlanner={() => actions.focus("planner")}
          onClose={() => setWizardOpen(false)}
        />
      )}
    </>
  );
}

function ProductWizard({
  view,
  engine,
  notify,
  onAskPlanner,
  onClose,
}: {
  view: ProjectView;
  engine: TradeEngine;
  notify: (s: string) => void;
  onAskPlanner: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0),
    [marketId, setMarketId] = useState(view.state.marketId || ""),
    [categoryId, setCategoryId] = useState(""),
    [name, setName] = useState("");
  const market = view.markets.find((m: any) => m.id === marketId);
  const category = view.categories.find((c: any) => c.id === categoryId);
  const usable = view.categories.filter(
    (c: any) => c.evaluation?.result !== "exclude",
  );
  const canNext =
    (step === 0 && !!marketId) ||
    (step === 1 && !!categoryId) ||
    step === 2;
  const create = () => {
    try {
      engine.invoke("createProduct", {
        name: name.trim() || category?.name || "新产品",
        marketId,
        categoryId,
        source: "向导创建",
        selection: {
          marketId,
          categoryId,
          ruleVersion: "v3-market-1",
          confirmedAt: new Date().toISOString(),
        },
      });
      notify("产品已创建并设为当前产品");
      onClose();
    } catch (error) {
      notify((error as Error).message);
    }
  };
  return (
    <section
      className="surface task-surface wizard-card wizard-inline"
      aria-label="创建新产品"
    >
        <header className="wizard-head">
          <div>
            <span className="tiny-label">创建新产品 · 第 {step + 1}/3 步</span>
            <h2>和规划师一起，先定方向再建产品。</h2>
          </div>
          <button className="icon-button" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>
        {step === 0 && (
          <div className="wizard-body">
            <p className="muted">选择目标市场。分数是规则分，不是成功概率。</p>
            <div className="wizard-options">
              {view.markets.map((item: any) => (
                <button
                  key={item.id}
                  className={
                    "wizard-option " + (marketId === item.id ? "active" : "")
                  }
                  onClick={() => setMarketId(item.id)}
                >
                  <b>{item.name}</b>
                  <small>
                    {item.score == null ? "资料不全" : item.score + " 分"}
                    {item.explanation?.reason
                      ? " · " + item.explanation.reason
                      : ""}
                  </small>
                </button>
              ))}
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="wizard-body">
            <p className="muted">
              当前市场：{market?.name || "待选择"}。硬门槛排除的品类不可选。
            </p>
            <div className="wizard-options">
              {usable.map((item: any) => (
                <button
                  key={item.id}
                  className={
                    "wizard-option " + (categoryId === item.id ? "active" : "")
                  }
                  onClick={() => setCategoryId(item.id)}
                >
                  <b>{item.name}</b>
                  <small>{item.evaluation?.result || "待测算"}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="wizard-body">
            <label className="field">
              产品名称
              <input
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={category?.name || "例如：硅胶折叠碗"}
              />
            </label>
            <dl className="record-properties">
              <div>
                <dt>市场</dt>
                <dd>{market?.name || "待选择"}</dd>
              </div>
              <div>
                <dt>品类</dt>
                <dd>{category?.name || "待选择"}</dd>
              </div>
              <div>
                <dt>选择依据</dt>
                <dd>规则引擎 · 确认后写入产品</dd>
              </div>
            </dl>
            <p className="inline-note">
              产品确认后会设为当前产品；供应商、客户和订单都挂在这个产品下。
            </p>
          </div>
        )}
        <footer className="wizard-foot">
          <button className="text-button" onClick={onAskPlanner}>
            和规划师聊这个方向
          </button>
          <div className="inline-actions">
            <Button
              onClick={() => setStep((value) => Math.max(0, value - 1))}
              disabled={step === 0}
            >
              上一步
            </Button>
            {step < 2 ? (
              <Button
                variant="default"
                disabled={!canNext}
                onClick={() => setStep((value) => value + 1)}
              >
                下一步
              </Button>
            ) : (
              <Button variant="default" onClick={create}>
                创建产品
              </Button>
            )}
          </div>
      </footer>
    </section>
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
          disabled={changed || !d || !buyer || !terms}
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
          创建订单（待核验项保留）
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
        : selection.type === "order"
          ? view.state.orders
          : view.state.uiV2?.products || []
  ).find((x: any) => x.id === selection.id);
  const [note, setNote] = useState(x?.note || ""),
    [evidence, setEvidence] = useState(""),
    [checked, setChecked] = useState({
      sample: false,
      compliance: false,
      cost: false,
    }),
    [replyForm, setReplyForm] = useState({
      excerpt: "",
      source: "",
      receivedOn: "",
      decision: "follow_up",
      nextQuestion: "",
    }),
    [replySubmissionId, setReplySubmissionId] = useState("");
  useEffect(() => {
    setTab("overview");
    setNote(x?.note || "");
    setEvidence("");
    setChecked({ sample: false, compliance: false, cost: false });
    setReplyForm({
      excerpt: "",
      source: "",
      receivedOn: "",
      decision: "follow_up",
      nextQuestion: "",
    });
    setReplySubmissionId("");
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
      {selection.type === "product" && (
        <>
          <dl className="record-properties">
            <div>
              <dt>市场</dt>
              <dd>
                {x.marketId
                  ? view.markets.find((m: any) => m.id === x.marketId)?.name ||
                    x.marketId
                  : "待补充"}
              </dd>
            </div>
            <div>
              <dt>品类</dt>
              <dd>
                {x.categoryId
                  ? view.categories.find((c: any) => c.id === x.categoryId)
                      ?.name || x.categoryId
                  : "待补充"}
              </dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{x.status === "archived" ? "已归档" : "进行中"}</dd>
            </div>
            <div>
              <dt>来源</dt>
              <dd>{x.source || "待补充"}</dd>
            </div>
          </dl>
          {x.selection && (
            <div className="data-notice">
              <b>选择依据：</b>
              {x.selection.ruleVersion || "规则引擎"} ·{" "}
              {x.selection.marketId || "市场待补充"} ·{" "}
              {x.selection.categoryId || "品类待补充"}
            </div>
          )}
          {(() => {
            const suppliers = (view.state.uiV2?.productSuppliers || []).filter(
              (r: any) => r.productId === x.id,
            );
            const customers = (view.state.uiV2?.productCustomers || []).filter(
              (r: any) => r.productId === x.id,
            );
            const orders = (view.state.orders || []).filter(
              (o: any) => !o.sample && o.productId === x.id,
            );
            return (
              <>
                <h3>关联供应商 · {suppliers.length}</h3>
                {suppliers.length ? (
                  suppliers.map((r: any) => {
                    const s = view.state.suppliers.find(
                      (item: any) => item.id === r.supplierId,
                    );
                    return (
                      <button
                        className="task-item"
                        key={r.supplierId}
                        onClick={() =>
                          actions.open({ type: "supplier", id: r.supplierId })
                        }
                      >
                        <span>
                          <b>{s?.name || r.supplierId}</b>
                          <small>
                            {r.role === "primary" ? "首选 · 待核验" : "候选"}
                          </small>
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    );
                  })
                ) : (
                  <p className="muted">暂无关联供应商。</p>
                )}
                <h3>关联客户 · {customers.length}</h3>
                {customers.length ? (
                  customers.map((r: any) => {
                    const c = view.state.customers.find(
                      (item: any) => item.id === r.customerId,
                    );
                    return (
                      <button
                        className="task-item"
                        key={r.customerId}
                        onClick={() =>
                          actions.open({ type: "customer", id: r.customerId })
                        }
                      >
                        <span>
                          <b>{c?.name || r.customerId}</b>
                          <small>{c?.stage || "阶段待补充"}</small>
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    );
                  })
                ) : (
                  <p className="muted">暂无关联客户。</p>
                )}
                <h3>关联订单 · {orders.length}</h3>
                {orders.length ? (
                  orders.map((o: any) => (
                    <button
                      className="task-item"
                      key={o.id}
                      onClick={() => actions.open({ type: "order", id: o.id })}
                    >
                      <span>
                        <b>{o.id}</b>
                        <small>{o.buyer || "客户待补充"}</small>
                      </span>
                      <ArrowRight size={14} />
                    </button>
                  ))
                ) : (
                  <p className="muted">暂无关联订单。</p>
                )}
              </>
            );
          })()}
          <Button
            variant="default"
            onClick={() => {
              try {
                engine.invoke("selectProduct", x.id);
                actions.notify("已切换当前产品");
              } catch (error) {
                actions.notify((error as Error).message);
              }
            }}
          >
            设为当前产品
            <ArrowRight size={14} />
          </Button>
        </>
      )}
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
          {(() => {
            const productId = view.state.uiV2?.currentProductId;
            if (!productId)
              return (
                <p className="muted">
                  先在市场与选品选择当前产品，才能记录这个产品的供应商回信。
                </p>
              );
            const rel = (view.state.uiV2?.productSuppliers || []).find(
              (item: any) =>
                item.productId === productId && item.supplierId === x.id,
            );
            if (!rel)
              return (
                <p className="muted">
                  这家供应商还没有关联到当前产品；请先在供应商管理里关联。
                </p>
              );
            const replies = Array.isArray(rel.replies) ? rel.replies : [];
            const labels: Record<string, string> = {
              continue: "继续",
              follow_up: "补问",
              hold: "暂缓",
            };
            return (
              <>
                <h3>这个产品的回信记录</h3>
                {replies.length ? (
                  replies.map((reply: any) => (
                    <div className="data-notice" key={reply.id}>
                      <b>{labels[reply.decision] || "补问"}</b>
                      <p>{reply.excerpt}</p>
                      <small>
                        来源：{reply.source}
                        {reply.receivedOn
                          ? " · 对方回复日期 " + reply.receivedOn
                          : " · 回复日期未填"}
                      </small>
                      {reply.nextQuestion && (
                        <p>下次补问：{reply.nextQuestion}</p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="muted">还没有回信记录。</p>
                )}
                <form
                  className="customer-form reply-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    try {
                      const submissionId =
                        replySubmissionId ||
                        "reply-" + crypto.randomUUID().slice(0, 8);
                      setReplySubmissionId(submissionId);
                      engine.invoke("recordSupplierReply", {
                        productId,
                        supplierId: x.id,
                        ...replyForm,
                        submissionId,
                      });
                      actions.notify("回信已记录");
                      setReplyForm({
                        excerpt: "",
                        source: "",
                        receivedOn: "",
                        decision: "follow_up",
                        nextQuestion: "",
                      });
                      setReplySubmissionId("");
                    } catch (error) {
                      actions.notify((error as Error).message);
                    }
                  }}
                >
                  <label>
                    对方原话摘录
                    <textarea
                      aria-label="回信原话"
                      value={replyForm.excerpt}
                      onChange={(event) =>
                        setReplyForm({
                          ...replyForm,
                          excerpt: event.target.value,
                        })
                      }
                      placeholder="例如：可以寄样，费用和交期还没确认"
                    />
                  </label>
                  <label>
                    来源
                    <input
                      aria-label="回信来源"
                      value={replyForm.source}
                      onChange={(event) =>
                        setReplyForm({
                          ...replyForm,
                          source: event.target.value,
                        })
                      }
                      placeholder="邮件 / 微信 / 平台站内信"
                    />
                  </label>
                  <label>
                    对方回复日期（未知留空）
                    <input
                      aria-label="回信日期"
                      type="date"
                      value={replyForm.receivedOn}
                      onChange={(event) =>
                        setReplyForm({
                          ...replyForm,
                          receivedOn: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    下一步
                    <select
                      aria-label="回信决策"
                      value={replyForm.decision}
                      onChange={(event) =>
                        setReplyForm({
                          ...replyForm,
                          decision: event.target.value,
                        })
                      }
                    >
                      <option value="continue">继续</option>
                      <option value="follow_up">补问</option>
                      <option value="hold">暂缓</option>
                    </select>
                  </label>
                  <label>
                    下次补问（可空）
                    <input
                      aria-label="下次补问"
                      value={replyForm.nextQuestion}
                      onChange={(event) =>
                        setReplyForm({
                          ...replyForm,
                          nextQuestion: event.target.value,
                        })
                      }
                      placeholder="例如：检测报告覆盖哪个型号、哪天出具？"
                    />
                  </label>
                  <p className="inline-note">
                    只记录原话与来源；“可寄样”不会自动变成“已验样”。
                  </p>
                  <Button variant="default" type="submit">
                    记录这次回信
                  </Button>
                </form>
              </>
            );
          })()}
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
          {(() => {
            const next = (x.nodes || []).find((n: any) => !n.done);
            const done = (x.nodes || []).filter((n: any) => n.done).length;
            return (
              <>
                <div className="order-flow-top">
                  <span className="tiny-label">
                    订单流向 · {done}/{x.nodes?.length || 0} 完成
                  </span>
                  <ol className="order-timeline order-timeline-compact">
                    {(x.nodes || []).map((n: any, i: number) => (
                      <li key={i} className={n.done ? "done" : ""}>
                        <b>{n.name}</b>
                        <span>{n.done ? n.evidence || "已记录" : "待处理"}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="inline-note">
                    {next
                      ? "下一待办：" +
                        next.name +
                        (next.evidence ? "" : "（缺凭证，需用户提供）")
                      : "全部节点已完成；仍需保留凭证与来源。"}
                  </p>
                </div>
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
              </>
            );
          })()}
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
                {x.quote?.unit == null
                  ? "单价待核验"
                  : formatMoney(x.quote.price)}{" "}
                × {x.quote?.qty ?? "数量待补充"}；汇率{" "}
                {x.quote?.fx ?? "待核验"}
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
