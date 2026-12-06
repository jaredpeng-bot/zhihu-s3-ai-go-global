import {
  type CSSProperties,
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
import {
  CustomerWorkspace,
  SupplierWorkspace,
  OrderWorkspace,
  OverviewV3,
  MarketsV3,
  EntityDetails,
  QuoteComposer,
  NotificationList,
  type Entity,
  type Actions,
} from "./components/workspaces-v3";
import { Copilot } from "./components/copilot";
import { WorkspaceTour, type TourState } from "./components/workspace-tour";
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
    id: "customers",
    label: "客户与发现",
    en: "Customers & discovery",
    icon: Users,
  },
  {
    id: "suppliers",
    label: "供应商与发现",
    en: "Suppliers & discovery",
    icon: Building2,
  },
  { id: "orders", label: "订单追踪", en: "Orders", icon: Wallet },
  {
    id: "markets",
    label: "市场与选品",
    en: "Markets & products",
    icon: Globe2,
  },
  { id: "analytics", label: "数据分析", en: "Analytics", icon: Activity },
  { id: "profile", label: "个人档案", en: "My profile", icon: FileText },
];
const ENTITY_PATHS: Record<string, Entity["type"]> = {
  customers: "customer",
  suppliers: "supplier",
  orders: "order",
  products: "product",
};

function parseEntityHash(): Entity | null {
  const match = /^#\/(customers|suppliers|orders|products)\/([A-Za-z0-9_-]+)/.exec(
    window.location.hash,
  );
  if (!match) return null;
  return { type: ENTITY_PATHS[match[1]], id: match[2] };
}

function entityHash(item: Entity): string {
  const section =
    item.type === "customer"
      ? "customers"
      : item.type === "supplier"
        ? "suppliers"
        : item.type === "order"
          ? "orders"
          : "products";
  return `#/${section}/${item.id}`;
}

function entityBackPage(type: Entity["type"]): string {
  return type === "customer"
    ? "customers"
    : type === "supplier"
      ? "suppliers"
      : type === "order"
        ? "orders"
        : "markets";
}

type TermAnchor = {
  id: string;
  rect?: { x: number; y: number; width: number; height: number };
  el?: HTMLElement;
};

export default function App() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [engine, setEngine] = useState<TradeEngine | null>(null),
    [view, setView] = useState<ProjectView | null>(null);
  const [page, setPage] = useState("overview"),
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
      country: "",
      email: "",
      category: "",
    }),
    [resumeCode, setResumeCode] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [entitySelection, setEntitySelection] = useState<Entity | null>(null),
    [contextEntity, setContextEntity] = useState<Entity | null>(null),
    [quoteCustomer, setQuoteCustomer] = useState<string | null>(null),
    [supplierAdd, setSupplierAdd] = useState(false),
    [focusRequest, setFocusRequest] = useState<{
      role: string;
      serial: number;
      auto?: boolean;
    } | null>(null),
    [tour, setTour] = useState<TourState | null>(null);
  const tourFocus = useRef<HTMLElement | null>(null);
  const [term, setTerm] = useState<TermAnchor | null>(null);
  const termPop = useRef<HTMLDivElement>(null);
  const [customerTab, setCustomerTab] = useState<string | null>(null);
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
  const isExample = false;
  const customers = storedCustomers;
  const activeCustomer = selected
    ? customers.find((c) => c.id === selected.id) || customers[0] || null
    : customers[0] || null;
  const current = navigation.find((n) => n.id === page) || {
    label: page === "onboarding" ? "新手起步" : "设置",
    en: page === "onboarding" ? "Getting started" : "Settings",
    icon: Settings2,
  };
  const glossaryEntry = view?.glossary.find((item) => item.id === term?.id);
  const navigate = useCallback(
    (id: string) => {
      setPage(id);
      setEntitySelection(null);
      setContextEntity(null);
      setQuoteCustomer(null);
      if (window.location.hash) {
        history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      }
      engine?.invoke("setContext", "global", "");
      setMobileNav(false);
    },
    [engine],
  );
  useLayoutEffect(() => {
    if (!view) return;
    if (!initialPage.current) {
      initialPage.current = true;
      if (view.state.customers.length || view.state.orders.length)
        setPage("overview");
    }
    const id = view.meta.id;
    if (projectSeen.current && id && projectSeen.current !== id) {
      setEntitySelection(null);
      setContextEntity(null);
      setQuoteCustomer(null);
      if (window.location.hash) {
        history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      }
      setPage("overview");
      setSelected(null);
      setDetail(null);
      setNote("");
      setWorkflow(null);
      setTerm(null);
    }
    if (id) projectSeen.current = id;
  }, [view?.meta.id, !!view]);
  useEffect(() => {
    const handle = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === "string") {
        setTerm({ id: detail });
        return;
      }
      if (!detail || typeof detail.id !== "string") return;
      let rect = detail.rect;
      const frameEl = frame.current;
      if (rect && detail.fromIframe && frameEl) {
        const box = frameEl.getBoundingClientRect();
        const scaleX = box.width / (frameEl.clientWidth || box.width);
        const scaleY = box.height / (frameEl.clientHeight || box.height);
        rect = {
          x: box.left + rect.x * scaleX,
          y: box.top + rect.y * scaleY,
          width: rect.width * scaleX,
          height: rect.height * scaleY,
        };
      }
      setTerm({ id: detail.id, rect });
    };
    window.addEventListener("trade:glossary", handle);
    const flush = () => engine?.invoke("flushLifecycle");
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("trade:glossary", handle);
      window.removeEventListener("pagehide", flush);
    };
  }, [engine]);

  useEffect(() => {
    const sync = () => {
      const item = parseEntityHash();
      if (!item) {
        setEntitySelection(null);
        setContextEntity(null);
        return;
      }
      setEntitySelection(item);
      setContextEntity(item);
      setPage(entityBackPage(item.type));
      if (item.type !== "product") {
        try {
          engine?.invoke("openEntity", item.type, item.id);
        } catch {
          // 记录可能已删除：详情页会显示空态，不阻断路由。
        }
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [engine]);

  const closeTerm = useCallback(() => {
    const el = term?.el;
    setTerm(null);
    requestAnimationFrame(() => {
      if (el?.isConnected) el.focus();
    });
  }, [term]);

  useEffect(() => {
    if (!term) return;
    const onDown = (event: MouseEvent) => {
      if (!termPop.current?.contains(event.target as Node)) closeTerm();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeTerm();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [term, closeTerm]);
  const openWorkflow = useCallback(
    (nav: string, tab?: string, id?: string) => {
      if (nav === "profile" || nav === "onboard") {
        navigate(nav === "profile" ? "profile" : "onboarding");
        return;
      }
      // 旧入口兼容：渠道并入获客页，多角色协作并入右侧 AI 团队。
      if (nav === "channels" || nav === "acquire") {
        setCustomerTab("methods");
        navigate("customers");
        return;
      }
      if (nav === "team") {
        setCopilot(true);
        return;
      }
      if (!engine) return;
      setEntitySelection(null);
      setQuoteCustomer(null);
      engine.invoke("openWorkflow", nav, tab, id);
      setWorkflow(nav);
    },
    [engine, navigate],
  );
  const focusCopilot = useCallback((role: string, auto = false) => {
    setEntitySelection(null);
    setCopilot(true);
    setFocusRequest({ role, serial: Date.now(), auto });
  }, []);

  const startTour = useCallback((origin: TourState["origin"]) => {
    tourFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setTour({ index: 0, origin });
  }, []);

  const finishTour = useCallback(() => {
    const origin = tour?.origin;
    setTour(null);
    requestAnimationFrame(() => {
      if (origin === "first-entry") {
        document
          .querySelector<HTMLTextAreaElement>(
            '[data-tour="planner-compose"] textarea',
          )
          ?.focus();
      } else {
        tourFocus.current?.focus?.();
      }
    });
  }, [tour]);
  const openEntity = useCallback(
    (item: Entity) => {
      try {
        if (item.type !== "product") {
          engine?.invoke("openEntity", item.type, item.id);
        }
        setEntitySelection(item);
        setContextEntity(item);
        setQuoteCustomer(null);
        setPage(entityBackPage(item.type));
        const hash = entityHash(item);
        if (window.location.hash !== hash) {
          history.pushState(null, "", hash);
        }
      } catch (e) {
        notify((e as Error).message);
      }
    },
    [engine, notify],
  );
  const startQuote = useCallback(
    (id: string) => {
      try {
        engine?.invoke("startQuote", id);
        setEntitySelection(null);
        setQuoteCustomer(id);
        setContextEntity({ type: "customer", id });
      } catch (e) {
        notify((e as Error).message);
      }
    },
    [engine, notify],
  );
  const actions: Actions = {
    open: openEntity,
    quote: startQuote,
    workflow: openWorkflow,
    focus: focusCopilot,
    notify,
    go: navigate,
  };
  const firstEntry =
    !!view?.ready && !view.state.uiV2?.onboarding?.entryAnswered;
  useEffect(() => {
    const refresh = () => engine?.invoke("refreshView");
    const interval = setInterval(refresh, 60000);
    const visibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const reminder = (event: Event) => {
      const n = (event as CustomEvent).detail;
      if (n.type === "global")
        navigate(n.rule === "profile" ? "profile" : "markets");
      else if (n.entityId) openEntity({ type: n.type, id: n.entityId });
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("trade:reminder", reminder);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("trade:reminder", reminder);
    };
  }, [engine, navigate, openEntity]);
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
      throw Error("示例只读，不导入当前项目");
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
    navigate("customers");
    notify("请使用客户页的只读示例预览，不会替换当前项目");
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
      owner: "未分配",
      sample: false,
    };
    engine?.invoke("addCustomer", customer);
    setAddOpen(false);
    setForm({
      name: "",
      contact: "",
      country: "",
      email: "",
      category: "",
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
          owner: "未分配",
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
                  查看只读示例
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
        <nav data-tour="nav">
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
            data-tour="settings"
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
            <span className="user-avatar">{auth?.user?.name?.[0] || "访"}</span>
            <span>
              <b>{auth?.user?.name || "访客"}</b>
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
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <button className="icon-button" aria-label="帮助">
                  <HelpCircle size={17} />
                </button>
              </Dropdown.Trigger>
              <Dropdown.Portal>
                <Dropdown.Content align="end" className="dropdown">
                  <Dropdown.Item
                    className="dropdown-item"
                    onSelect={() => startTour("help")}
                  >
                    新手指引
                  </Dropdown.Item>
                  <Dropdown.Item
                    className="dropdown-item"
                    onSelect={() => {
                      navigate("settings");
                      notify("使用说明位于设置页");
                    }}
                  >
                    使用说明
                  </Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Portal>
            </Dropdown.Root>
            <span className="header-divider" />
            <Button
              size="sm"
              variant={copilot ? "ghost" : "outline"}
              data-tour="ai-toggle"
              className={copilot ? "copilot-toggle active" : "copilot-toggle"}
              onClick={() => setCopilot((v) => !v)}
            >
              <Sparkles />
              AI 团队{copilot ? <ChevronDown /> : <PanelRightOpen />}
            </Button>
          </div>
        </header>
        <main className="page-content" id="workspace-main" data-tour="main-task">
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
            <div className="page-heading-actions" />
          </div>
          {!view || !view.ready ? (
            <div className="workspace-loading" role="status">
              <Loader2 className="spin" />
              <h3>正在载入你的工作空间…</h3>
              <p>恢复本地进度与当前项目。</p>
            </div>
          ) : (
            <>
              {firstEntry ? (
                <section className="surface entry-gate">
                  <span className="eyebrow">WELCOME TO ZHIHAI</span>
                  <h2>你是第一次做外贸吗？</h2>
                  <p>
                    新手从个人条件出发完成起步；有经验可以直接进入工作概览。
                  </p>
                  <Button
                    variant="default"
                    onClick={() => {
                      engine?.invoke("entryAnswer", "new");
                      navigate("onboarding");
                      focusCopilot("planner", true);
                      startTour("first-entry");
                    }}
                  >
                    是，带我完成起步
                  </Button>
                  <Button
                    onClick={() => {
                      engine?.invoke("entryAnswer", "experienced");
                      navigate("overview");
                    }}
                  >
                    已有经验 / 跳过
                  </Button>
                  <small>
                    可随时在设置继续起步；跳过说明不会绕过报价核验。
                  </small>
                </section>
              ) : entitySelection ? (
                <section className="surface entity-page">
                  <div className="entity-page-head">
                    <button
                      className="text-button"
                      onClick={() => navigate(entityBackPage(entitySelection.type))}
                    >
                      ← 返回列表
                    </button>
                    <span className="tiny-label">业务详情</span>
                  </div>
                  {engine && (
                    <EntityDetails
                      selection={entitySelection}
                      view={view}
                      engine={engine}
                      actions={actions}
                    />
                  )}
                </section>
              ) : (
                <>
                  {page === "customers" && engine && (
                    <CustomerWorkspace
                      key={view.meta.id}
                      view={view}
                      engine={engine}
                      customers={customers}
                      actions={actions}
                      initialTab={customerTab || undefined}
                      onAdd={() => setAddOpen(true)}
                      onImport={() => importInput.current?.click()}
                    />
                  )}
                  {page === "suppliers" && (
                    <SupplierWorkspace
                      view={view}
                      actions={actions}
                      onAdd={() => setSupplierAdd(true)}
                    />
                  )}
                  {page === "orders" && engine && (
                    <OrderWorkspace
                      view={view}
                      engine={engine}
                      actions={actions}
                      customers={customers}
                    />
                  )}
                  {page === "overview" && (
                    <OverviewV3
                      view={view}
                      engine={engine || undefined}
                      actions={actions}
                    />
                  )}
                  {page === "markets" && engine && (
                    <MarketsV3 view={view} engine={engine} actions={actions} />
                  )}
                  {page === "profile" && engine && (
                    <ProfilePage
                      view={view}
                      engine={engine}
                      notify={notify}
                      onPlanning={() => navigate("markets")}
                    />
                  )}
                  {page === "onboarding" && engine && (
                    <Onboarding
                      view={view}
                      engine={engine}
                      notify={notify}
                      openSupplier={() => navigate("suppliers")}
                      onStepChat={() => focusCopilot("planner")}
                    />
                  )}
                  {page === "analytics" && (
                    <Analytics
                      view={view}
                      customers={customers.filter((c) => !c.sample)}
                    />
                  )}
                  {page === "settings" && (
                    <div className="settings-layout">
                      <section className="settings-section">
                        <h3>项目与数据</h3>
                        <Button
                          variant="default"
                          onClick={() => navigate("onboarding")}
                        >
                          {view.state.uiV2?.onboarding?.completedAt
                            ? "重新进入起步"
                            : "继续新手起步"}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => startTour("settings")}
                        >
                          重看新手指引
                        </Button>
                        <p>
                          数据先保存在本机，并通过现有 ProjectStore
                          同步。项目码可恢复完整工作进度，请勿公开分享。
                        </p>
                        <div className="settings-row">
                          <span>保存状态</span>
                          <span className="subtle-status">{view.status}</span>
                          <Button
                            size="sm"
                            onClick={() => engine?.invoke("save")}
                          >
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
                                        notify(
                                          "复制失败，请手动选择项目码复制",
                                        ),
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
                              onClick={() =>
                                engine?.invoke("resume", resumeCode)
                              }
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
                        {(auth?.user ||
                          import.meta.env.VITE_ENABLE_OAUTH === "true") &&
                          auth?.oauth_enabled &&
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
                        <h3>业务工具与参考</h3>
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
                          <Button onClick={loadDemo}>查看只读示例</Button>
                          <Button
                            onClick={() => {
                              const data = engine?.invoke("recoveryDraft");
                              if (!data) {
                                notify("没有冲突草稿");
                                return;
                              }
                              const url = URL.createObjectURL(
                                new Blob([JSON.stringify(data, null, 2)], {
                                  type: "application/json",
                                }),
                              );
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = "zhihai-recovery.json";
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                          >
                            导出冲突草稿
                          </Button>
                        </div>
                      </section>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </main>
        <footer className="workspace-footer">
          <span>知海 · Trade with clarity.</span>
        </footer>
      </div>
      {copilot && (
        <Copilot
          engine={engine}
          view={view}
          page={page}
          context={contextEntity}
          actions={actions}
          focusRequest={focusRequest}
          onClose={() => setCopilot(false)}
          onContext={() =>
            contextEntity ? openEntity(contextEntity) : navigate("profile")
          }
          onTerm={(id, el) => {
            const r = el?.getBoundingClientRect();
            setTerm({
              id,
              el,
              rect: r
                ? { x: r.x, y: r.y, width: r.width, height: r.height }
                : undefined,
            });
          }}
          notify={notify}
        />
      )}


      <Sheet
        open={!!quoteCustomer}
        onOpenChange={(open) => {
          if (!open) {
            setQuoteCustomer(null);
            setContextEntity(null);
            engine?.invoke("setContext", "global", "");
          }
        }}
      >
        <SheetContent title="报价草稿">
          {quoteCustomer && view && engine && (
            <QuoteComposer
              key={quoteCustomer}
              id={quoteCustomer}
              view={view}
              engine={engine}
              actions={actions}
              onDone={() => setQuoteCustomer(null)}
            />
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={supplierAdd} onOpenChange={setSupplierAdd}>
        <SheetContent title="添加供应商">
          <form
            className="customer-form"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                engine?.invoke(
                  "addSupplier",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                setSupplierAdd(false);
                notify("供应商已保存");
              } catch (error) {
                notify((error as Error).message);
              }
            }}
          >
            {[
              ["name", "供应商名称"],
              ["belt", "所在地"],
              ["price", "单价（未知留空）"],
              ["moq", "MOQ（未知留空）"],
              ["source", "资料来源"],
              ["cert", "合规状态"],
            ].map(([id, label]) => (
              <label key={id}>
                {label}
                <input
                  name={id}
                  aria-label={label}
                  required={id === "name"}
                  type={["price", "moq"].includes(id) ? "number" : "text"}
                  step="any"
                  min="0"
                  maxLength={300}
                />
              </label>
            ))}
            <Button type="submit" variant="default">
              保存供应商
            </Button>
          </form>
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
                <option value="">待补充</option>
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
        <SheetContent title="总管提醒">
          {view && (
            <div className="customer-form">
              <p>已读不等于完成；业务条件解除后提醒消失。</p>
              <NotificationList
                view={view}
                engine={engine || undefined}
                actions={{
                  ...actions,
                  go: (p) => {
                    setNotifications(false);
                    navigate(p);
                  },
                  open: (e) => {
                    setNotifications(false);
                    openEntity(e);
                  },
                }}
              />
            </div>
          )}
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
                        openEntity({ type: "customer", id: c.id });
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
      <Sheet open={authConfirm && !!view?.ready} onOpenChange={setAuthConfirm}>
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
                try {
                  await engine?.invoke("confirmAuth", "link_current");
                } catch (e) {
                  notify((e as Error).message);
                  return;
                }
                setAuthConfirm(false);
                loadAuth();
              }}
            >
              绑定当前项目
            </Button>
            <Button
              onClick={async () => {
                if (confirm("将替换当前本地进度，确定载入吗？")) {
                  try {
                    await engine?.invoke("confirmAuth", "load_existing");
                  } catch (e) {
                    notify((e as Error).message);
                    return;
                  }
                  setAuthConfirm(false);
                  loadAuth();
                }
              }}
            >
              载入已有项目
            </Button>
            <Button
              onClick={async () => {
                try {
                  await engine?.invoke("confirmAuth", "cancel");
                } catch (e) {
                  notify((e as Error).message);
                  return;
                }
                setAuthConfirm(false);
              }}
            >
              取消
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      {term &&
        glossaryEntry &&
        (() => {
          const pad = 8;
          const width = Math.min(320, innerWidth - pad * 2);
          const rect = term.rect;
          const style: CSSProperties = rect
            ? {
                width,
                left: Math.max(
                  pad,
                  Math.min(
                    rect.x + rect.width / 2 - width / 2,
                    innerWidth - width - pad,
                  ),
                ),
                ...(rect.y > 240
                  ? { top: rect.y - 10, transform: "translateY(-100%)" }
                  : { top: rect.y + rect.height + 10 }),
              }
            : {
                width,
                left: "50%",
                top: "50%",
                transform: "translate(-50%, -50%)",
              };
          return (
            <div
              className="glossary-popover"
              role="dialog"
              aria-label={glossaryEntry.title}
              style={style}
              ref={termPop}
            >
              <div className="glossary-popover-head">
                <b>{glossaryEntry.title}</b>
                <button
                  className="icon-button"
                  aria-label="关闭术语解释"
                  onClick={closeTerm}
                >
                  <X size={14} />
                </button>
              </div>
              <p>{glossaryEntry.plain}</p>
              <details>
                <summary>术语说明</summary>
                <p>{glossaryEntry.standard}</p>
              </details>
            </div>
          );
        })()}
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
      {tour && (
        <WorkspaceTour
          tour={tour}
          onIndex={(index) => setTour({ ...tour, index })}
          onClose={finishTour}
          onFinish={finishTour}
        />
      )}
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
