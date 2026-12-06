import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  FileText,
  Globe2,
  Loader2,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { Button } from "./ui/button";
import { profileFields, type ProfileKey } from "../domain";
import type { TradeEngine, ProjectView, Citation } from "../engine";

export function ProfileTable({
  view,
  engine,
  notify,
  compact = false,
}: {
  view: ProjectView;
  engine: TradeEngine;
  notify: (s: string) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState<ProfileKey | null>(null),
    [value, setValue] = useState("");
  const pending = view.state.pending?.profile || {};
  function commit(key: ProfileKey) {
    const field = profileFields.find((f) => f[0] === key)!;
    const result = field[2] ? value : Number(value);
    if (key === "budget" && (!Number.isInteger(result) || Number(result) <= 0)) {
      notify("请输入大于 0 的整数启动预算（元）");
      return;
    }
    engine.invoke("proposeProfile", { [key]: result });
    setEditing(null);
  }
  return (
    <div className={"constraint-table " + (compact ? "compact" : "")}>
      <div className="constraint-heading">
        <h3>{compact ? "个人档案" : "我的约束"}</h3>
        <span>候选信息确认后才生效</span>
      </div>
      {profileFields.map(([key, label, options]) => {
        const candidate = Object.hasOwn(pending, key),
          known = view.onboarding.known.includes(key);
        const raw = candidate
          ? pending[key]
          : known
            ? view.state.profile[key]
            : undefined;
        const display =
          raw === undefined
            ? "待补充"
            : options
              ? options[raw] || "待确认"
              : new Intl.NumberFormat("zh-CN").format(raw) + " 元";
        return (
          <div className="constraint-row" key={key}>
            <span>{label}</span>
            <div>
              {editing === key ? (
                <div className="constraint-edit">
                  {options ? (
                    <select
                      aria-label={"编辑" + label}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    >
                      <option value="">请选择</option>
                      {Object.entries(options).map(([id, text]) => (
                        <option value={id} key={id}>
                          {text}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label={"编辑" + label}
                      type="number"
                      min="1"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commit(key);
                      }}
                    />
                  )}
                  <Button
                    size="sm"
                    disabled={!value}
                    onClick={() => commit(key)}
                  >
                    暂存
                  </Button>
                  <button
                    className="text-button"
                    onClick={() => setEditing(null)}
                  >
                    取消
                  </button>
                </div>
              ) : (
                <>
                  <b className={raw === undefined ? "unknown-value" : ""}>
                    {display}
                  </b>
                  <small
                    className={
                      candidate ? "candidate-label" : "confirmed-label"
                    }
                  >
                    {candidate ? "待确认" : known ? "用户已确认" : "未填写"}
                  </small>
                </>
              )}
            </div>
            {editing !== key && (
              <button
                className="icon-button"
                aria-label={"修改" + label}
                onClick={() => {
                  setValue(raw === undefined ? "" : String(raw));
                  setEditing(key);
                }}
              >
                <Pencil size={13} />
              </button>
            )}
          </div>
        );
      })}
      <div className="constraint-footer">
        <ShieldCheck size={13} />
        来源：用户对话或手动录入，AI 推断不自动成为事实。
      </div>
    </div>
  );
}

export function Onboarding({
  view,
  engine,
  notify,
  openSupplier,
  onStepChat,
}: {
  view: ProjectView;
  engine: TradeEngine;
  notify: (s: string) => void;
  openSupplier: () => void;
  onStepChat: () => void;
}) {
  const [market, setMarket] = useState<string | null>(null),
    [category, setCategory] = useState<string | null>(null),
    [compareIds, setCompareIds] = useState<string[]>([]),
    [evidence, setEvidence] = useState<Citation[]>([]),
    [loading, setLoading] = useState(false),
    [evidenceAsked, setEvidenceAsked] = useState(false);
  const step = view.onboarding.step,
    steps = ["确认约束", "选择市场", "选择品类", "方向方案"];
  const toggleCompare = (id: string) =>
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 3
          ? [...prev.slice(1), id]
          : [...prev, id],
    );
  useEffect(() => {
    setMarket(view.onboarding.marketConfirmed ? view.state.marketId : null);
    setCategory(
      view.onboarding.categoryConfirmed ? view.state.categoryId : null,
    );
    setEvidence([]);
    setEvidenceAsked(false);
  }, [view.meta.id, step]);
  const candidate = view.state.pending?.profile || {},
    missing = profileFields.filter(
      ([key]) =>
        !view.onboarding.known.includes(key) && !Object.hasOwn(candidate, key),
    );
  function act(name: string, ...args: unknown[]) {
    try {
      engine.invoke(name, ...args);
    } catch (error) {
      notify(error instanceof Error ? error.message : "请检查当前信息");
    }
  }
  const selectedMarket = view.markets.find((m) => m.id === market),
    selectedCategory = view.categories.find((c) => c.id === category);
  async function sources() {
    if (!selectedMarket) return;
    setLoading(true);
    setEvidenceAsked(true);
    try {
      const result = await engine.invoke(
        "knowledge",
        selectedMarket.name + " 外贸 合规",
        { marketId: selectedMarket.id },
      );
      setEvidence(result.items || []);
    } catch {
      setEvidence([]);
      notify("暂时无法读取证据，当前选择不会改变");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="onboarding-native">
      <p className="data-footnote">
        规则评分、认证费用与MOQ包含内置示例参数，实际合规和成本需独立核验；预算等个人约束来自用户确认。
      </p>
      <nav className="onboarding-progress" aria-label="起步进度">
        {steps.map((label, i) => (
          <button
            key={label}
            aria-current={step === i + 1 ? "step" : undefined}
            disabled={i + 1 > step}
            className={step === i + 1 ? "active" : i + 1 < step ? "done" : ""}
            onClick={() => act("onboardingStep", i + 1)}
          >
            <span>{i + 1 < step ? <Check size={12} /> : i + 1}</span>
            {label}
            {i < 3 && <ChevronRight size={13} />}
          </button>
        ))}
      </nav>
      {step === 1 && (
        <>
          <div className="onboarding-intro">
            <h2>先说说你的情况，再决定做什么。</h2>
            <p>
              在右侧和规划师聊预算、时间与资源，或直接编辑下方的约束。每次只补一个关键条件。
            </p>
            <Button size="sm" onClick={onStepChat}>
              与规划师对话
              <ArrowRight />
            </Button>
          </div>
          <ProfileTable view={view} engine={engine} notify={notify} />
          <div className="onboarding-action">
            <span>
              {missing.length
                ? "还需补充：" + missing.map((f) => f[1]).join("、")
                : "信息已齐，请核对后确认。"}
            </span>
            <Button
              variant="default"
              disabled={missing.length > 0}
              onClick={() => act("confirmConstraints")}
            >
              确认约束，进入市场
              <ArrowRight />
            </Button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="onboarding-intro">
            <h2>先比较，再选择适合你的市场。</h2>
            <p>
              点击一行查看评分因子与理由，不会自动替你决定。分值为现有前端规则分，<strong>不是市场成功概率</strong>；可勾选最多 3 个市场并排对照。
            </p>
          </div>
          <div className="onboarding-market-layout">
            <div className="table-scroll">
              <table className="business-table">
                <thead>
                  <tr>
                    <th>市场</th>
                    <th>规则参考分</th>
                    <th>主要合规关注</th>
                    <th>对照</th>
                  </tr>
                </thead>
                <tbody>
                  {view.markets
                    .slice()
                    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
                    .map((m) => (
                      <tr key={m.id} data-selected={market === m.id}>
                        <td>
                          <button
                            className="record-name"
                            onClick={() => {
                              setMarket(m.id);
                              setEvidenceAsked(false);
                              setEvidence([]);
                            }}
                          >
                            {m.name}
                          </button>
                          {m.explanation?.reason && (
                            <small className="cell-sub">
                              {m.explanation.reason}
                            </small>
                          )}
                        </td>
                        <td>
                          {m.score == null ? (
                            <small className="inline-note">待补约束</small>
                          ) : (
                            <>
                              <b>{m.score}</b>{" "}
                              <small className="inline-note">
                                规则分 · 非成功概率
                              </small>
                            </>
                          )}
                        </td>
                        <td>{m.certReq.join(" / ")}</td>
                        <td>
                          <Button
                            size="sm"
                            onClick={() => toggleCompare(m.id)}
                          >
                            {compareIds.includes(m.id) ? "已选对照" : "加入对照"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <section className="surface market-preview">
              {selectedMarket ? (
                <>
                  <span className="eyebrow">预览，不代表已选择</span>
                  <h3>
                    {selectedMarket.name}
                    {selectedMarket.score != null && (
                      <small style={{ marginLeft: 8, fontWeight: 400 }}>
                        规则分 {selectedMarket.score}（非成功概率）
                      </small>
                    )}
                  </h3>
                  {selectedMarket.explanation && (
                    <div className="factor-breakdown">
                      <b>为什么是这个分值？</b>
                      <p className="muted" style={{ fontSize: 12 }}>
                        {selectedMarket.explanation.reason}
                      </p>
                      {selectedMarket.explanation.factors?.length ? (
                        <ul className="factor-list">
                          {selectedMarket.explanation.factors.map(
                            (f: any, idx: number) => (
                              <li key={idx}>
                                <span>
                                  {f.label}
                                  {f.detail ? `（${f.detail}）` : ""}
                                </span>
                                <b
                                  className={
                                    f.delta > 0
                                      ? "delta-pos"
                                      : f.delta < 0
                                        ? "delta-neg"
                                        : "delta-zero"
                                  }
                                >
                                  {f.delta > 0
                                    ? `+${f.delta}`
                                    : f.delta === 0
                                      ? "0"
                                      : String(f.delta)}
                                </b>
                              </li>
                            ),
                          )}
                        </ul>
                      ) : (
                        <p className="muted" style={{ fontSize: 12 }}>
                          请先补齐五项个人约束后再计算规则分。
                        </p>
                      )}
                    </div>
                  )}
                  <details className="intel-details">
                    <summary>展开 8 维情报（离线参考 · 须独立核验）</summary>
                    <dl className="record-properties">
                      <div>
                        <dt>目的港与物流</dt>
                        <dd>
                          {selectedMarket.port} ·{" "}
                          {selectedMarket.logistics.join("–")} 天（离线参考）
                        </dd>
                      </div>
                      <div>
                        <dt>付款方式</dt>
                        <dd>{selectedMarket.payment.join(" / ")}</dd>
                      </div>
                      <div>
                        <dt>认证与合规</dt>
                        <dd>{selectedMarket.certReq.join(" / ")}</dd>
                      </div>
                      {selectedMarket.extra?.[0] && (
                        <div>
                          <dt>沟通文化</dt>
                          <dd>{selectedMarket.extra[0]}</dd>
                        </div>
                      )}
                      {selectedMarket.extra?.[1] && (
                        <div>
                          <dt>社媒生态</dt>
                          <dd>{selectedMarket.extra[1]}</dd>
                        </div>
                      )}
                      {selectedMarket.extra?.[2] && (
                        <div>
                          <dt>节假日参考</dt>
                          <dd>{selectedMarket.extra[2]}</dd>
                        </div>
                      )}
                    </dl>
                  </details>
                  <div className="inline-actions">
                    <Button size="sm" onClick={sources} disabled={loading}>
                      {loading ? <Loader2 className="spin" /> : <FileText />}
                      查看知识库证据
                    </Button>
                    <button className="text-button" onClick={onStepChat}>
                      向规划师追问原因
                    </button>
                  </div>
                  {evidence.map((c) => (
                    <a
                      className="citation-link"
                      key={c.id}
                      href={/^https?:\/\//i.test(c.url) ? c.url : undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {c.title}
                      <small>
                        {c.date} · {c.grade}
                      </small>
                    </a>
                  ))}
                  {evidenceAsked && !loading && !evidence.length && (
                    <p className="data-footnote">
                      暂无命中证据，需要进一步核验。
                    </p>
                  )}
                </>
              ) : (
                <div className="empty-state">
                  <Globe2 size={25} />
                  <p>请选择一个市场查看评分因子与详情。当前没有已选市场。</p>
                </div>
              )}
            </section>
          </div>
          {compareIds.length >= 2 && (
            <section className="surface compare-panel">
              <div className="section-heading">
                <h3>市场因子对照（最多 3 个 · 预览不改当前选择）</h3>
                <button
                  className="text-button"
                  onClick={() => setCompareIds([])}
                >
                  清空对照
                </button>
              </div>
              <div className="table-scroll">
                <table className="business-table">
                  <thead>
                    <tr>
                      <th>维度</th>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        return <th key={cid}>{cm?.name || cid}</th>;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>规则分（非成功概率）</td>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        return <td key={cid}>{cm?.score ?? "待补约束"}</td>;
                      })}
                    </tr>
                    <tr>
                      <td>规则判断理由</td>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        return (
                          <td key={cid}>{cm?.explanation?.reason || "—"}</td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td>加减分项</td>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        const active = (cm?.explanation?.factors || []).filter(
                          (f: any) => f.delta !== 0,
                        );
                        return (
                          <td key={cid}>
                            {active.length
                              ? active
                                  .map(
                                    (f: any) =>
                                      `${f.label} ${f.delta > 0 ? "+" + f.delta : f.delta}`,
                                  )
                                  .join("；")
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td>付款与物流参考</td>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        return (
                          <td key={cid}>
                            {cm
                              ? `${cm.payment.join(" / ")} · ${cm.logistics.join("–")}天`
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td>主要合规</td>
                      {compareIds.map((cid) => {
                        const cm = view.markets.find((x) => x.id === cid);
                        return (
                          <td key={cid}>{cm?.certReq.join(" / ") || "—"}</td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <div className="onboarding-action">
            <span>
              {selectedMarket
                ? "待确认：" + selectedMarket.name
                : "尚未选择市场"}
            </span>
            <Button
              variant="default"
              disabled={!market}
              onClick={() => act("confirmMarket", market)}
            >
              确认市场，进入选品
              <ArrowRight />
            </Button>
          </div>
        </>
      )}
      {step === 3 && (
        <>
          <div className="onboarding-intro">
            <h2>选一个值得验证的产品。</h2>
            <p>
              市场：
              {view.markets.find((m) => m.id === view.state.marketId)?.name}
              。先看保留、待核验和硬门槛，成本细节可以稍后在原测算工作台核查。
            </p>
          </div>
          <div className="table-scroll">
            <table className="business-table category-choice-table">
              <thead>
                <tr>
                  <th>候选品类</th>
                  <th>当前判断</th>
                  <th>主要依据</th>
                  <th>选择</th>
                </tr>
              </thead>
              <tbody>
                {view.categories
                  .slice()
                  .sort(
                    (a, b) =>
                      ["keep", "pending", "exclude"].indexOf(
                        a.evaluation.result,
                      ) -
                      ["keep", "pending", "exclude"].indexOf(
                        b.evaluation.result,
                      ),
                  )
                  .map((c) => (
                    <tr key={c.id} data-selected={category === c.id}>
                      <td>
                        <b>{c.name}</b>
                      </td>
                      <td>
                        <span
                          className={
                            "stage " +
                            (c.evaluation.result === "keep"
                              ? "stage-qualified"
                              : c.evaluation.result === "exclude"
                                ? "stage-archived"
                                : "stage-negotiating")
                          }
                        >
                          {c.evaluation.result === "keep"
                            ? "可验证"
                            : c.evaluation.result === "exclude"
                              ? "硬门槛排除"
                              : "需核验"}
                        </span>
                      </td>
                      <td className="category-reason">
                        <div>{c.evaluation.primary}</div>
                        {!!c.evaluation.allHits?.length && (
                          <details className="hit-details">
                            <summary>
                              查看全部规则命中（{c.evaluation.allHits.length} 项）
                              {c.evaluation.result === "keep" && c.softScore > 0
                                ? ` · 兴趣加分 +${c.softScore}`
                                : ""}
                            </summary>
                            <ul>
                              {c.evaluation.allHits.map((h: any, idx: number) => (
                                <li key={idx}>
                                  <code>{h.id}</code> [{h.sev}] {h.msg}
                                </li>
                              ))}
                            </ul>
                            <small className="muted">
                              HS {c.hs} · MOQ {c.moq?.join("–")} ·{" "}
                              {c.belt || "产业带待核实"}（离线参考）
                            </small>
                          </details>
                        )}
                      </td>
                      <td>
                        <Button
                          size="sm"
                          disabled={c.evaluation.result === "exclude"}
                          onClick={() => setCategory(c.id)}
                        >
                          {category === c.id ? "已预选" : "预选"}
                        </Button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="onboarding-action">
            <span>
              {selectedCategory
                ? "待确认：" + selectedCategory.name
                : "预选不会直接改写原产品"}
            </span>
            <Button
              variant="default"
              disabled={!category}
              onClick={() => act("confirmCategory", category)}
            >
              确认品类，生成方案
              <ArrowRight />
            </Button>
          </div>
        </>
      )}
      {step === 4 && (
        <>
          <div className="onboarding-intro">
            <span className="plan-ready">
              <Check size={14} />
              方向验证方案已生成
            </span>
            <h2>按这个产品方向推进供应链与客户验证。</h2>
            <p>市场与品类已由你确认；供应商、价格和合规资料仍需逐项核验。</p>
          </div>
          <section className="surface native-plan">
            <div className="native-plan-heading">
              <h3>
                {view.markets.find((m) => m.id === view.state.marketId)?.name} /{" "}
                {
                  view.categories.find((c) => c.id === view.state.categoryId)
                    ?.name
                }
              </h3>
              <span className="tiny-label">当前项目方案</span>
            </div>
            <dl className="record-properties">
              <div>
                <dt>启动预算</dt>
                <dd>
                  {new Intl.NumberFormat("zh-CN").format(
                    view.state.profile.budget,
                  )}{" "}
                  元（用户确认）
                </dd>
              </div>
              <div>
                <dt>时间投入</dt>
                <dd>{profileFields[1][2]?.[view.state.profile.time]}</dd>
              </div>
              <div>
                <dt>建议路径</dt>
                <dd>先核验供应链与样品，再做小单验证</dd>
              </div>
              <div>
                <dt>成本状态</dt>
                <dd>现有测算含示例输入，未核价前不作为正式报价</dd>
              </div>
              <div>
                <dt>下一步</dt>
                <dd>比选供应商 → 询价 → 样品与核价</dd>
              </div>
            </dl>
          </section>
          <div className="onboarding-action">
            <button
              className="text-button"
              onClick={() => act("onboardingStep", 3)}
            >
              重新调整当前选品
            </button>
            <Button
              variant="default"
              onClick={() => {
                try {
                  engine.invoke("beginFirstOrder");
                  openSupplier();
                } catch (e) {
                  notify(e instanceof Error ? e.message : "请检查方案");
                }
              }}
            >
              进入供应商验证
              <ArrowRight />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function ProfilePage({
  view,
  engine,
  notify,
  onPlanning,
}: {
  view: ProjectView;
  engine: TradeEngine;
  notify: (s: string) => void;
  onPlanning: () => void;
}) {
  return (
    <div className="native-profile">
      <div className="onboarding-intro">
        <h2>同一份档案，连接每一步选择。</h2>
        <p>此处和规划师使用同一项目状态；没有确认过的值不会当成你的偏好。</p>
      </div>
      <ProfileTable compact view={view} engine={engine} notify={notify} />
      <details className="surface advanced-profile" key={view.meta.id}>
        <summary>补充信息（可选）</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const patch: Record<string, string | boolean> = {};
            for (const key of ["city", "skills", "style", "excluded"])
              patch[key] = String(data.get(key) || "").trim();
            if (data.get("travel")) patch.travel = data.get("travel") === "yes";
            engine.invoke("proposeProfile", patch);
            notify("补充信息已暂存，请确认档案修改");
          }}
        >
          {[
            ["city", "所在城市"],
            ["skills", "已有技能"],
            ["style", "产品偏好"],
            ["excluded", "想避开的产品"],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                defaultValue={
                  view.state.pending?.profile?.[key] ??
                  (view.onboarding.known.includes(key)
                    ? view.state.profile[key]
                    : "")
                }
                maxLength={200}
              />
            </label>
          ))}
          <label>
            线下验厂
            <select
              name="travel"
              defaultValue={
                view.onboarding.known.includes("travel")
                  ? view.state.profile.travel
                    ? "yes"
                    : "no"
                  : ""
              }
            >
              <option value="">暂不填写</option>
              <option value="yes">可以安排</option>
              <option value="no">不方便</option>
            </select>
          </label>
          <Button type="submit" size="sm">
            暂存补充信息
          </Button>
        </form>
      </details>
      <div className="onboarding-action">
        <span>
          {Object.keys(view.state.pending?.profile || {}).length
            ? "有待确认的档案修改"
            : "与当前项目同步保存"}
        </span>
        <Button
          variant="default"
          disabled={!Object.keys(view.state.pending?.profile || {}).length}
          onClick={() => {
            engine.invoke("confirmProfile", view.state.pending.profile);
            notify("档案已确认，相关方案需重新核查");
          }}
        >
          确认档案修改
          <Check />
        </Button>
      </div>
      <section className="surface native-plan">
        <div className="section-heading">
          <h3>当前选择</h3>
          <button className="text-button" onClick={onPlanning}>
            查看起步方案 →
          </button>
        </div>
        <dl className="record-properties">
          <div>
            <dt>目标市场</dt>
            <dd>
              {view.onboarding.marketConfirmed
                ? view.markets.find((m) => m.id === view.state.marketId)?.name
                : "尚未确认"}
            </dd>
          </div>
          <div>
            <dt>主推品类</dt>
            <dd>
              {view.onboarding.categoryConfirmed
                ? view.categories.find((c) => c.id === view.state.categoryId)
                    ?.name
                : "尚未确认"}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
