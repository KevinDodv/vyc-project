// Màn lập phiếu xuất quế khô (task #118, AC-06, BR-07). Chạy trên stack đã dựng sẵn:
//   cd frontend && E2E_OWNER_PASSWORD=... E2E_WORKSHOP_PASSWORD=... npx playwright test -c e2e/playwright.config.ts ops-issue-form
//
// Biến môi trường:
//   E2E_BASE_URL, E2E_OWNER_USERNAME (mặc định e2e-owner), E2E_OWNER_PASSWORD
//   E2E_WORKSHOP_USERNAME (mặc định e2e-xuong), E2E_WORKSHOP_PASSWORD
//   E2E_SHOTS=1: chụp ảnh vào ../.proteam/evidence/dot2-f2a-*.png
// Ảnh không chèn style ẩn thanh công cụ của astro dev (CSP chặn style nội tuyến): chụp trên bản build.
// Cần ít nhất 1 xã đang dùng và nguyên liệu «Vỏ quế» (migration đã nạp). Người bán, phiếu nhập, giá bán
// loại 2 của hôm nay và khách hàng được tạo qua API với tên riêng theo `stamp`, chạy lại được.
import { expect, type Page, test } from "@playwright/test";

const OWNER = process.env.E2E_OWNER_USERNAME ?? "e2e-owner";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? "";
const WORKSHOP = process.env.E2E_WORKSHOP_USERNAME ?? "e2e-xuong";
const WORKSHOP_PASSWORD = process.env.E2E_WORKSHOP_PASSWORD ?? "";
const SHOTS = process.env.E2E_SHOTS === "1";
const FORM_PATH = "/quan-ly/xuat-hang/que-kho";

const stamp = Date.now().toString(36);
const buyer = `E2E Xuất khẩu ${stamp}`;

async function login(page: Page, username: string, password: string): Promise<void> {
  await page.context().clearCookies();
  await page.goto("/quan-ly/dang-nhap");
  await page.getByLabel("Tên đăng nhập").fill(username);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await page.screenshot({
    path: `../.proteam/evidence/dot2-f2a-${name}.png`,
    fullPage: true,
  });
}

async function call<T>(
  page: Page,
  method: "GET" | "POST" | "PUT",
  path: string,
  data?: unknown,
): Promise<T> {
  const csrf = (await page.context().cookies()).find((c) => c.name === "csrftoken")?.value ?? "";
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { "X-CSRFToken": csrf, Origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

type AreaNode = { id: number; level: string; children?: AreaNode[] };

/** GET /areas trả cây Tỉnh > Xã > Thôn. */
function findCommune(nodes: AreaNode[]): AreaNode | undefined {
  for (const node of nodes) {
    const found = node.level === "COMMUNE" ? node : findCommune(node.children ?? []);
    if (found) return found;
  }
  return undefined;
}

type Seeded = { lot: string; otherLot: string };

/** Người bán (thương lái: hàng chung), phiếu nhập hai lô, giá bán loại 2 hôm nay, một khách xuất khẩu. */
async function seed(page: Page): Promise<Seeded> {
  const commune = findCommune(await call<AreaNode[]>(page, "GET", "/areas"));
  expect(commune, "cần ít nhất 1 xã").toBeTruthy();
  const village = await call<{ id: number }>(page, "POST", "/areas", {
    code: `e2e-px-${stamp}`,
    level: "VILLAGE",
    name: `E2E Thôn PX ${stamp}`,
    parent_id: commune?.id,
  });
  const supplier = await call<{ id: number }>(page, "POST", "/suppliers", {
    name: `E2E Thương lái ${stamp}`,
    kind: "TRADER",
    area_id: village.id,
  });
  const materials = await call<
    { id: number; code: string; grades: { id: number; rank: number }[] }[]
  >(page, "GET", "/materials");
  const bark = materials.find((m) => m.code === "VQ");
  const grade = (rank: number) => bark?.grades.find((g) => g.rank === rank)?.id;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date(),
  );
  await call(page, "PUT", `/prices/${today}`, {
    items: [{ grade_id: grade(2), buy_price: 40000, sell_price: 50000 }],
  });
  const receipt = await call<{ lines: { code: string }[] }>(page, "POST", "/receipts", {
    supplier_id: supplier.id,
    lines: [
      { material_id: bark?.id, grade_id: grade(2), weight_kg: "1250", unit_price: 40000 },
      { material_id: bark?.id, grade_id: grade(1), weight_kg: "30", unit_price: 45000 },
    ],
  });
  await call(page, "POST", "/customers", { name: buyer, kind: "EXPORTER" });
  const [lot, otherLot] = receipt.lines.map((line) => line.code);
  return { lot: lot ?? "", otherLot: otherLot ?? "" };
}

async function openForm(page: Page): Promise<void> {
  await page.goto(FORM_PATH);
  await expect(page.locator("[data-issue-form][data-ready]")).toBeVisible();
  await page.getByLabel("Tìm người mua").fill(buyer);
  await page.getByRole("button", { name: buyer }).click();
  await expect(page.locator("[data-channel]")).toHaveValue("EXPORTER");
  await page
    .getByRole("group", { name: "Nguyên liệu" })
    .getByRole("button", { name: "Vỏ quế" })
    .click();
  await page
    .getByRole("group", { name: "Loại bán" })
    .getByRole("button", { name: /^Loại 2/ })
    .click();
  await expect(page.locator("[data-price]")).toHaveValue("50000");
}

/** Như máy quét USB: gõ phím vào chỗ đang focus rồi Enter, không bấm vào ô quét trước. */
async function scan(page: Page, code: string): Promise<void> {
  await expect(page.locator("[data-scan]")).toBeFocused();
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
}

test("AC-06: xuất quế khô loại 2, OWNER thấy 94,4%, lô chuyển đã bán, chặn quét trùng", async ({
  page,
}) => {
  test.skip(
    !OWNER_PASSWORD || !WORKSHOP_PASSWORD,
    "Đặt E2E_OWNER_PASSWORD và E2E_WORKSHOP_PASSWORD",
  );
  const cspViolations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) cspViolations.push(message.text());
  });

  await login(page, OWNER, OWNER_PASSWORD);
  const { lot, otherLot } = await seed(page);

  // Xưởng: menu chỉ một ô bấm được; không thấy dòng phụ cân mua → cân bán.
  await login(page, WORKSHOP, WORKSHOP_PASSWORD);
  await page.goto("/quan-ly/xuat-hang");
  const menu = page.locator("[data-issue-menu]");
  await expect(menu.getByRole("link")).toHaveCount(1);
  await expect(menu).toContainText("Có ở giai đoạn 2");
  await shot(page, "01-menu");
  await menu.getByRole("link", { name: /Quế khô/ }).click();
  await expect(page).toHaveURL(new RegExp(`${FORM_PATH}$`));
  await openForm(page);
  await expect(page.locator(`[data-lot="${otherLot}"]`)).toContainText("mua là loại 1");
  await expect(page.locator(`[data-lot="${lot}"]`)).toContainText("CHUNG");
  await expect(page.locator(`[data-lot="${lot}"]`)).not.toContainText("mua là loại");
  await scan(page, lot.toLowerCase());
  await expect(page.locator(`[data-picked="${lot}"]`)).toBeVisible();
  await page.locator("[data-weight]").fill("1180");
  await expect(page.locator("[data-weight-read]")).toHaveText("= 1.180 kg");
  await expect(page.locator("[data-draft-ratio]")).toBeHidden();
  await page.locator("[data-add-line]").click();
  await expect(page.locator("[data-total-kg]")).toHaveText("1.180 kg");
  await expect(page.locator("[data-issue-form]")).not.toContainText("94,4%");
  await shot(page, "02-xuong");

  // Chủ: quét trùng, mã lạ, dòng phụ 94,4%, lưu.
  await login(page, OWNER, OWNER_PASSWORD);
  await openForm(page);
  const error = page.locator("[data-scan-error]");
  await scan(page, lot);
  await expect(page.locator(`[data-picked="${lot}"]`)).toBeVisible();
  await scan(page, lot);
  await expect(error).toHaveText(`Lô ${lot} đã quét trong phiếu này`);
  await expect(page.locator("li[data-picked]")).toHaveCount(1);
  await shot(page, "03-quet-trung");
  await scan(page, "NL-0000-0000");
  await expect(error).toHaveText("Không có lô mã NL-0000-0000");
  await page.locator("[data-weight]").fill("1180");
  await expect(page.locator("[data-draft-ratio]")).toHaveText(
    "Cân lúc mua 1.250 kg → cân lúc bán 1.180 kg (94,4%)",
  );
  await page.locator("[data-weight]").press("Enter");
  await expect(page.locator("[data-lines] [data-ratio]")).toContainText("(94,4%)");
  await expect(page.locator(`[data-lot="${lot}"]`)).toHaveCount(0);
  await expect(page.locator("[data-total-amount]")).toHaveText("59.000.000 đ");
  await scan(page, lot);
  await expect(error).toHaveText(`Lô ${lot} đã quét trong phiếu này (dòng 1)`);
  await shot(page, "04-chu-truoc-khi-luu");

  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/issues") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Lưu và in" }).click();
  const response = await saved;
  expect(response.status()).toBe(201);
  const location = page.waitForURL(/\/quan-ly\/phieu-xuat\/\d+\/in$/);
  await location;

  const sold = await call<{ status: string }>(page, "GET", `/material-lots/by-code/${lot}`);
  expect(sold.status).toBe("SOLD");
  const issues = await call<{
    items: { lines: { weight_kg: string; lots: { code: string }[] }[] }[];
  }>(page, "GET", "/issues");
  const line = issues.items.flatMap((i) => i.lines).find((l) => l.lots.some((x) => x.code === lot));
  expect(line?.weight_kg).toBe("1180.00");

  // Lô đã bán: không còn trong danh sách, quét lại bị từ chối.
  await openForm(page);
  await expect(page.locator(`[data-lot="${otherLot}"]`)).toBeVisible();
  await expect(page.locator(`[data-lot="${lot}"]`)).toHaveCount(0);
  await scan(page, lot);
  await expect(error).toHaveText(`Lô ${lot} đã bán`);
  await shot(page, "05-lo-da-ban");

  // Trình duyệt chỉ báo vi phạm khi máy chủ gửi CSP (stack có Caddy như CI).
  expect(cspViolations).toEqual([]);
});
