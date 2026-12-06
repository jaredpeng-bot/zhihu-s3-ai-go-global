import { readFile, writeFile } from "node:fs/promises";
const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
await writeFile(
  new URL("../../prototype/index_v5.html", import.meta.url),
  html.replace(/^[ \t]+$/gm, ""),
);
console.log(
  "Published self-contained React UI to prototype/index_v5.html; backend routes unchanged.",
);
