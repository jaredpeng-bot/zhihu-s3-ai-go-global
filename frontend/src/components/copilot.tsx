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
import type { Actions, Entity } from "./workspaces-v3";
const allRoles: [string, string][] = [
  ["planner", "规划师"],
  ["ops", "运营"],
  ["sales", "业务员"],
  ["boss", "总管"],
  ["legal", "法务"],
  ["finance", "财务"],
  ["support", "客服"],
];

// 新手起步进行中只开放规划师；完成后（或老项目、跳过起步）开放全部角色。
export function onboardingLocked(view: ProjectView | null): boolean {
  return view?.onboarding?.status === "in_progress";
}

export function availableRoles(view: ProjectView | null): [string, string][] {
  return onboardingLocked(view)
    ? allRoles.filter(([id]) => id === "planner")
    : allRoles;
}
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
  actions,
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
  actions?: Actions;
  onClose: () => void;
  onTerm: (id: string, el?: HTMLElement) => void;
  onContext: () => void;
  focusRequest: { role: string; serial: number; auto?: boolean } | null;
  notify: (s: string) => void;
}) {
  const [pinnedRole, setPinnedRole] = useState<string | null>(null),
    [drafts, setDrafts] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState<Record<string, boolean>>({}),
    [newReply, setNewReply] = useState(false),
    [autoPinned, setAutoPinned] = useState(false),
    [confirmAction, setConfirmAction] = useState<any | null>(null),
    [actionBusy, setActionBusy] = useState(false);
  const roleList = availableRoles(view);
  const recommendedRole = (context ? "sales" : defaults[page]) || "boss";
  const role =
    pinnedRole && roleList.some(([id]) => id === pinnedRole)
      ? pinnedRole
      : roleList.some(([id]) => id === recommendedRole)
        ? recommendedRole
        : "planner";
  const activePinnedRole =
    pinnedRole && roleList.some(([id]) => id === pinnedRole) ? pinnedRole : null;
  const type = context?.type || "global",
    id = context?.id || "";
  const formatTime = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  };
  const chatStatus = view?.chatStatus || null;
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
    const allowed = availableRoles(view).some(
      ([id]) => id === focusRequest.role,
    );
    setPinnedRole(allowed ? focusRequest.role : "planner");
    setAutoPinned(!!focusRequest.auto);
    requestAnimationFrame(() => input.current?.focus());
  }, [focusRequest]);
  useEffect(() => {
    if (
      autoPinned &&
      view?.onboarding.status === "completed" &&
      ["suppliers", "customers", "orders"].includes(page)
    ) {
      setPinnedRole(null);
      setAutoPinned(false);
    }
  }, [page, autoPinned, view?.onboarding.status]);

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
    const prevDraft = drafts[captured] || "";
    setDrafts((d) => ({ ...d, [captured]: "" }));
    setBusy((b) => ({ ...b, [captured]: true }));
    follow.current = true;
    try {
      const res = await engine.invoke("chat", role, text, context);
      if (res?.mode === "error") {
        setDrafts((d) => ({ ...d, [captured]: d[captured] || text || prevDraft }));
      }
    } catch (e) {
      setDrafts((d) => ({ ...d, [captured]: d[captured] || text || prevDraft }));
      notify((e as Error).message);
    } finally {
      setBusy((b) => ({ ...b, [captured]: false }));
    }
  }
  return (
    <aside className="copilot" aria-label="上下文 AI 团队" data-tour="copilot-panel">
      <header className="copilot-header">
        <span className="copilot-logo">
          <Sparkles size={16} />
        </span>
        <strong>AI 团队</strong>
        <span
          className={
            "chat-status-chip " + (chatStatus ? chatStatus.mode : "unknown")
          }
          role="status"
          title={chatStatus?.reason || undefined}
        >
          {!chatStatus
            ? "尚无请求记录"
            : chatStatus.mode === "online"
              ? `在线 AI${formatTime(chatStatus.at) ? " · " + formatTime(chatStatus.at) : ""}`
              : chatStatus.mode === "offline"
                ? `离线规则${formatTime(chatStatus.at) ? " · " + formatTime(chatStatus.at) : ""}`
                : `请求失败${formatTime(chatStatus.at) ? " · " + formatTime(chatStatus.at) : ""}`}
        </span>
        <button
          className="icon-button"
          aria-label="收起 AI 助手"
          onClick={onClose}
        >
          <PanelRightClose size={17} />
        </button>
      </header>
      <nav className="ai-role-tabs" aria-label="AI 角色">
        {roleList.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={role === id}
            className={role === id ? "active" : ""}
            onClick={() => {
              setPinnedRole(id);
              setAutoPinned(false);
            }}
          >
            {label}
            {id === "boss" && !!view?.notifications.length && (
              <small>{view.notifications.filter((n) => !n.read).length}</small>
            )}
          </button>
        ))}
      </nav>
      {roleList.length === 1 && (
        <p className="ai-role-note">完成新手起步后解锁运营、业务员与总管。</p>
      )}
      <div className="copilot-session">
        <span>
          {roleList.find((r) => r[0] === role)?.[1]} ·{" "}
          {activePinnedRole ? "已固定" : "推荐角色"}
          {activePinnedRole && activePinnedRole !== recommendedRole && (
            <button
              className="text-button"
              style={{ marginLeft: 6, fontSize: 11 }}
              onClick={() => {
                setPinnedRole(null);
                setAutoPinned(false);
              }}
            >
              恢复推荐
            </button>
          )}
        </span>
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
            {(() => {
              const prod = (view?.state.uiV2?.products || []).find(
                (p: any) => p.id === view?.state.uiV2?.currentProductId,
              );
              const base = context
                ? `${context.type} · ${id}`
                : "已确认档案与全局资料";
              return prod ? `产品：${prod.name} · ${base}` : base;
            })()}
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
                : "读取当前上下文；缺少证据会直接说明。"}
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
                : roleList.find((r) => r[0] === role)?.[1]}
            </small>
            <TextBlock
              text={m.text || ""}
              terms={view?.glossary || []}
              onTerm={onTerm}
            />
            {m.actor !== "user" && (
              <>
                <div className="response-mode-row">
                  <small
                    className={
                      "response-mode " +
                      (m.mode === "online"
                        ? "online"
                        : m.mode === "offline"
                          ? "offline"
                          : m.mode === "error"
                            ? "error"
                            : "unknown")
                    }
                  >
                    {m.mode === "online"
                      ? `在线 AI${formatTime(m.at) ? " · " + formatTime(m.at) : ""}`
                      : m.mode === "offline"
                        ? `离线规则${m.reason ? " · " + m.reason : " · 非实时分析"}`
                        : m.mode === "error"
                          ? `请求失败${formatTime(m.at) ? " · " + formatTime(m.at) : ""}`
                          : "生成模式未标注"}
                  </small>
                  {m.mode === "error" && m.retryText && (
                    <button
                      className="text-button"
                      style={{ fontSize: 11 }}
                      disabled={!!busy[key]}
                      onClick={() => send(m.retryText)}
                    >
                      重试
                    </button>
                  )}
                </div>
                {m.warnings?.map((w: string) => (
                  <p className="message-warning" key={w}>
                    {w}
                  </p>
                ))}
                {m.candidate && (
                  <SalesCandidateCard
                    candidate={m.candidate}
                    roomId={roomId}
                    engine={engine}
                    actions={actions}
                    notify={notify}
                  />
                )}
                {!!m.actions?.length && (
                  <div className="ai-action-row">
                    {m.actions.map((act: any, idx: number) => (
                      <Button
                        key={idx}
                        size="sm"
                        disabled={!!act.disabled}
                        onClick={async () => {
                          if (act.disabled) return;
                          if (act.requiresConfirm) {
                            setConfirmAction(act);
                            return;
                          }
                          if (
                            act.type === "openEntity" &&
                            act.entityType &&
                            act.entityId
                          ) {
                            actions?.open({
                              type: act.entityType,
                              id: act.entityId,
                            });
                          } else if (
                            act.type === "startQuote" &&
                            act.entityId
                          ) {
                            actions?.quote(act.entityId);
                          } else if (act.type === "goPage" && act.page) {
                            actions?.go(act.page);
                          } else if (act.type === "focusRole" && act.role) {
                            setPinnedRole(act.role);
                          } else if (act.type === "focusCopilot") {
                            input.current?.focus();
                          } else if (act.type === "addChecklistItem") {
                            try {
                              engine?.invoke("applyAction", act);
                              notify("已加入获客清单");
                            } catch (error) {
                              notify((error as Error).message);
                            }
                          } else if (act.type === "copyDraft") {
                            navigator.clipboard
                              .writeText(String(act.payload?.text || ""))
                              .then(() => notify("草稿已复制"))
                              .catch(() => notify("请手动复制草稿"));
                          }
                        }}
                      >
                        {act.label}
                      </Button>
                    ))}
                  </div>
                )}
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
      {confirmAction && (
        <div className="action-confirm-card" role="dialog" aria-label="确认动作">
          <div className="action-confirm-head">
            <b>{confirmAction.label}</b>
            <button
              className="icon-button"
              aria-label="取消动作"
              onClick={() => setConfirmAction(null)}
            >
              ×
            </button>
          </div>
          <p>{confirmAction.label}：确认后只会写入当前项目，可在详情页继续修改。</p>
          {confirmAction.payload && (
            <pre>{JSON.stringify(confirmAction.payload, null, 2)}</pre>
          )}
          <div className="inline-actions">
            <Button size="sm" onClick={() => setConfirmAction(null)}>
              取消
            </Button>
            <Button
              size="sm"
              variant="default"
              disabled={actionBusy}
              onClick={async () => {
                setActionBusy(true);
                try {
                  engine?.invoke("applyAction", confirmAction);
                  notify("已写入当前项目");
                  setConfirmAction(null);
                } catch (error) {
                  notify((error as Error).message);
                } finally {
                  setActionBusy(false);
                }
              }}
            >
              {actionBusy ? "写入中…" : "确认写入"}
            </Button>
          </div>
        </div>
      )}
      <div className="copilot-compose" data-tour="planner-compose" data-role={role}>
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
    </aside>
  );
}

function SalesCandidateCard({
  candidate,
  roomId,
  engine,
  actions,
  notify,
}: {
  candidate: NonNullable<import("../engine").ChatMessage["candidate"]>;
  roomId: string;
  engine: TradeEngine | null;
  actions?: Actions;
  notify: (s: string) => void;
}) {
  const [customerName, setCustomerName] = useState(candidate.customerName);
  const [qty, setQty] = useState(String(candidate.qty || ""));
  const [deliveryDate, setDeliveryDate] = useState(
    candidate.deliveryDate || "",
  );
  const [paymentTerms, setPaymentTerms] = useState(
    candidate.paymentTerms || "",
  );
  return (
    <div className="pending-changes sales-candidate-card">
      <b>订单草稿候选（待你确认 · 非正式批准）</b>
      <div className="candidate-fields">
        <label>
          客户
          <input
            aria-label="候选客户名称"
            value={customerName}
            disabled={!!candidate.confirmed}
            onChange={(e) => setCustomerName(e.target.value)}
          />
        </label>
        <label>
          数量
          <input
            aria-label="候选数量"
            type="number"
            min="1"
            value={qty}
            disabled={!!candidate.confirmed}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
        <label>
          期望交期
          <input
            aria-label="候选交期"
            value={deliveryDate}
            placeholder="未知请留空"
            disabled={!!candidate.confirmed}
            onChange={(e) => setDeliveryDate(e.target.value)}
          />
        </label>
        <label>
          付款条件
          <input
            aria-label="候选付款条件"
            value={paymentTerms}
            placeholder="例如 30% T/T（未知留空）"
            disabled={!!candidate.confirmed}
            onChange={(e) => setPaymentTerms(e.target.value)}
          />
        </label>
      </div>
      {!!candidate.gaps?.length && (
        <ul className="candidate-gaps">
          {candidate.gaps.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      )}
      {candidate.confirmed ? (
        <div className="ai-action-row">
          <small className="response-mode online">已写入报价草稿（未批准）</small>
          {candidate.customerId && (
            <Button
              size="sm"
              onClick={() => actions?.quote(candidate.customerId!)}
            >
              打开报价草稿
            </Button>
          )}
        </div>
      ) : (
        <Button
          variant="default"
          size="sm"
          disabled={!engine || !customerName.trim() || !(Number(qty) > 0)}
          onClick={() => {
            try {
              const res = engine?.invoke(
                "confirmSalesCandidate",
                roomId,
                candidate.id,
                {
                  customerName: customerName.trim(),
                  qty: Number(qty),
                  deliveryDate: deliveryDate.trim(),
                  paymentTerms: paymentTerms.trim(),
                },
              );
              notify("已保存为不完整报价草稿（尚未批准，需核验供应商与成本）");
              if (res?.customerId) actions?.open({ type: "customer", id: res.customerId });
            } catch (e) {
              notify((e as Error).message);
            }
          }}
        >
          确认保存报价草稿
        </Button>
      )}
    </div>
  );
}
