import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronRight,
  Loader2,
  PanelRightClose,
  Plus,
  Sparkles,
} from "lucide-react";
import { Button } from "./ui/button";
import { TextBlock } from "./text-block";
import type { ProjectView, TradeEngine } from "../engine";
import type { Entity } from "./workspaces-v3";
const roles = [
  ["planner", "规划师"],
  ["ops", "运营"],
  ["sales", "业务员"],
  ["boss", "总管"],
];
const defaults: Record<string, string> = {
  onboarding: "planner",
  profile: "planner",
  markets: "planner",
  customers: "ops",
  suppliers: "sales",
  orders: "sales",
};
export function Copilot({
  engine,
  view,
  page,
  context,
  onClose,
  onTerm,
  onContext,
  focusRequest,
  notify,
}: {
  engine: TradeEngine | null;
  view: ProjectView | null;
  page: string;
  context: Entity | null;
  onClose: () => void;
  onTerm: (id: string) => void;
  onContext: () => void;
  focusRequest: { role: string; serial: number } | null;
  notify: (s: string) => void;
}) {
  const [preferences, setPreferences] = useState<Record<string, string>>({}),
    [drafts, setDrafts] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState<Record<string, boolean>>({}),
    [newReply, setNewReply] = useState(false);
  const role =
      preferences[page] || (context ? "sales" : defaults[page]) || "boss",
    type = context?.type || "global",
    id = context?.id || "";
  const key = JSON.stringify([view?.meta.id || "local", type, id, role]);
  const body = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    follow = useRef(true),
    positions = useRef<Record<string, number>>({});
  const roomId = "v3:" + JSON.stringify([type, id, role]);
  const messages =
    role === "planner" && type === "global"
      ? view?.state.memory.dialogue_history || []
      : view?.state.rooms.find((r: any) => r.id === roomId)?.messages || [];
  const object = context
    ? (context.type === "customer"
        ? view?.state.customers
        : context.type === "supplier"
          ? view?.state.suppliers
          : view?.state.orders
      )?.find((x: any) => x.id === context.id)
    : null;
  useEffect(() => {
    if (!focusRequest) return;
    setPreferences((p) => ({ ...p, [page]: focusRequest.role }));
    requestAnimationFrame(() => input.current?.focus());
  }, [focusRequest]);
  useEffect(() => {
    setNewReply(false);
    requestAnimationFrame(() => {
      const el = body.current;
      if (!el) return;
      el.scrollTop = positions.current[key] ?? el.scrollHeight;
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    });
  }, [key]);
  useEffect(() => {
    if (follow.current)
      requestAnimationFrame(() => {
        if (body.current) body.current.scrollTop = body.current.scrollHeight;
      });
    else if (messages.length) setNewReply(true);
  }, [key, messages.length, busy[key]]);
  async function send(text = drafts[key] || "") {
    if (!text.trim() || busy[key] || !engine) return;
    const captured = key;
    setDrafts((d) => ({ ...d, [captured]: "" }));
    setBusy((b) => ({ ...b, [captured]: true }));
    follow.current = true;
    try {
      await engine.invoke("chat", role, text, context);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy((b) => ({ ...b, [captured]: false }));
    }
  }
  return (
    <aside className="copilot" aria-label="上下文 AI 团队">
      <header className="copilot-header">
        <span className="copilot-logo">
          <Sparkles size={16} />
        </span>
        <strong>AI 团队</strong>
        <button
          className="icon-button"
          aria-label="收起 AI 助手"
          onClick={onClose}
        >
          <PanelRightClose size={17} />
        </button>
      </header>
      <nav className="ai-role-tabs" aria-label="AI 角色">
        {roles.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={role === id}
            className={role === id ? "active" : ""}
            onClick={() => setPreferences((p) => ({ ...p, [page]: id }))}
          >
            {label}
            {id === "boss" && !!view?.notifications.length && (
              <small>{view.notifications.filter((n) => !n.read).length}</small>
            )}
          </button>
        ))}
      </nav>
      <div className="copilot-session">
        <span>{roles.find((r) => r[0] === role)?.[1]} · 独立对话</span>
        <button
          className="icon-button"
          aria-label="清空当前对话"
          onClick={() => {
            if (confirm("清空当前角色与对象的对话？"))
              engine?.invoke("clearChat", role, context);
          }}
        >
          <Plus size={15} />
        </button>
      </div>
      <button className="context-record" onClick={onContext}>
        <span>
          <b>
            {object?.name ||
              object?.buyer ||
              object?.id ||
              (
                {
                  markets: "市场与选品",
                  profile: "个人档案",
                  onboarding: "起步规划",
                } as any
              )[page] ||
              "当前项目"}
          </b>
          <small>
            {context ? `${context.type} · ${id}` : "已确认档案与全局资料"}
          </small>
        </span>
        <ChevronRight size={14} />
      </button>
      <div
        className="copilot-body"
        ref={body}
        onScroll={() => {
          const el = body.current;
          if (!el) return;
          positions.current[key] = el.scrollTop;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 100;
          if (follow.current) setNewReply(false);
        }}
      >
        {role === "boss" && (
          <details className="ai-reminders" open={!messages.length}>
            <summary>总管提醒 · {view?.notifications.length || 0} 项</summary>
            {view?.notifications.map((n) => (
              <button
                className="reminder-link"
                key={n.id}
                onClick={() => {
                  engine?.invoke("markNotification", n.id);
                  window.dispatchEvent(
                    new CustomEvent("trade:reminder", { detail: n }),
                  );
                }}
              >
                <b>{n.title}</b>
                <small>{n.detail}</small>
              </button>
            ))}
          </details>
        )}
        {!messages.length && (
          <div className="copilot-greeting">
            <span className="sparkle-square">
              <Sparkles size={18} />
            </span>
            <h3>
              {role === "planner"
                ? "从你的真实情况开始。"
                : role === "ops"
                  ? "找到合适的客户，再联系。"
                  : role === "sales"
                    ? "核对当前对象，再推进业务。"
                    : "查看进度，确认下一步。"}
            </h3>
            <p>
              {role === "planner"
                ? "说出预算、时间和资源，候选信息确认后才写入档案。"
                : "读取当前上下文；缺少证据会明确说明，重要操作由你确认。"}
            </p>
            <div className="quick-prompts">
              {(role === "planner"
                ? ["我想梳理个人约束", "请核对当前市场与品类"]
                : role === "ops"
                  ? ["帮我整理获客检索式", "起草一封开发信，未知项留待确认"]
                  : role === "sales"
                    ? ["当前对象还缺哪些核验信息？", "请整理询价问题清单"]
                    : ["当前最应该处理哪件事？"]
              ).map((text) => (
                <button key={text} onClick={() => send(text)}>
                  {text}
                  <ArrowUp size={12} />
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m: any, i: number) => (
          <article
            className={
              "ai-message " + (m.actor === "user" ? "ai-message-user" : "")
            }
            key={i}
          >
            <small className="message-actor">
              {m.actor === "user"
                ? "你"
                : roles.find((r) => r[0] === role)?.[1]}
            </small>
            <TextBlock
              text={m.text || ""}
              terms={view?.glossary || []}
              onTerm={onTerm}
            />
            {m.actor !== "user" && (
              <>
                <small
                  className={
                    "response-mode " + (m.mode === "error" ? "error" : "")
                  }
                >
                  {m.mode === "online"
                    ? "在线 AI"
                    : m.mode === "error"
                      ? "请求未完成"
                      : "离线规则 · 非实时分析"}
                </small>
                {m.warnings?.map((w: string) => (
                  <p className="message-warning" key={w}>
                    {w}
                  </p>
                ))}
                {!!m.citations?.length && (
                  <div className="citation-list">
                    {m.citations.map((c: any, i: number) => (
                      <a
                        key={i}
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <b>{c.title}</b>
                        <small>
                          {c.date} · {c.grade} 级
                        </small>
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
          </article>
        ))}
        {busy[key] && (
          <div className="thinking" role="status">
            <Loader2 className="spin" size={14} />
            正在分析当前上下文…
          </div>
        )}
        {role === "planner" && type === "global" && !!view?.rows.length && (
          <div className="pending-changes">
            <b>待确认的选择</b>
            {view.rows.map(([label, value]) => (
              <p key={label}>
                <span>{label}</span>
                {value}
              </p>
            ))}
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                try {
                  engine?.invoke("applyChoices");
                } catch (e) {
                  notify((e as Error).message);
                }
              }}
            >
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
      </div>
      {newReply && (
        <button
          className="new-reply"
          onClick={() => {
            follow.current = true;
            if (body.current)
              body.current.scrollTop = body.current.scrollHeight;
            setNewReply(false);
          }}
        >
          有新回复 · 查看
        </button>
      )}
      <div className="copilot-compose">
        <div className="compose-box">
          <textarea
            ref={input}
            aria-label="向 AI 助手提问"
            placeholder="描述问题或你想调整的选择…"
            value={drafts[key] || ""}
            onChange={(e) =>
              setDrafts((d) => ({ ...d, [key]: e.target.value }))
            }
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div>
            <span>只读取当前上下文</span>
            <button
              aria-label="发送给 AI 助手"
              disabled={!drafts[key]?.trim() || busy[key] || !engine}
              onClick={() => send()}
            >
              {busy[key] ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <ArrowUp size={16} />
              )}
            </button>
          </div>
        </div>
      </div>
      <small className="copilot-footnote">
        AI 建议需核验 · 重要操作由你确认
      </small>
    </aside>
  );
}
