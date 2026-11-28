// Ép CI đỏ khi báo cáo JSON của Playwright có test bị skip, hỏng, hoặc không test nào chạy.
// Cách dùng: node deploy/ci/check-playwright.mjs <báo-cáo.json>
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Cách dùng: check-playwright.mjs <báo-cáo.json>");
  process.exit(2);
}

const { stats } = JSON.parse(readFileSync(file, "utf8"));
console.log(JSON.stringify(stats));
if (stats.skipped > 0 || stats.expected < 1 || stats.unexpected > 0) {
  console.error("::error::Playwright có test bị skip, hỏng, hoặc không chạy test nào");
  process.exit(1);
}
