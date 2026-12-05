import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Command as CommandIcon,
  Download,
  Ellipsis,
  FileText,
  Globe2,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Mail,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Button } from "./components/ui/button";
import { Sheet, SheetContent } from "./components/ui/sheet";
import {
  CompanyAvatar,
  CustomerTable,
  Stage,
} from "./components/customer-table";
import { Copilot } from "./components/copilot";
import { Onboarding, ProfilePage } from "./components/onboarding";
import {
  Analytics,
  Markets,
  OperationalPage,
  Overview,
} from "./components/pages";
import {
  countryCodes,
  sampleCustomers,
  stageLabels,
  type Customer,
  type CustomerStage,
} from "./data";
import {
  engineDocument,
  normalizeCustomers,
  type TradeEngine,
  type ProjectView,
} from "./engine";

const navigation = [
  { id: "overview", label: "工作概览", en: "Overview", icon: LayoutDashboard },
  {
    id: "onboarding",
    label: "新手起步",
    en: "Getting Started",
    icon: ListChecks,
  },
  { id: "profile", label: "个人档案", en: "My Profile", icon: FileText },
  { id: "markets", label: "市场情报", en: "Market Intelligence", icon: Globe2 },
  { id: "leads", label: "线索发现", en: "Lead Discovery", icon: Target },
  {
    id: "customers",
    label: "客户管理",
    en: "Customer Management",
    icon: Users,
  },
  { id: "inquiry", label: "询盘中心", en: "Inquiry Center", icon: Inbox },
  { id: "outreach", label: "邮件与触达", en: "Email & Outreach", icon: Mail },
  {
    id: "suppliers",
    label: "供应商",
    en: "Supplier Management",
    icon: Building2,
  },
  {
    id: "orders",
    label: "报价与订单",
    en: "Quotations & Orders",
    icon: Wallet,
  },
  { id: "logistics", label: "物流追踪", en: "Logistics Tracking", icon: Truck },
  { id: "analytics", label: "数据分析", en: "Analytics", icon: Activity },
];
export default function App() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [engine, setEngine] = useState<TradeEngine | null>(null),
    [view, setView] = useState<ProjectView | null>(null);
  const [page, setPage] = useState("onboarding"),
    [collapsed, setCollapsed] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [copilot, setCopilot] = useState(() => innerWidth >= 1280),
    [command, setCommand] = useState(false),
    [notifications, setNotifications] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null),
    [detail, setDetail] = useState<Customer | null>(null),
    [addOpen, setAddOpen] = useState(false),
    [workflow, setWorkflow] = useState<string | null>(null),
    [toast, setToast] = useState(""),
    [auth, setAuth] = useState<any>(null),
    [authConfirm, setAuthConfirm] = useState(false),
    [note, setNote] = useState("");
  const [form, setForm] = useState({
      name: "",
      contact: "",
      country: "德国",
      email: "",
      category: "宠物用品",
    }),
    [resumeCode, setResumeCode] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [term, setTerm] = useState<string | null>(null);
  const projectSeen = useRef<string | undefined>(undefined),
    initialPage = useRef(false);
  const importInput = useRef<HTMLInputElement>(null);
  const html = useMemo(engineDocument, []);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  }, []);
  const storedCustomers = useMemo(
    () => (view ? normalizeCustomers(view.state) : []),
    [view],
  );
  const isExample = storedCustomers.length === 0;
  const customers = isExample ? sampleCustomers : storedCustomers;
  const activeCustomer = selected
    ? customers.find((c) => c.id === selected.id) || customers[0] || null
    : customers[0] || null;
  const current = navigation.find((n) => n.id === page) || {
    label: "设置",
    en: "Settings",
    icon: Settings2,
  };
  const glossaryEntry = view?.glossary.find((item) => item.id === term);
  const navigate = useCallback((id: string) => {
    setPage(id);
    setMobileNav(false);
  }, []);
  useLayoutEffect(() => {
    if (!view) return;
    if (!initialPage.current) {
      initialPage.current = true;
      if (view.state.customers.length || view.state.orders.length)
        setPage("customers");
    }
    const id = view.meta.id;
    if (projectSeen.current && id && projectSeen.current !== id) {
      setSelected(null);
      setDetail(null);
      setNote("");
      setWorkflow(null);
      setTerm(null);
    }
    if (id) projectSeen.current = id;
  }, [view?.meta.id, !!view]);
  useEffect(() => {
    const handle = (e: Event) => setTerm((e as CustomEvent<string>).detail);
    window.addEventListener("trade:glossary", handle);
    const flush = () => engine?.invoke("flushLifecycle");
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("trade:glossary", handle);
      window.removeEventListener("pagehide", flush);
    };
  }, [engine]);
  const openWorkflow = useCallback(
    (nav: string, tab?: string, id?: string) => {
      if (nav === "profile" || nav === "onboard") {
        navigate(nav === "profile" ? "profile" : "onboarding");
        return;
      }
      if (!engine) return;
      engine.invoke("openWorkflow", nav, tab, id);
      setWorkflow(nav);
    },
    [engine, navigate],
  );
  async function loadAuth() {
    try {
      const r = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (!r.ok) throw Error();
      const data = await r.json();
      setAuth(data);
      if (data.oauth_enabled && data.pending) setAuthConfirm(true);
    } catch {
      setAuth(null);
    }
  }
  useEffect(() => {
    loadAuth();
    const handle = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand((v) => !v);
      }
      if (e.key === "Escape") {
        setWorkflow(null);
        setMobileNav(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
    };
    const toastEvent = (e: Event) => notify((e as CustomEvent<string>).detail);
    window.addEventListener("keydown", handle);
    window.addEventListener("trade:toast", toastEvent);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("trade:toast", toastEvent);
    };
  }, [notify]);
  useEffect(() => {
    if (!engine) return;
    const update = () => setView(engine.snapshot());
    update();
    return engine.subscribe(update);
  }, [engine]);
  function connectEngine() {
    const bridge = (
      frame.current?.contentWindow as Window & { TradeBridge?: TradeEngine }
    )?.TradeBridge;
    if (bridge) {
      setEngine(bridge);
      setView(bridge.snapshot());
    }
  }
  function persistCustomer(customer: Customer) {
    if (!engine) return;
    if (isExample) {
      sampleCustomers.forEach((c) => engine.invoke("addCustomer", c));
      return;
    }
    if (!storedCustomers.some((c) => c.id === customer.id))
      engine.invoke("addCustomer", customer);
  }
  const setStage = useCallback(
    (customer: Customer, stage: CustomerStage) => {
      persistCustomer(customer);
      engine?.invoke("updateCustomer", customer.id, { stage });
      notify("客户阶段已更新");
    },
    [engine, storedCustomers, notify],
  );
  function bulk(ids: string[], stage: CustomerStage) {
    customers.filter((c) => ids.includes(c.id)).forEach(persistCustomer);
    engine?.invoke("bulkStatus", ids, stage);
    notify("已更新所选客户");
  }
  const selectCustomer = useCallback((customer: Customer) => {
    setSelected(customer);
    setDetail(customer);
    setNote(customer.note || "");
  }, []);
  async function loadDemo() {
    if (
      storedCustomers.some((c) => !c.sample) &&
      !confirm("当前工作区包含用户录入资料。载入示例将替换当前进度，是否继续？")
    )
      return;
    engine?.invoke("loadDemo", sampleCustomers);
    notify("已载入虚构示例工作区，未连接实时商业数据");
  }
  function addCustomer() {
    if (!form.name.trim()) return;
    const customer: Customer = {
      ...form,
      id: "c-" + crypto.randomUUID(),
      flag: countryCodes[form.country] || "—",
      city: "待补充",
      domain: form.email.split("@")[1] || "未填写",
      stage: "new",
      score: 0,
      lastActivity: new Date().toISOString().slice(0, 10),
      owner: "DC",
      sample: false,
    };
    engine?.invoke("addCustomer", customer);
    setAddOpen(false);
    setForm({
      name: "",
      contact: "",
      country: "德国",
      email: "",
      category: "宠物用品",
    });
    setSelected(customer);
    notify("客户已添加并保存到当前项目");
  }
  async function importCsv(file?: File) {
    if (!file || !engine) return;
    setImportBusy(true);
    try {
      const text = await file.text();
      const rows = text
        .replace(/^\uFEFF/, "")
        .trim()
        .split(/\r?\n/)
        .map(
          (line) =>
            line
              .match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)
              ?.map((v) =>
                v.replace(/,$/, "").replace(/^"|"$/g, "").replaceAll('""', '"'),
              )
              .filter((_, i, a) => i < a.length - 1) || [],
        );
      if (rows.length < 2) throw Error();
      let count = 0;
      for (const values of rows.slice(1)) {
        if (!values[0]?.trim()) continue;
        engine.invoke("addCustomer", {
          id: "c-" + crypto.randomUUID(),
          name: values[0],
          country: values[1] || "待核验",
          contact: values[2] || "待补充",
          email: values[4] || "",
          domain: values[4]?.split("@")[1] || "未填写",
          city: "待补充",
          category: "待核验",
          flag: countryCodes[values[1]] || "—",
          stage: "new",
          score: 0,
          lastActivity: new Date().toISOString().slice(0, 10),
          owner: "DC",
          sample: false,
        });
        count++;
      }
      notify("已导入 " + count + " 家客户，请核实资料");
    } catch {
      notify("无法读取 CSV，请使用列：公司、国家、联系人、阶段、邮箱");
    } finally {
      setImportBusy(false);
      if (importInput.current) importInput.current.value = "";
    }
  }
  const logo = (
    <span className="brand-mark">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 6h6l-6 12h6M14 6h5l-5 12h5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
  return (
    <div
      className={
        "workspace-shell " +
        (page === "onboarding" || page === "profile"
          ? "planning-workspace "
          : "") +
        (collapsed ? "sidebar-collapsed " : "") +
        (copilot ? "with-copilot " : "")
      }
    >
      <aside
        className={"global-sidebar " + (mobileNav ? "mobile-open" : "")}
        aria-label="全局导航"
      >
        <div className="workspace-switcher">
          <Dropdown.Root>
            <Dropdown.Trigger asChild>
              <button className="workspace-trigger">
                {logo}
                <span>
                  <b>知海工作空间</b>
                  <small>International trade</small>
                </span>
                <ChevronsUpDown size={13} />
              </button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content
                className="dropdown workspace-menu"
                sideOffset={6}
              >
                <div className="dropdown-label">工作空间</div>
                <Dropdown.Item
                  className="dropdown-item"
                  onSelect={() => notify("当前正在使用此项目")}
                >
                  <Check size={14} />
                  当前项目
                </Dropdown.Item>
                <Dropdown.Item className="dropdown-item" onSelect={loadDemo}>
                  <BookOpen size={14} />
                  载入示例工作区
                </Dropdown.Item>
                <Dropdown.Separator className="dropdown-separator" />
                <Dropdown.Item
                  className="dropdown-item"
                  onSelect={() => navigate("settings")}
                >
                  <Settings2 size={14} />
                  项目与设置
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
          <button
            className="sidebar-collapse icon-button"
            aria-label="折叠侧栏"
            onClick={() => setCollapsed((c) => !c)}
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
        {collapsed && (
          <button
            className="expand-sidebar icon-button"
            aria-label="展开侧栏"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftClose size={17} style={{ transform: "rotate(180deg)" }} />
          </button>
        )}
        <button className="global-search" onClick={() => setCommand(true)}>
          <Search size={15} />
          <span>搜索工作空间</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="nav-section-label">工作空间</div>
        <nav>
          {navigation.map((n, i) => (
            <button
              key={n.id}
              title={n.label}
              className={
                "nav-link " +
                (page === n.id ? "active" : "") +
                (i === 6 ? " nav-divider" : "")
              }
              onClick={() => navigate(n.id)}
            >
              <n.icon size={17} />
              <span>{n.label}</span>
              {n.id === "inquiry" && view?.state.inquiry.text && (
                <small>1</small>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={"nav-link " + (page === "settings" ? "active" : "")}
            onClick={() => navigate("settings")}
          >
            <Settings2 size={17} />
            <span>设置</span>
          </button>
          <button className="nav-link" onClick={() => setNotifications(true)}>
            <Bell size={17} />
            <span>通知与活动</span>
            <i className="notification-dot" />
          </button>
          <div className="sidebar-user">
            <span className="user-avatar">{auth?.user?.name?.[0] || "董"}</span>
            <span>
              <b>{auth?.user?.name || "董子晨"}</b>
              <small>{auth?.user ? "已登录账号" : "个人工作空间"}</small>
            </span>
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <button className="icon-button" aria-label="用户菜单">
                  <Ellipsis size={17} />
                </button>
              </Dropdown.Trigger>
              <Dropdown.Portal>
                <Dropdown.Content className="dropdown" align="start">
                  <Dropdown.Item
                    className="dropdown-item"
                    onSelect={() => openWorkflow("profile")}
                  >
                    个人信息与规划
                  </Dropdown.Item>
                  <Dropdown.Item
                    className="dropdown-item"
                    onSelect={() => navigate("settings")}
                  >
                    项目与账号设置
                  </Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Portal>
            </Dropdown.Root>
          </div>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="mobile-nav-overlay"
          aria-label="关闭导航"
          onClick={() => setMobileNav(false)}
        />
      )}
      <div className="workspace-main">
        <header className="workspace-header">
          <button
            className="icon-button mobile-menu"
            aria-label="打开导航"
            onClick={() => setMobileNav(true)}
          >
            <Menu size={18} />
          </button>
          <div className="breadcrumb">
            <span>工作空间</span>
            <ChevronRight size={13} />
            <b>{current.label}</b>
          </div>
          <div className="header-actions">
            <button
              className="icon-button"
              aria-label="搜索"
              onClick={() => setCommand(true)}
            >
              <Search size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="帮助"
              onClick={() => {
                navigate("settings");
                notify("使用说明位于设置页");
              }}
            >
              <HelpCircle size={17} />
            </button>
            <span className="header-divider" />
            <Button
              size="sm"
              variant={copilot ? "ghost" : "outline"}
              className={copilot ? "copilot-toggle active" : "copilot-toggle"}
              onClick={() => setCopilot((v) => !v)}
            >
              <Sparkles />
              Copilot{copilot ? <ChevronDown /> : <PanelRightOpen />}
            </Button>
          </div>
        </header>
        <main className="page-content" id="workspace-main">
          <div className="page-heading">
            <div>
              <div className="page-eyebrow">{current.en}</div>
              <h1>
                {current.label}
                {(page === "customers" || page === "leads") && (
                  <span className="record-count">{customers.length}</span>
                )}
              </h1>
              <p>
                {
                  (
                    {
                      customers: "管理全球客户关系，让每一次跟进更有方向。",
                      onboarding:
                        "从个人约束到起步方案，让对话真正影响你的选择。",
                      profile: "对话、个人档案与业务规则共用同一份项目状态。",
                      leads: "发现、整理与验证潜在客户，建立有价值的联系。",
                      markets: "结合个人约束，比较市场、合规与产品机会。",
                      overview: "你的业务进度、关键任务与下一步。",
                      inquiry: "从客户原始需求出发，识别风险并推动跟进。",
                      outreach: "以已核实事实为基础，准备有针对性的内容。",
                      suppliers: "把供应商比选、沟通与样品核验放在一起。",
                      orders: "用可追溯的成本和明确的条款推进交易。",
                      logistics: "按订单节点记录凭证与发货进度。",
                      analytics: "只分析已记录的业务数据。",
                      settings: "管理你的工作空间、项目恢复与账号。",
                    } as Record<string, string>
                  )[page]
                }
              </p>
            </div>
            <div className="page-heading-actions">
              {page === "customers" || page === "leads" ? (
                <>
                  {page === "leads" && (
                    <Button onClick={() => openWorkflow("acquire", "b2b")}>
                      <Search />
                      探索线索
                    </Button>
                  )}
                  <Button
                    onClick={() => importInput.current?.click()}
                    disabled={importBusy}
                  >
                    {importBusy ? (
                      <Loader2 className="spin" />
                    ) : (
                      <ArrowDownToLine />
                    )}
                    导入
                  </Button>
                  <Button variant="default" onClick={() => setAddOpen(true)}>
                    <Plus />
                    添加客户
                  </Button>
                </>
              ) : page === "orders" ? (
                <Button
                  variant="default"
                  onClick={() => openWorkflow("business", "quote")}
                >
                  <Plus />
                  创建报价
                </Button>
              ) : page === "suppliers" ? (
                <Button
                  variant="default"
                  onClick={() => openWorkflow("supplier", "compare")}
                >
                  <Plus />
                  添加供应商
                </Button>
              ) : null}
            </div>
          </div>
          {!view ? (
            <div className="workspace-loading" role="status">
              <Loader2 className="spin" />
              <h3>正在载入你的工作空间…</h3>
              <p>恢复本地进度与当前项目。</p>
            </div>
          ) : (
            <>
              {(page === "customers" || page === "leads") && (
                <>
                  <div className="data-notice">
                    <span className="demo-indicator" />
                    <span>
                      {isExample
                        ? "示例视图"
                        : customers.every((c) => c.sample)
                          ? "示例工作区"
                          : "当前项目"}
                    </span>
                    <span className="notice-detail">
                      {isExample
                        ? "以下公司与联系人均为虚构示例。添加或导入你的客户开始工作。"
                        : "客户资料来自当前项目，示例记录已单独标记。"}
                    </span>
                    {isExample && (
                      <button onClick={loadDemo}>
                        使用示例工作区
                        <ArrowRight size={12} />
                      </button>
                    )}
                  </div>
                  <CustomerTable
                    customers={customers}
                    onSelect={selectCustomer}
                    onAdd={() => setAddOpen(true)}
                    onBulk={bulk}
                    onStage={setStage}
                    notify={notify}
                    savedViews={view.state.uiV2?.savedViews || []}
                    onSaveViews={(views) => engine?.invoke("saveViews", views)}
                  />
                </>
              )}
              {page === "onboarding" && engine && (
                <Onboarding
                  view={view}
                  engine={engine}
                  notify={notify}
                  openSupplier={() => openWorkflow("supplier", "compare")}
                  onStepChat={() => setCopilot(true)}
                />
              )}
              {page === "profile" && engine && (
                <ProfilePage
                  view={view}
                  engine={engine}
                  notify={notify}
                  onPlanning={() => navigate("onboarding")}
                />
              )}
              {page === "overview" && (
                <Overview
                  view={view}
                  customers={storedCustomers}
                  open={openWorkflow}
                  setPage={navigate}
                />
              )}
              {page === "markets" && engine && (
                <Markets
                  view={view}
                  engine={engine}
                  open={openWorkflow}
                  notify={notify}
                />
              )}
              {[
                "suppliers",
                "orders",
                "logistics",
                "inquiry",
                "outreach",
              ].includes(page) && (
                <OperationalPage
                  page={page}
                  view={view}
                  customers={storedCustomers}
                  open={openWorkflow}
                />
              )}
              {page === "analytics" && (
                <Analytics view={view} customers={storedCustomers} />
              )}
              {page === "settings" && (
                <div className="settings-layout">
                  <section className="settings-section">
                    <h3>项目与数据</h3>
                    <p>
                      数据先保存在本机，并通过现有 ProjectStore
                      同步。项目码可恢复完整工作进度，请勿公开分享。
                    </p>
                    <div className="settings-row">
                      <span>保存状态</span>
                      <span className="subtle-status">{view.status}</span>
                      <Button size="sm" onClick={() => engine?.invoke("save")}>
                        重新同步
                      </Button>
                    </div>
                    {view.remoteAvailable ? (
                      <label className="field-label">
                        当前项目码
                        <div className="input-with-action">
                          <input
                            readOnly
                            value={view.meta.code || "服务暂不可用"}
                          />
                          <Button
                            onClick={() => {
                              if (view.meta.code)
                                navigator.clipboard
                                  .writeText(view.meta.code)
                                  .then(() => notify("项目码已复制"))
                                  .catch(() =>
                                    notify("复制失败，请手动选择项目码复制"),
                                  );
                            }}
                            disabled={!view.meta.code}
                          >
                            复制
                          </Button>
                        </div>
                      </label>
                    ) : (
                      <p className="data-footnote" role="status">
                        远端暂不可用，项目码已隐藏；当前进度仍保存在本机，恢复后自动补传。
                      </p>
                    )}
                    <label className="field-label">
                      恢复其他项目
                      <div className="input-with-action">
                        <input
                          aria-label="恢复项目码"
                          placeholder="输入 6 位项目码"
                          maxLength={6}
                          value={resumeCode}
                          onChange={(e) =>
                            setResumeCode(e.target.value.toUpperCase())
                          }
                        />
                        <Button
                          disabled={resumeCode.length !== 6}
                          onClick={() => engine?.invoke("resume", resumeCode)}
                        >
                          恢复项目
                        </Button>
                      </div>
                    </label>
                  </section>
                  <section className="settings-section">
                    <h3>个人资料与账号</h3>
                    <p>
                      预算、时间与供应链约束会影响选品和市场匹配。现有账号使用
                      Cookie 登录，前端不保存访问令牌。
                    </p>
                    <Button onClick={() => openWorkflow("profile")}>
                      编辑个人档案
                      <ArrowUpRight />
                    </Button>
                    {auth?.oauth_enabled &&
                      (auth.user ? (
                        <Button
                          onClick={async () => {
                            try {
                              await engine?.invoke("logout");
                              await loadAuth();
                              notify("已退出登录");
                            } catch {
                              notify("退出失败，请稍后重试");
                            }
                          }}
                        >
                          退出 @{auth.user.name}
                        </Button>
                      ) : (
                        <Button
                          onClick={async () => {
                            try {
                              const r = await fetch("/api/auth/me", {
                                credentials: "same-origin",
                              });
                              if (!r.ok) throw Error();
                              const state = await r.json();
                              if (!state.oauth_enabled) throw Error();
                              await engine?.invoke("save");
                              location.assign("/api/auth/zhihu/start");
                            } catch {
                              setAuth(null);
                              notify("登录暂不可用，当前本地进度已保留");
                            }
                          }}
                        >
                          知乎登录
                        </Button>
                      ))}
                  </section>
                  <section className="settings-section">
                    <h3>业务工具与使用说明</h3>
                    <p>
                      客户表格支持搜索、筛选、排序、显示列、阶段编辑和批量操作。快捷键
                      Ctrl / ⌘ K 搜索；Shift + Enter 在 AI 输入中换行。
                    </p>
                    <div className="settings-tools">
                      <Button onClick={() => openWorkflow("facts")}>
                        事实库
                        <ArrowUpRight />
                      </Button>
                      <Button onClick={() => openWorkflow("wiki")}>
                        外贸术语与参考
                        <ArrowUpRight />
                      </Button>
                      <Button onClick={() => openWorkflow("channels")}>
                        渠道管理
                        <ArrowUpRight />
                      </Button>
                      <Button onClick={() => openWorkflow("team")}>
                        多角色协作
                        <ArrowUpRight />
                      </Button>
                      <Button onClick={loadDemo}>载入示例资料</Button>
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
        </main>
        <footer className="workspace-footer">
          <span>知海 · Trade with clarity.</span>
          <span>
            <span className="footer-dot" />
            重要操作由你确认 · 不自动外发
          </span>
        </footer>
      </div>
      {copilot && (
        <Copilot
          engine={engine}
          view={view}
          customer={
            ["customers", "leads"].includes(page) ? activeCustomer : null
          }
          page={page}
          onClose={() => setCopilot(false)}
          onCustomer={() => {
            if (activeCustomer && ["customers", "leads"].includes(page))
              selectCustomer(activeCustomer);
            else navigate("profile");
          }}
          notify={notify}
          onTerm={setTerm}
        />
      )}

      <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent title="客户详情">
          {detail && (
            <div className="customer-detail">
              <div className="detail-company">
                <CompanyAvatar name={detail.name} large />
                <h2>{detail.name}</h2>
                <p>{detail.domain}</p>
                <div>
                  <Stage stage={detail.stage} />
                  {detail.sample && (
                    <span className="tiny-label">虚构示例</span>
                  )}
                </div>
              </div>
              <div className="detail-action-row">
                <Button
                  variant="default"
                  onClick={() => {
                    setSelected(detail);
                    setCopilot(true);
                    setDetail(null);
                    notify("已将此客户关联到 Copilot，可生成邮件草稿");
                  }}
                >
                  <Sparkles />
                  AI 研究与草稿
                </Button>
                <Button
                  onClick={() => {
                    persistCustomer(detail);
                    engine?.invoke("pickCustomer", detail.id);
                    setDetail(null);
                    openWorkflow("business", "trace");
                  }}
                >
                  业务记录
                  <ArrowUpRight />
                </Button>
              </div>
              <div className="detail-tabs">
                <span className="active">概览</span>
                <button
                  onClick={() => {
                    setSelected(detail);
                    setCopilot(true);
                    setDetail(null);
                  }}
                >
                  AI 协作
                </button>
              </div>
              <dl className="record-properties">
                {[
                  ["国家 / 地区", detail.country + " · " + detail.city],
                  ["联系人", detail.contact],
                  ["邮箱", detail.email || "待补充"],
                  ["产品兴趣", detail.category],
                  ["负责人", "董子晨"],
                  [
                    "资料来源",
                    detail.sample ? "虚构国际贸易示例" : "用户手动录入 / 导入",
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="detail-section">
                <h3>客户备注</h3>
                <textarea
                  aria-label="客户备注"
                  placeholder="记录已确认的信息、需求与下次跟进事项…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  size="sm"
                  onClick={() => {
                    persistCustomer(detail);
                    engine?.invoke("updateCustomer", detail.id, { note });
                    notify("备注已保存");
                  }}
                >
                  保存备注
                </Button>
              </div>
              <div className="detail-section">
                <h3>活动时间线</h3>
                <div className="activity">
                  <span className="activity-dot" />
                  <div>
                    <b>资料已整理</b>
                    <p>
                      {detail.sample
                        ? "当前展示为示例档案，尚未进行真实客户背景验证。"
                        : "资料由当前工作区录入，外部信息需独立核验。"}
                    </p>
                    <small>{detail.lastActivity}</small>
                  </div>
                </div>
                {view?.state.logs
                  .filter((log: any) => log.action.includes(detail.name))
                  .slice(0, 5)
                  .map((log: any, i: number) => (
                    <div className="activity" key={i}>
                      <span className="activity-dot" />
                      <div>
                        <b>{log.actor}</b>
                        <p>{log.action}</p>
                        <small>
                          {log.date} {log.time}
                        </small>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={addOpen} onOpenChange={setAddOpen}>
        <SheetContent title="添加客户">
          <form
            className="customer-form"
            onSubmit={(e) => {
              e.preventDefault();
              addCustomer();
            }}
          >
            <h2>建立新的客户关系</h2>
            <p>添加已知信息，其他资料可以在跟进中补全。</p>
            {[
              ["name", "公司名称", "text"],
              ["contact", "联系人", "text"],
              ["email", "邮箱", "email"],
              ["category", "产品兴趣", "text"],
            ].map(([key, label, type]) => (
              <label className="field-label" key={key}>
                {label}
                {key === "name" && <span className="required"> *</span>}
                <input
                  type={type}
                  required={key === "name"}
                  value={form[key as keyof typeof form]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
            <label className="field-label">
              国家 / 地区
              <select
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
              >
                {Object.keys(countryCodes).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <div className="form-note">
              <ShieldCheck size={15} />
              仅保存到当前项目，不会自动联系客户。
            </div>
            <Button variant="default" type="submit">
              创建客户
              <ArrowRight />
            </Button>
          </form>
        </SheetContent>
      </Sheet>
      <Sheet open={notifications} onOpenChange={setNotifications}>
        <SheetContent title="通知与活动">
          <div className="notification-list">
            <p className="muted">当前项目的最近操作记录</p>
            {view?.state.logs.slice(0, 12).map((log: any, i: number) => (
              <div className="activity" key={i}>
                <span className="activity-dot" />
                <div>
                  <b>{log.actor}</b>
                  <p>{log.action}</p>
                  <small>
                    {log.date} {log.time}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
      <Dialog.Root open={command} onOpenChange={setCommand}>
        <Dialog.Portal>
          <Dialog.Overlay className="command-overlay" />
          <Dialog.Content
            className="command-dialog"
            aria-describedby={undefined}
          >
            <Dialog.Title className="sr-only">搜索工作空间</Dialog.Title>
            <Command label="搜索工作空间">
              <div className="command-input">
                <Search size={19} />
                <Command.Input placeholder="搜索页面、客户或业务操作…" />
                <kbd>ESC</kbd>
              </div>
              <Command.List>
                <Command.Empty>没有匹配的页面或客户。</Command.Empty>
                <Command.Group heading="导航">
                  {navigation.map((n) => (
                    <Command.Item
                      key={n.id}
                      value={n.label + " " + n.en}
                      onSelect={() => {
                        navigate(n.id);
                        setCommand(false);
                      }}
                    >
                      <n.icon size={16} />
                      {n.label}
                      <span>{n.en}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="客户">
                  {customers.map((c) => (
                    <Command.Item
                      key={c.id}
                      value={c.name + " " + c.country}
                      onSelect={() => {
                        navigate("customers");
                        selectCustomer(c);
                        setCommand(false);
                      }}
                    >
                      <Building2 size={16} />
                      {c.name}
                      <span>{c.country}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
              <div className="command-footer">
                ↑ ↓ 选择 <span>↵ 打开</span>
              </div>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Sheet open={authConfirm} onOpenChange={setAuthConfirm}>
        <SheetContent
          title={"以 @" + (auth?.pending?.name || "账号") + " 继续"}
        >
          <div className="customer-form">
            <p>
              确认后绑定当前项目，或载入该账号最近的项目。载入已有项目会替换当前本地进度。
            </p>
            <Button
              variant="default"
              onClick={async () => {
                await engine?.invoke("confirmAuth", "link_current");
                setAuthConfirm(false);
                loadAuth();
              }}
            >
              绑定当前项目
            </Button>
            <Button
              onClick={async () => {
                if (confirm("将替换当前本地进度，确定载入吗？")) {
                  await engine?.invoke("confirmAuth", "load_existing");
                  setAuthConfirm(false);
                  loadAuth();
                }
              }}
            >
              载入已有项目
            </Button>
            <Button
              onClick={async () => {
                await engine?.invoke("confirmAuth", "cancel");
                setAuthConfirm(false);
              }}
            >
              取消
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet
        open={!!glossaryEntry}
        onOpenChange={(open) => !open && setTerm(null)}
      >
        <SheetContent title={glossaryEntry?.title || "外贸术语"}>
          {glossaryEntry && (
            <div className="customer-form">
              <h2>{glossaryEntry.title}</h2>
              <p>{glossaryEntry.plain}</p>
              <h3>术语说明</h3>
              <p>{glossaryEntry.standard}</p>
              <div className="form-note">
                <ShieldCheck size={15} />
                离线词条参考，实际交易规则与费用需独立核验。
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {workflow && (
        <>
          <button
            className="workflow-overlay"
            aria-label="关闭业务详情"
            onClick={() => setWorkflow(null)}
          />
          <div className="workflow-heading">
            <span>
              <span className="tiny-label">业务工作台</span>
              {(
                {
                  onboard: "起步与选品",
                  supplier: "供应商与样品",
                  business: "报价、订单与单证",
                  acquire: "获客与询盘",
                  profile: "个人信息与规划",
                  team: "AI 团队",
                  facts: "事实库",
                  wiki: "外贸参考",
                  channels: "渠道管理",
                } as Record<string, string>
              )[workflow] || "业务详情"}
            </span>
            <button
              className="icon-button"
              aria-label="关闭业务工作台"
              onClick={() => setWorkflow(null)}
            >
              <X size={19} />
            </button>
          </div>
        </>
      )}
      <iframe
        id="trade-engine"
        ref={frame}
        title="现有业务规则与详细工作台"
        srcDoc={html}
        onLoad={connectEngine}
        className={"engine-frame " + (workflow ? "engine-visible" : "")}
        aria-hidden={!workflow}
      />
      <input
        type="file"
        accept=".csv,text/csv"
        ref={importInput}
        className="sr-only"
        aria-label="导入客户 CSV"
        onChange={(e) => importCsv(e.target.files?.[0])}
      />
      {toast && (
        <div className="app-toast" role="status">
          <Check size={16} />
          {toast}
          <button aria-label="关闭提示" onClick={() => setToast("")}>
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
