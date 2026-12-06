export type ProfileKey =
  | "budget"
  | "monthlyBudget"
  | "cashReserve"
  | "time"
  | "english"
  | "supply"
  | "risk";
export const profileFields: [
  ProfileKey,
  string,
  Record<string, string> | null,
][] = [
  ["budget", "启动预算", null],
  ["monthlyBudget", "每月可投入", null],
  ["cashReserve", "流动资金 / 储备", null],
  ["time", "时间投入", { full: "全职", part: "兼职", weekend: "周末" }],
  [
    "english",
    "英语沟通",
    { ok: "可独立书面沟通", need_translate: "需要翻译辅助" },
  ],
  [
    "supply",
    "供应链资源",
    { none: "暂无工厂资源", "1688": "1688 / 档口", factory: "有稳定工厂" },
  ],
  ["risk", "风险偏好", { low: "保守", mid: "中等", high: "较积极" }],
];
// This function is intentionally self-contained: the same pure parser is injected
// into the compatibility engine and tested independently. It never mutates state.
export function offlineProfileProposal(
  text: string,
): Record<string, string | number | boolean> {
  const p: Record<string, string | number | boolean> = {};
  function number(value: string): number {
    const digits: Record<string, number> = {
      零: 0,
      〇: 0,
      一: 1,
      二: 2,
      两: 2,
      三: 3,
      四: 4,
      五: 5,
      六: 6,
      七: 7,
      八: 8,
      九: 9,
    };
    if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
    const decimalUnit = value.match(/^(\d+(?:\.\d+)?)(万|千)$/);
    if (decimalUnit)
      return Number(decimalUnit[1]) * (decimalUnit[2] === "万" ? 10000 : 1000);
    let total = 0,
      section = 0,
      current = 0;
    for (const ch of value) {
      if (ch in digits) current = digits[ch];
      else if (ch === "十" || ch === "百" || ch === "千") {
        section += (current || 1) * ({ 十: 10, 百: 100, 千: 1000 }[ch] || 1);
        current = 0;
      } else if (ch === "万") {
        total += (section + current || 1) * 10000;
        section = 0;
        current = 0;
      } else return NaN;
    }
    return total + section + current;
  }
  const money = text.match(
    /(?:预算|启动资金|可投入资金|手里有|闲钱|资金)(?:改成|改为|调整为|是|有|为|约|大概|只有|就|\s|：|:){0,8}([\d.零〇一二两三四五六七八九十百千万]+)(万|千|元|块)?/,
  );
  if (money) {
    let amount = number(money[1]);
    if (money[2] === "万") amount *= 10000;
    else if (money[2] === "千") amount *= 1000;
    if (Number.isFinite(amount) && amount > 0 && amount <= 10000000)
      p.budget = amount;
  }
  if (
    !/不(?:准备|打算|想)?全职/.test(text) &&
    /全职|已经离职|全天投入/.test(text)
  )
    p.time = "full";
  else if (/兼职|下班|业余/.test(text)) p.time = "part";
  else if (/周末/.test(text)) p.time = "weekend";
  if (/英语一般|英语还行|英语普通|不太好/.test(text)) {
    /* Ask, do not infer. */
  } else if (/不会英语|英语很差|依赖翻译|需要翻译/.test(text))
    p.english = "need_translate";
  else if (
    /英语[四六]级|英文.{0,6}(熟练|流利)|英语.{0,6}(熟练|流利|良好)|能.{0,4}(独立|英文).{0,6}(沟通|邮件)/.test(
      text,
    )
  )
    p.english = "ok";
  if (/没有工厂|无工厂|没有供应链|没有供应商|暂无工厂|没有资源/.test(text))
    p.supply = "none";
  else if (/自有工厂|自己的工厂|稳定工厂/.test(text)) p.supply = "factory";
  else if (/1688|档口/.test(text)) p.supply = "1688";
  if (/风险.{0,4}保守|偏保守|稳健|保守/.test(text)) p.risk = "low";
  else if (/风险.{0,4}中等|中等风险/.test(text)) p.risk = "mid";
  else if (/愿意.{0,4}高风险|激进/.test(text)) p.risk = "high";
  if (/不方便验厂|不能验厂/.test(text)) p.travel = false;
  else if (/可以验厂|能去验厂/.test(text)) p.travel = true;
  if (/平面设计/.test(text)) p.skills = "平面设计";
  return p;
}
