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
// R-B4 product migration tests: unconfirmed stays empty; confirmed migrates once idempotently
assert.equal(s.uiV2.products.length, 0);
assert.equal(s.uiV2.currentProductId, null);
const confirmedLegacy = {
  profile: { budget: 50000, time: "part", english: "ok", supply: "none", risk: "low" },
  memory: { known: ["budget", "time", "english", "supply", "risk"] },
  marketId: "DE",
  categoryId: "pet-leash",
  uiV2: { onboarding: { marketConfirmed: true, categoryConfirmed: true }, unknownV3: true },
  facts: [],
  customers: [{ id: "c1", name: "Sherlock", sample: false }],
  suppliers: [{ id: "s1", name: "Factory A", sample: false }],
  supplierId: "s1",
  orders: [],
  approvals: {},
  cost: {},
  quote: {},
  onboardStep: 4,
};
r.migrate(confirmedLegacy);
assert.equal(confirmedLegacy.uiV2.products.length, 1);
assert.equal(confirmedLegacy.uiV2.currentProductId, "prod-primary");
assert.equal(confirmedLegacy.uiV2.productSuppliers.length, 1);
assert.equal(confirmedLegacy.uiV2.productSuppliers[0].role, "primary");
assert.equal(confirmedLegacy.uiV2.productCustomers.length, 1);
const snapProd = JSON.stringify(confirmedLegacy.uiV2);
r.migrate(confirmedLegacy);
assert.equal(JSON.stringify(confirmedLegacy.uiV2), snapProd);
console.log("R-B4 product incremental migration passed idempotently");
