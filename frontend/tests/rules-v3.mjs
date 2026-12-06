import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source = await readFile(
  new URL("../src/workspace-rules.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const { workspaceRules } = await import(
  "data:text/javascript;base64," + Buffer.from(js).toString("base64")
);
const r = workspaceRules();
const s = {
  profile: {
    budget: 30000,
    time: "part",
    english: "ok",
    supply: "none",
    risk: "low",
  },
  memory: { known: [] },
  marketId: "DE",
  categoryId: "pet-leash",
  facts: [{ id: "f1", status: "confirmed", value: "30000" }],
  customers: [],
  suppliers: [{ id: "demo", sample: true }],
  orders: [],
  approvals: {},
  cost: { purchase: 16.5 },
  quote: { fx: 7.2 },
  onboardStep: 1,
};
r.migrate(s);
assert.equal(s.profile.budget, null);
assert.equal(s.marketId, null);
assert.equal(s.facts[0].status, "gap");
assert.equal(s.cost.purchase, null);
assert.equal(s.suppliers.length, 0);
const copy = JSON.stringify(s);
r.migrate(s);
assert.equal(JSON.stringify(s), copy);
assert.ok(r.quoteReadiness(s).includes("补全成本（未知不能填0）"));
assert.notEqual(
  r.threadKey("A", "customer", "1", "boss"),
  r.threadKey("A", "supplier", "1", "boss"),
);
assert.notEqual(
  r.threadKey("A", "customer", "1", "boss"),
  r.threadKey("B", "customer", "1", "boss"),
);
assert.notEqual(
  r.threadKey("A", "customer", "1", "boss"),
  r.threadKey("A", "customer", "1", "sales"),
);
const items = r.notifications(s);
s.uiV2.notificationMeta = { [items[0].id]: { readAt: "now" } };
assert.equal(r.notifications(s)[0].read, true);
assert.equal(r.notifications(s).length, items.length);
s.orders = [{ id: "order", nodes: [{ name: "定金", done: false }] }];
assert.ok(r.notifications(s).some((n) => n.type === "order"));
console.log(
  "V3 pure rules passed: unknown facts, null costs, idempotent migration, role/entity/project isolation, notification read vs complete",
);
const legacy = structuredClone(s);
legacy.onboardStep=9;legacy.uiV2.onboarding.step=9;r.migrate(legacy);assert.equal(legacy.onboardStep,4);assert.equal(legacy.uiV2.onboarding.step,4);
legacy.profile.time = "part-time";
legacy.memory.known = ["time"];
r.migrate(legacy);
assert.equal(legacy.profile.time, null);
assert.ok(!legacy.memory.known.includes("time"));
