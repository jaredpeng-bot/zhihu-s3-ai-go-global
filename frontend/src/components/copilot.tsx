import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  FileText,
  PanelRightClose,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
  Mail,
  Check,
  Loader2,
} from "lucide-react";
import { Button } from "./ui/button";
import { TextBlock } from "./text-block";
import type { Customer } from "../data";
import type { Citation, TradeEngine, ProjectView } from "../engine";
interface Message {
  text: string;
  user?: boolean;
  mode?: string;
  citations?: Citation[];
}
const safeUrl = (s: string) => {
  try {
    const u = new URL(s);
    return ["http:", "https:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
export function Copilot({
  engine,
  view,
  customer,
  page,
  onClose,
  onCustomer,
  notify,
  onTerm,
}: {
  engine: TradeEngine | null;
  view: ProjectView | null;
  customer: Customer | null;
  page: string;
  onClose: () => void;
  onCustomer: () => void;
  notify: (text: string) => void;
  onTerm: (id: string) => void;
}) {
  const [input, setInput] = useState(""),
    [busy, setBusy] = useState(false),
    [threads, setThreads] = useState<Record<string, Message[]>>({});
  const role =
    page === "markets" || page === "onboarding" || page === "profile"
      ? "planner"
      : page === "outreach"
        ? "ops"
        : page === "inquiry" || page === "leads"
          ? "sales"
          : "boss";
  const key =
    (view?.meta.id || "local") +
    ":" +
    (view?.state.currentProductId || "current") +
    ":" +
    role +
    ":" +
    page +
    ":" +
    (customer?.id || "workspace");
  const planning = role === "planner" && !customer;
  const roomId = customer
    ? "g-v2-" + role + "-" + customer.id
    : role === "ops"
      ? "biz"
      : role;
  const storedMessages: Message[] = (
    role === "planner" && !customer
      ? view?.state.memory.dialogue_history || []
      : view?.state.rooms.find((r: any) => r.id === roomId)?.messages || []
  ).map((m: any) => ({
    text: m.text,
    user: m.actor === "user",
    mode: m.mode,
    citations: m.citations,
  }));
  const messages = planning ? storedMessages : threads[key] || storedMessages;
  const context = useRef(key),
    end = useRef<HTMLDivElement>(null);
  context.current = key;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages.length, busy]);
  async function send(text = input) {
    if (!text.trim() || busy || !engine) return;
    const captured = key;
    setInput("");
    setBusy(true);
    setThreads((t) => ({
      ...t,
      [captured]: [...(t[captured] || storedMessages), { text, user: true }],
    }));
    try {
      const result = await engine.invoke("chat", role, text, customer);
      setThreads((t) => ({
        ...t,
        [captured]: [
          ...(t[captured] || []),
          {
            text: result.reply,
            mode: result.mode,
            citations: result.citations,
          },
        ],
      }));
    } catch {
      setThreads((t) => ({
        ...t,
        [captured]: [
          ...(t[captured] || []),
          { text: "暂时无法完成请求，请保留当前资料后重试。", mode: "offline" },
        ],
      }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="copilot" aria-label="上下文 AI 助手">
      <header className="copilot-header">
        <span className="copilot-logo">
          <Sparkles size={16} />
        </span>
        <strong>{planning ? "规划师" : "知海 Copilot"}</strong>
        <button
          className="icon-button"
          aria-label="收起 AI 助手"
          onClick={onClose}
        >
          <PanelRightClose size={17} />
        </button>
      </header>
      <div className="copilot-session">
        <span className="online-dot" />
        当前工作流助手
        <ChevronDown size={13} />
        <button
          className="icon-button"
          aria-label="清空当前对话"
          onClick={() => {
            engine?.invoke("clearChat", role, customer);
            setThreads((t) => ({ ...t, [key]: [] }));
          }}
        >
          <Plus size={16} />
        </button>
      </div>
      <div className="copilot-body">
        <div className="context-label">
          当前上下文 <span>自动关联</span>
        </div>
        <button className="context-record" onClick={onCustomer}>
          <span className="context-icon">
            <FileText size={16} />
          </span>
          <span>
            <b>
              {customer?.name ||
                (
                  {
                    markets: "市场与选品",
                    onboarding: "起步规划与个人约束",
                    profile: "个人档案",
                    suppliers: "供应商工作台",
                    orders: "报价与订单",
                    logistics: "物流与追踪",
                  } as Record<string, string>
                )[page] ||
                "当前工作空间"}
            </b>
            <small>
              {customer
                ? customer.country + " · " + customer.category
                : "读取已确认档案与业务事实"}
            </small>
          </span>
          <ChevronRight size={14} />
        </button>
        {!messages.length && (
          <>
            <div className="copilot-greeting">
              <span className="sparkle-square">
                <Sparkles size={19} />
              </span>
              <h3>
                {planning ? "先从你的预算和时间开始。" : "让下一步，更清晰。"}
              </h3>
              <p>
                {planning
                  ? "直接说你的情况，候选信息会进入约束表，由你确认。每次只补一个关键条件。"
                  : "结合当前客户和业务记录，帮你分析信息、准备内容，推进工作。"}
              </p>
            </div>
            {planning ? (
              <div className="copilot-actions">
                <button
                  onClick={() => setInput("我的预算是...，计划...投入。")}
                >
                  说明预算和时间
                  <ArrowUpRight size={13} />
                </button>
                <button onClick={() => send("我还需要补充哪些个人信息？")}>
                  看看还缺什么信息
                  <ArrowUpRight size={13} />
                </button>
                <button
                  onClick={() => setInput("我想把市场改成...，品类换成...。")}
                >
                  讨论市场与品类
                  <ArrowUpRight size={13} />
                </button>
              </div>
            ) : (
              <>
                <div className="insight-heading">
                  <span>建议关注</span>
                  <span className="tiny-label">
                    {customer?.sample ? "示例上下文" : "当前资料"}
                  </span>
                </div>
                <div className="insight">
                  <Target size={16} />
                  <div>
                    <b>
                      {customer?.stage === "negotiating"
                        ? "优先确认付款条件"
                        : "先补齐客户关键资料"}
                    </b>
                    <p>
                      {customer?.stage === "negotiating"
                        ? "报价前复核数量、交期与付款方式，避免未确认的赊销风险。"
                        : "核实采购需求、联系人和企业信息，再决定是否进入重点跟进。"}
                    </p>
                    <button
                      onClick={() =>
                        send(
                          "请根据当前客户资料，列出还需要核实的关键信息，不要编造客户背景或报价。",
                        )
                      }
                    >
                      查看分析
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                </div>
                <div className="insight">
                  <TrendingUp size={16} />
                  <div>
                    <b>用事实推进下一次沟通</b>
                    <p>
                      将已核实规格、样品和交期整理成明确问题，减少来回确认。
                    </p>
                    <button
                      onClick={() =>
                        send(
                          "请为当前客户制定三个下一步跟进行动，区分已知事实与待核验信息。",
                        )
                      }
                    >
                      制定跟进计划
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                </div>
                <div className="copilot-actions">
                  <button
                    onClick={() =>
                      send(
                        "请研究当前客户的背景：仅引用已提供资料和可回源证据，无外部检索能力时明确说明。",
                      )
                    }
                  >
                    <SearchIcon />
                    客户背景研究
                    <ArrowUpRight size={13} />
                  </button>
                  <button
                    onClick={() =>
                      send(
                        "请为当前客户生成简洁的英文首封联系邮件，未知规格、数量和交期使用待确认说明，标记草稿，不自动发送。",
                      )
                    }
                  >
                    <Mail size={15} />
                    起草个性化邮件
                    <ArrowUpRight size={13} />
                  </button>
                  <button
                    onClick={() =>
                      send(
                        "请分析当前市场与品类的合规和竞争关注点，引用实际证据，不编造实时行情。",
                      )
                    }
                  >
                    <TrendingUp size={15} />
                    市场与竞品分析
                    <ArrowUpRight size={13} />
                  </button>
                </div>
                <div className="copilot-source">
                  <FileText size={13} />
                  <span>
                    依据当前档案与知识库
                    <br />
                    <small>示例资料不代表实时商业信息</small>
                  </span>
                </div>
              </>
            )}
          </>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={"ai-message " + (m.user ? "ai-message-user" : "")}
          >
            <span className="message-author">
              {m.user ? (
                "你"
              ) : (
                <>
                  <Sparkles size={12} />
                  知海 Copilot
                </>
              )}
            </span>
            <TextBlock
              text={m.text}
              terms={view?.glossary || []}
              onTerm={onTerm}
            />
            {!m.user && (
              <small className="message-provenance">
                {m.mode === "online"
                  ? "AI 建议 · 请核验后使用"
                  : "本地规则 · 非实时分析"}
              </small>
            )}
            {m.citations
              ?.filter((c) => safeUrl(c.url))
              .map((c) => (
                <a
                  key={c.id}
                  href={safeUrl(c.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="citation-link"
                >
                  <FileText size={12} />
                  {c.title}
                  <ArrowUpRight size={12} />
                  <small>
                    {c.date} · {c.grade}
                  </small>
                </a>
              ))}
          </div>
        ))}
        {busy && (
          <div className="thinking" role="status">
            <Loader2 size={14} className="spin" />
            正在分析当前上下文…
          </div>
        )}
        {!!view?.rows.length && (
          <div className="pending-changes">
            <b>待确认的选择</b>
            {view.rows.map(([label, value]) => (
              <p key={label}>
                <span>{label}</span>
                {value}
              </p>
            ))}
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                engine?.invoke("applyChoices");
                notify("已处理对话中的选择");
              }}
            >
              <Check />
              应用选择
            </Button>
            <button
              className="text-button"
              onClick={() => engine?.invoke("dismissChoices")}
            >
              保留原选择
            </button>
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="copilot-compose">
        <div className="compose-box">
          <textarea
            aria-label="向 AI 助手提问"
            placeholder={
              customer
                ? "关于 " + customer.name + "，你想了解…"
                : "分析当前业务，或描述你想修改的选择…"
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div>
            <span>基于当前上下文</span>
            <button
              aria-label="发送给 AI 助手"
              disabled={!input.trim() || busy || !engine}
              onClick={() => send()}
            >
              {busy ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <ArrowUp size={17} />
              )}
            </button>
          </div>
        </div>
        <small>AI 建议需核验 · 重要操作由你确认</small>
      </div>
    </aside>
  );
}
function SearchIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </svg>
  );
}
