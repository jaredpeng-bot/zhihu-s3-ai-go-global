export type MemoryExcerpt = {
  id: string;
  sourceType: string;
  sourceId: string;
  at: string;
  snippet: string;
};

// 自包含：这个函数会被 toString() 注入 legacy iframe，不能引用模块级变量。
export function searchMemory(
  state: Record<string, any> | null | undefined,
  query: string,
  limit = 8,
): MemoryExcerpt[] {
  if (!state) return [];
  const raw = String(query || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (!raw) return [];
  const keys = new Set<string>();
  for (const part of raw.split(/\s+/)) {
    if (/[一-鿿]/.test(part)) {
      if (part.length <= 2) keys.add(part);
      for (let i = 0; i < part.length - 1; i += 1)
        keys.add(part.slice(i, i + 2));
    } else if (part.length > 1) {
      keys.add(part);
    }
  }
  if (!keys.size) return [];

  const items: { excerpt: MemoryExcerpt; text: string }[] = [];
  const push = (
    sourceType: string,
    sourceId: string,
    at: string | undefined,
    value: unknown,
  ) => {
    const text = String(value || "").trim();
    if (!text) return;
    items.push({
      excerpt: {
        id: `${sourceType}:${sourceId}`,
        sourceType,
        sourceId,
        at: at || "",
        snippet: text.slice(0, 200),
      },
      text: text.toLowerCase(),
    });
  };

  const memory = state.memory || {};
  (memory.dialogue_history || []).forEach((item: any, index: number) =>
    push(
      "dialogue",
      String(index),
      item.at,
      `${item.actor || "user"}: ${item.text || ""}`,
    ),
  );
  (memory.constraints_delta || []).forEach((item: any, index: number) =>
    push(
      "constraint",
      String(index),
      item.date,
      `${item.field}: ${item.old} -> ${item.new}`,
    ),
  );
  (state.rooms || []).forEach((room: any) =>
    (room.messages || []).forEach((message: any, index: number) =>
      push(
        "room",
        `${room.id}#${index}`,
        message.at,
        `${room.name || room.id}: ${message.text || ""}`,
      ),
    ),
  );
  (state.logs || []).forEach((log: any, index: number) =>
    push(
      "log",
      String(index),
      log.date || log.time,
      `${log.actor || ""} ${log.action || ""}`,
    ),
  );
  (state.orders || []).forEach((order: any) =>
    push(
      "order",
      String(order.id),
      undefined,
      `订单 ${order.id} 客户 ${order.buyer || ""} 供应商 ${
        order.supplier?.name || ""
      } 条款 ${order.terms || ""} 节点 ${(order.nodes || [])
        .map((node: any) => node.name + (node.done ? "已完成" : "待处理"))
        .join(" ")}`,
    ),
  );
  (state.customers || []).forEach((customer: any) =>
    push(
      "customer",
      String(customer.id),
      undefined,
      `客户 ${customer.name || ""} ${customer.country || ""} 阶段 ${
        customer.stage || ""
      } 备注 ${customer.note || ""} 询盘 ${customer.inquiry?.text || ""}`,
    ),
  );
  (state.suppliers || []).forEach((supplier: any) =>
    push(
      "supplier",
      String(supplier.id),
      undefined,
      `供应商 ${supplier.name || ""} ${supplier.belt || ""} 来源 ${
        supplier.source || ""
      } 认证 ${supplier.cert || ""}`,
    ),
  );
  if (state.ideas?.raw) push("idea", "raw", undefined, state.ideas.raw);
  (state.facts || []).forEach((fact: any, index: number) =>
    push(
      "fact",
      String(fact.id ?? index),
      undefined,
      `${fact.label || ""} ${fact.value || ""}`,
    ),
  );

  const seen = new Set<string>();
  return items
    .map((item) => ({
      ...item,
      score: [...keys].reduce(
        (total, key) => total + (item.text.includes(key) ? 1 : 0),
        0,
      ),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter((item) => {
      if (seen.has(item.excerpt.id)) return false;
      seen.add(item.excerpt.id);
      return true;
    })
    .slice(0, limit)
    .map((item) => item.excerpt);
}
