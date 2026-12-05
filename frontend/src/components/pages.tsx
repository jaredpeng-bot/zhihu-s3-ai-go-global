import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  FileText,
  Globe2,
  Inbox,
  Mail,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  Wallet,
  Building2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Button } from "./ui/button";
import { formatMoney, stageLabels, type Customer } from "../data";
import type { ProjectView, TradeEngine } from "../engine";
import { useState } from "react";

export type Workflow = (nav: string, tab?: string, id?: string) => void;
export function Overview({
  view,
  customers,
  open,
  setPage,
}: {
  view: ProjectView;
  customers: Customer[];
  open: Workflow;
  setPage: (page: string) => void;
}) {
  const state = view.state,
    q = view.quote;
  const tasks = [
    {
      done: state.approvals.path,
      title: "确认起步路径与市场",
      desc: "从资金、时间和可用资源出发，确定当前方向。",
      action: () => open("onboard"),
    },
    {
      done: state.approvals.factLock,
      title: "核实供应商与成本",
      desc: "确认样品、材质与书面报价，形成可信成本底表。",
      action: () => open("supplier"),
    },
    {
      done: state.approvals.quote,
      title: "推进询盘与首份报价",
      desc: "先核验客户和付款条件，再批准报价。",
      action: () => open("business", "quote"),
    },
  ];
  return (
    <>
      <div className="section-intro">
        <div>
          <span className="eyebrow">YOUR WORKSPACE, IN FOCUS</span>
          <h2>把注意力留给下一步。</h2>
          <p>从客户到第一笔订单，每一次推进都有据可查。</p>
        </div>
        <Button onClick={() => open("onboard")}>
          查看我的规划
          <ArrowUpRight />
        </Button>
      </div>
      <div className="summary-strip">
        <div>
          <span>工作区客户</span>
          <strong>
            {customers.length}
            <small>家</small>
          </strong>
        </div>
        <div>
          <span>本地订单</span>
          <strong>
            {state.orders.length}
            <small>笔</small>
          </strong>
        </div>
        <div>
          <span>成本参考 / 件</span>
          <strong>{formatMoney(q.unit, "CNY")}</strong>
        </div>
        <div>
          <span>待核实事实</span>
          <strong>
            {state.facts.filter((f: any) => f.status !== "confirmed").length}
            <small>项</small>
          </strong>
        </div>
      </div>
      <div className="overview-grid">
        <section className="surface">
          <div className="section-heading">
            <h3>当前优先事项</h3>
            <span>{tasks.filter((t) => t.done).length} / 3 已完成</span>
          </div>
          {tasks.map((t, i) => (
            <button className="task-item" key={t.title} onClick={t.action}>
              <span className={"task-number " + (t.done ? "complete" : "")}>
                {t.done ? <Check size={14} /> : i + 1}
              </span>
              <div>
                <b>{t.title}</b>
                <small>{t.desc}</small>
              </div>
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
        <section className="surface">
          <div className="section-heading">
            <h3>最近活动</h3>
            <span>项目记录</span>
          </div>
          <div className="activity-list">
            {state.logs.slice(0, 5).map((log: any, i: number) => (
              <div className="activity" key={i}>
                <span className="activity-dot" />
                <div>
                  <b>{log.actor}</b>
                  <p>{log.action}</p>
                  <small>
                    {log.date || ""} {log.time}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="surface overview-next">
        <Building2 size={20} />
        <div>
          <h3>客户关系，从一次有准备的沟通开始。</h3>
          <p>查看客户背景、跟进记录与当前阶段，和 Copilot 一起准备下一步。</p>
        </div>
        <Button onClick={() => setPage("customers")}>
          进入客户管理
          <ArrowRight />
        </Button>
      </section>
      <p className="data-footnote">
        当前资料可能包含离线示例与未核验输入，所有成本与订单须核实后用于实际业务。
      </p>
    </>
  );
}

export function Markets({
  view,
  engine,
  open,
  notify,
}: {
  view: ProjectView;
  engine: TradeEngine;
  open: Workflow;
  notify: (s: string) => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <>
      <div className="view-tabs">
        <button className="active">
          市场比较 <span>{view.markets.length}</span>
        </button>
        <button onClick={() => open("onboard")}>
          我的起步规划
          <ArrowUpRight size={13} />
        </button>
        <button onClick={() => open("wiki")}>合规与术语</button>
      </div>
      <div className="market-summary">
        <Globe2 size={27} />
        <div>
          <h3>从适合你的市场开始，而不是最大的市场。</h3>
          <p>
            按当前个人档案进行规则匹配。政策、运价和税率为参考资料，实际交易前请核验。
          </p>
        </div>
      </div>
      <div className="table-toolbar">
        <div className="table-search">
          <Search size={15} />
          <input
            aria-label="搜索市场"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索国家或目的港…"
          />
        </div>
        <Button size="sm" onClick={() => open("profile")}>
          修改匹配条件
        </Button>
      </div>
      <div className="table-scroll">
        <table className="business-table market-table">
          <thead>
            <tr>
              <th>目标市场</th>
              <th>规则匹配</th>
              <th>目的港</th>
              <th>运输参考</th>
              <th>合规关注</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {view.markets
              .filter((m) =>
                (m.name + m.en + m.port)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .sort((a, b) => b.score - a.score)
              .map((m) => (
                <tr key={m.id}>
                  <td>
                    <div className="market-name">
                      <span className="country-code">{m.id}</span>
                      <div>
                        <b>{m.name}</b>
                        <small>{m.en}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="score-cell">
                      <span className="score-track">
                        <i style={{ width: m.score + "%" }} />
                      </span>
                      {m.score}
                    </span>
                  </td>
                  <td>{m.port}</td>
                  <td>
                    {m.logistics.join("–")} 天{" "}
                    <small className="inline-note">示例</small>
                  </td>
                  <td>{m.certReq.join(" / ")}</td>
                  <td>
                    <Button
                      size="sm"
                      variant={
                        m.id === view.state.marketId ? "ghost" : "outline"
                      }
                      onClick={() => {
                        engine.invoke("chooseMarket", m.id);
                        notify("已切换市场，相关事实与报价需重新核验");
                      }}
                    >
                      {m.id === view.state.marketId ? "当前参考" : "选择市场"}
                    </Button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <section className="surface market-bottom">
        <div>
          <span className="eyebrow">A PRACTICAL NEXT STEP</span>
          <h3>市场明确之后，让产品与供应链跟上。</h3>
          <p>用现有成本规则排查门槛，再确认供应商与样品。</p>
        </div>
        <Button variant="default" onClick={() => open("onboard")}>
          继续选品与测算
          <ArrowRight />
        </Button>
      </section>
    </>
  );
}

export function OperationalPage({
  page,
  view,
  customers,
  open,
}: {
  page: string;
  view: ProjectView;
  customers: Customer[];
  open: Workflow;
}) {
  if (page === "suppliers")
    return (
      <>
        <div className="view-tabs">
          <button className="active">
            候选供应商 <span>{view.state.suppliers.length}</span>
          </button>
          <button onClick={() => open("supplier", "chat")}>沟通记录</button>
          <button onClick={() => open("supplier", "lock")}>样品与核验</button>
        </div>
        <div className="table-toolbar">
          <span className="toolbar-caption">
            {view.categories.find((c) => c.id === view.state.categoryId)?.name}{" "}
            · 样例与手动录入
          </span>
          <Button size="sm" onClick={() => open("supplier", "compare")}>
            <Plus />
            添加 / 比选
          </Button>
        </div>
        <div className="table-scroll">
          <table className="business-table">
            <thead>
              <tr>
                <th>供应商</th>
                <th>所在地</th>
                <th>参考单价</th>
                <th>起订量</th>
                <th>核验状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {view.state.suppliers.map((s: any) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.name}</b>
                    <small className="cell-sub">
                      {s.sample ? "示例供应商" : "用户录入"}
                    </small>
                  </td>
                  <td>{s.belt}</td>
                  <td>{formatMoney(s.price, "CNY")}</td>
                  <td>{s.moq} 件</td>
                  <td>
                    <span className="stage stage-new">
                      <i />
                      {s.cert}
                    </span>
                  </td>
                  <td>
                    <Button
                      size="sm"
                      onClick={() => open("supplier", "chat", s.id)}
                    >
                      查看与沟通
                      <ArrowUpRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="data-footnote">
          示例价格不是工厂实时报价；详细询价、样品记录和事实锁定沿用原业务校验。
        </p>
      </>
    );
  if (page === "orders" || page === "logistics") {
    const orders = view.state.orders;
    return (
      <>
        <div className="view-tabs">
          <button className="active">
            {page === "logistics" ? "订单追踪" : "全部订单"}{" "}
            <span>{orders.length}</span>
          </button>
          <button onClick={() => open("business", "quote")}>报价工作台</button>
          <button onClick={() => open("business", "order")}>单证与风控</button>
        </div>
        {orders.length ? (
          <div className="table-scroll">
            <table className="business-table">
              <thead>
                <tr>
                  <th>订单编号</th>
                  <th>客户</th>
                  <th>金额</th>
                  <th>当前阶段</th>
                  <th>预计发货</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o: any) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.id}</b>
                      <small className="cell-sub">
                        {o.sample ? "离线示例" : "用户记录"}
                      </small>
                    </td>
                    <td>{o.buyer}</td>
                    <td>{formatMoney(o.quote.price * o.quote.qty)}</td>
                    <td>
                      <span className="stage stage-contacted">
                        <i />
                        {o.nodes.find((n: any) => !n.done)?.name || "已结案"}
                      </span>
                    </td>
                    <td>{o.shipDate || "待确认"}</td>
                    <td>
                      <Button
                        size="sm"
                        onClick={() =>
                          open(
                            "business",
                            page === "logistics" ? "trace" : "quote",
                            o.id,
                          )
                        }
                      >
                        查看订单
                        <ArrowUpRight />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={page === "logistics" ? <Truck /> : <Package />}
            title="从第一份确认的报价开始"
            description="完成供应商与成本核验后，在报价工作台批准报价，订单将沿原流程创建。"
            action="打开报价工作台"
            onClick={() => open("business", "quote")}
          />
        )}
      </>
    );
  }
  if (page === "inquiry")
    return (
      <>
        <div className="view-tabs">
          <button className="active">当前询盘</button>
          <button onClick={() => open("acquire", "inquiry")}>
            诊断与客户建档
          </button>
        </div>
        <section className="surface inquiry-detail">
          <div className="section-heading">
            <h3>{view.state.inquiry.buyer || "待确认买家"}</h3>
            <span className="tiny-label">
              {view.state.preset === "pro" ? "示例询盘" : "当前记录"}
            </span>
          </div>
          <pre>
            {view.state.inquiry.text ||
              "尚未录入询盘，粘贴客户的原始内容开始分析。"}
          </pre>
          <div className="inquiry-note">
            <ShieldCheck size={17} />
            <span>核实身份、规格、数量与付款条款后，再进入报价。</span>
          </div>
          <Button variant="default" onClick={() => open("acquire", "inquiry")}>
            分析询盘与风险
            <ArrowRight />
          </Button>
        </section>
      </>
    );
  if (page === "outreach")
    return (
      <>
        <div className="view-tabs">
          <button className="active">内容与邮件</button>
          <button onClick={() => open("acquire", "b2b")}>B2B 找客</button>
        </div>
        <section className="surface outreach-surface">
          <div className="outreach-icon">
            <Mail size={25} />
          </div>
          <h2>每一封邮件，都从真实需求出发。</h2>
          <p>
            结合当前市场、品类与已确认事实生成内容，审核后复制到你的发送渠道。
          </p>
          <div className="outreach-columns">
            <div>
              <span>01</span>
              <h3>明确目标</h3>
              <p>选择客户与市场，识别具体采购场景。</p>
            </div>
            <div>
              <span>02</span>
              <h3>准备内容</h3>
              <p>用事实写规格、价值与下一步，避免未经确认的承诺。</p>
            </div>
            <div>
              <span>03</span>
              <h3>审核与跟进</h3>
              <p>由你审核内容和发送；发布记录进入业务活动。</p>
            </div>
          </div>
          <Button variant="default" onClick={() => open("acquire", "social")}>
            进入内容工作台
            <ArrowUpRight />
          </Button>
        </section>
      </>
    );
  return (
    <Empty
      icon={<Inbox />}
      title="选择一项业务任务开始"
      description="所有操作使用当前项目的已有业务规则。"
      action="查看当前工作"
      onClick={() => open("today")}
    />
  );
}

export function Analytics({
  view,
  customers,
}: {
  view: ProjectView;
  customers: Customer[];
}) {
  const counts = Object.entries(
    customers.reduce<Record<string, number>>(
      (a, c) => ({ ...a, [c.country]: (a[c.country] || 0) + 1 }),
      {},
    ),
  ).map(([name, value]) => ({ name, value }));
  const costs = ["purchase", "domestic", "freight", "cert"].map((key, i) => ({
    name: ["采购", "国内费用", "运费", "合规摊销"][i],
    value: view.state.cost[key] || 0,
  }));
  return (
    <>
      <div className="view-tabs">
        <button className="active">业务概览</button>
        <span className="toolbar-caption">依据当前项目记录，含示例</span>
      </div>
      <div className="summary-strip">
        <div>
          <span>客户记录</span>
          <strong>{customers.length}</strong>
        </div>
        <div>
          <span>洽谈中的客户</span>
          <strong>
            {customers.filter((c) => c.stage === "negotiating").length}
          </strong>
        </div>
        <div>
          <span>已记录订单</span>
          <strong>{view.state.orders.length}</strong>
        </div>
        <div>
          <span>已结案订单</span>
          <strong>
            {
              view.state.orders.filter((o: any) =>
                o.nodes.every((n: any) => n.done),
              ).length
            }
          </strong>
        </div>
      </div>
      <div className="analytics-grid">
        <section className="surface">
          <div className="section-heading">
            <h3>客户地域分布</h3>
            <span>当前列表 · 家</span>
          </div>
          <div className="chart">
            {counts.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={counts} barSize={30}>
                  <CartesianGrid vertical={false} stroke="#EDF0F3" />
                  <XAxis
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "#667085", fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "#667085", fontSize: 11 }}
                  />
                  <Tooltip cursor={{ fill: "#F8F9FB" }} />
                  <Bar
                    dataKey="value"
                    name="客户数"
                    fill="#3458D4"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="muted">暂无客户记录</p>
            )}
          </div>
        </section>
        <section className="surface">
          <div className="section-heading">
            <h3>单件成本构成</h3>
            <span>CNY · 参考输入</span>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={costs} barSize={20}>
                <CartesianGrid horizontal={false} stroke="#EDF0F3" />
                <XAxis
                  type="number"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#667085", fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={65}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#667085", fontSize: 11 }}
                />
                <Tooltip />
                <Bar dataKey="value" name="成本" radius={[0, 3, 3, 0]}>
                  {costs.map((_, i) => (
                    <Cell
                      key={i}
                      fill={["#3458D4", "#6D87DF", "#9AADE9", "#C5D0F4"][i]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
      <p className="data-footnote">
        未记录的成交不计入统计。图表不是实时行情或收益预测；成本公式与核验要求沿用现有工作台。
      </p>
    </>
  );
}
function Empty({
  icon,
  title,
  description,
  action,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="empty-state large-empty">
      {icon}
      <h3>{title}</h3>
      <p>{description}</p>
      <Button onClick={onClick}>
        {action}
        <ArrowRight />
      </Button>
    </div>
  );
}
