// Shared, pure selectors. Self-contained so the same rules run inside the
// compatibility engine; React never owns a second persistent business state.
export function workspaceRules() {
  const keys = ["budget", "time", "english", "supply", "risk"];
  function validProfile(key: string, value: any) {
    if (key === "budget")
      return Number.isInteger(value) && value > 0 && value <= 10000000;
    const enums: Record<string, string[]> = {
      time: ["full", "part", "weekend"],
      english: ["ok", "need_translate"],
      supply: ["none", "1688", "factory"],
      risk: ["low", "mid", "high"],
    };
    return enums[key]?.includes(value) || false;
  }
  function profileReady(s: any) {
    return keys.every(
      (k) => s.memory?.known?.includes(k) && validProfile(k, s.profile[k]),
    );
  }
  function threadKey(
    project: string,
    type: string,
    id: string | null,
    role: string,
  ) {
    return JSON.stringify([
      project || "local",
      type || "global",
      id || "",
      role,
    ]);
  }
  function quoteReadiness(s: any) {
    const gaps: string[] = [];
    if (!profileReady(s)) gaps.push("确认个人约束");
    if (!s.uiV2?.onboarding?.marketConfirmed || !s.marketId)
      gaps.push("确认市场");
    if (!s.uiV2?.onboarding?.categoryConfirmed || !s.categoryId)
      gaps.push("确认品类");
    if (!s.customers?.some((c: any) => c.id === s.customerId && !c.sample))
      gaps.push("选择真实客户");
    if (
      !s.supplierId ||
      !s.suppliers?.some((c: any) => c.id === s.supplierId && !c.sample)
    )
      gaps.push("确认正式供应商");
    if (!s.approvals?.factLock) gaps.push("完成样品、合规和成本核验");
    if (!s.uiV2?.costSource?.trim()) gaps.push("记录成本与汇率来源");
    const inputs = ["purchase", "domestic", "freight", "cert"];
    if (
      !inputs.every(
        (k) =>
          typeof s.cost?.[k] === "number" &&
          Number.isFinite(s.cost[k]) &&
          s.cost[k] >= 0,
      ) ||
      !(s.cost.purchase > 0)
    )
      gaps.push("补全成本（未知不能填0）");
    if (
      !(s.quote?.qty > 0) ||
      !(s.quote?.fx > 0) ||
      !(s.quote?.margin >= 0.05 && s.quote.margin <= 0.85)
    )
      gaps.push("补全数量、汇率与目标毛利率");
    if (s.inquiry?.grade?.grade !== "real") gaps.push("诊断有效询盘");
    return gaps;
  }
  function migrate(s: any) {
    s.uiV2 ||= {};
    s.pending ||= {};
    s.memory ||= {};
    s.memory.known ||= [];
    s.memory.dialogue_history ||= [];
    const onboarding = (s.uiV2.onboarding ||= {});
    if (onboarding.entryAnswered === undefined)
      onboarding.entryAnswered = !!s.uiV2.entry?.answered;
    if (onboarding.experience === undefined && s.uiV2.entry?.experience)
      onboarding.experience = s.uiV2.entry.experience;
    if (onboarding.completedAt === undefined && s.uiV2.entry?.completedAt)
      onboarding.completedAt = s.uiV2.entry.completedAt;
    if (onboarding.status === undefined)
      onboarding.status = onboarding.completedAt
        ? "completed"
        : onboarding.entryAnswered
          ? "in_progress"
          : "not_started";
    if (!s.uiV2.unknownV3) {
      // Retain original data for manual recovery; never infer user confirmation
      // from an old demo default or from an unverified fact label.
      const known = s.memory?.known || [];
      s.uiV2.legacyUnconfirmed = {
        profile: { ...s.profile },
        marketId: s.marketId,
        categoryId: s.categoryId,
      };
      keys.forEach((k) => {
        if (!known.includes(k)) s.profile[k] = null;
      });
      if (!s.uiV2.onboarding?.marketConfirmed) s.marketId = null;
      if (!s.uiV2.onboarding?.categoryConfirmed) s.categoryId = null;
      s.facts?.forEach((f: any) => {
        if (
          ["f1", "f2", "f3"].includes(f.id) &&
          (f.id === "f1"
            ? !profileReady(s)
            : !s[f.id === "f2" ? "marketId" : "categoryId"])
        ) {
          f.status = "gap";
          f.value = "待用户确认";
          f.source = "未知；旧默认值不作为事实";
          f.grade = "C";
        }
      });
      if (!s.orders?.length && !s.approvals?.factLock) {
        Object.keys(s.cost || {}).forEach((k) => (s.cost[k] = null));
        Object.assign(s.quote, {
          qty: null,
          fx: null,
          margin: null,
          approvedPrice: null,
        });
        s.supplierId = "";
        s.suppliers = (s.suppliers || []).filter((x: any) => !x.sample);
        s.inquiry = { buyer: "", text: "", grade: null, channel: "Email" };
        s.doc = {};
      }
      s.uiV2.unknownV3 = true;
    }
    keys.forEach((key) => {
      if (s.memory.known.includes(key) && !validProfile(key, s.profile[key])) {
        s.uiV2.legacyUnconfirmed ||= { profile: {} };
        s.uiV2.legacyUnconfirmed.profile[key] = s.profile[key];
        s.profile[key] = null;
        s.memory.known = s.memory.known.filter((k: string) => k !== key);
      }
    });
    s.onboardStep = Math.min(
      4,
      Math.max(1, s.uiV2.onboarding?.step || s.onboardStep || 1),
    );
    s.uiV2.onboarding.step = s.onboardStep;
    // R-B4 incremental product chain migration (workspace.version stays 2, idempotent)
    if (!Array.isArray(s.uiV2.products)) s.uiV2.products = [];
    if (!Array.isArray(s.uiV2.productSuppliers)) s.uiV2.productSuppliers = [];
    if (!Array.isArray(s.uiV2.productCustomers)) s.uiV2.productCustomers = [];
    if (s.uiV2.currentProductId === undefined) s.uiV2.currentProductId = null;
    if (!s.uiV2.productsMigrated && !s.uiV2.products.length) {
      if (
        s.uiV2.onboarding?.marketConfirmed &&
        s.uiV2.onboarding?.categoryConfirmed &&
        s.marketId &&
        s.categoryId
      ) {
        const now = new Date().toISOString();
        const pid = "prod-primary";
        s.uiV2.products.push({
          id: pid,
          name: s.categoryId,
          marketId: s.marketId,
          categoryId: s.categoryId,
          status: "active",
          source: "从原确认方向导入",
          createdAt: now,
          updatedAt: now,
        });
        s.uiV2.currentProductId = pid;
        for (const sup of s.suppliers || []) {
          if (sup.sample) continue;
          if (
            !s.uiV2.productSuppliers.some(
              (r: any) => r.productId === pid && r.supplierId === sup.id,
            )
          ) {
            s.uiV2.productSuppliers.push({
              productId: pid,
              supplierId: sup.id,
              role: sup.id === s.supplierId ? "primary" : "candidate",
              source: "迁移关联",
              updatedAt: now,
            });
          }
        }
        for (const c of s.customers || []) {
          if (c.sample) continue;
          if (
            !s.uiV2.productCustomers.some(
              (r: any) => r.productId === pid && r.customerId === c.id,
            )
          ) {
            s.uiV2.productCustomers.push({
              productId: pid,
              customerId: c.id,
              source: "迁移关联",
              updatedAt: now,
            });
          }
        }
      }
      s.uiV2.productsMigrated = true;
    }
    if (
      s.uiV2.currentProductId &&
      !s.uiV2.products.some((p: any) => p.id === s.uiV2.currentProductId)
    ) {
      s.uiV2.currentProductId = s.uiV2.products[0]?.id || null;
    }
    return s;
  }
  function notifications(s: any, now = new Date().toISOString().slice(0, 10)) {
    const items: any[] = [];
    function add(
      rule: string,
      type: string,
      id: string,
      title: string,
      detail: string,
    ) {
      const fingerprint = JSON.stringify([rule, type, id, detail]);
      items.push({
        id: fingerprint,
        rule,
        type,
        entityId: id,
        title,
        detail,
        read: !!s.uiV2?.notificationMeta?.[fingerprint]?.readAt,
      });
    }
    if (!profileReady(s))
      add(
        "profile",
        "global",
        "",
        "完善个人约束",
        "预算、时间、英语、资源与风险偏好需确认",
      );
    else if (!s.uiV2?.onboarding?.categoryConfirmed)
      add(
        "selection",
        "global",
        "",
        "复核市场与品类",
        "个人约束变化后，当前方案需要确认",
      );
    const currentProduct =
      (s.uiV2?.products || []).find(
        (product: any) => product.id === s.uiV2?.currentProductId,
      ) ||
      (s.uiV2?.products || [])[0] ||
      null;
    if (currentProduct)
      for (const rel of (s.uiV2?.productSuppliers || []).filter(
        (item: any) => item.productId === currentProduct.id,
      )) {
        const replies = Array.isArray(rel.replies) ? rel.replies : [];
        const last = replies[replies.length - 1];
        if (last?.decision === "follow_up") {
          const supplier = (s.suppliers || []).find(
            (item: any) => item.id === rel.supplierId,
          );
          add(
            "supplier-reply",
            "supplier",
            rel.supplierId,
            "供应商回信待补问",
            (supplier?.name || rel.supplierId) +
              " · " +
              (last.nextQuestion || "查看回信并补问"),
          );
        }
      }
    for (const c of s.customers || [])
      if (
        c.followUpDate &&
        c.followUpDate <= now &&
        !["won", "archived"].includes(c.stage)
      )
        add(
          "follow",
          "customer",
          c.id,
          "客户跟进到期",
          c.name + " · " + c.followUpDate,
        );
    for (const [id, x] of Object.entries<any>(s.samples || {}))
      if (x.date && x.date <= now && x.status !== "验样通过")
        add("sample", "supplier", id, "样品需核验", x.date + " · " + x.status);
    for (const o of s.orders || []) {
      const node = o.nodes?.find((x: any) => !x.done);
      if (node)
        add("order", "order", o.id, "订单下一步", o.id + " · " + node.name);
    }
    if (
      Object.keys(s.uiV2?.quoteDrafts || {}).length &&
      quoteReadiness(s).length
    )
      add(
        "quote",
        "customer",
        s.customerId || "",
        "报价仍有待核验项",
        quoteReadiness(s).join("；"),
      );
    return items;
  }
  return { profileReady, threadKey, quoteReadiness, migrate, notifications };
}
