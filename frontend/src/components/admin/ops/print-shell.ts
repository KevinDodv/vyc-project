/** Script của PrintShell: đặt khổ giấy và nối nút «In». Stylesheet dựng bằng code không bị CSP chặn. */
import { pageRule } from "./page-rule";

const rule = pageRule(document.body.dataset);
if (rule) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(rule);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-print]")) {
  button.addEventListener("click", () => window.print());
}
