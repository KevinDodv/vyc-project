// Màn lập và sửa phiếu nhập quế (task #116, AC-01..04). Chạy trên stack đã dựng sẵn:
//   cd frontend && E2E_OWNER_PASSWORD=... E2E_WORKSHOP_PASSWORD=... npx playwright test -c e2e/playwright.config.ts ops-receipt-form
//
// Biến môi trường:
//   E2E_BASE_URL, E2E_OWNER_USERNAME (mặc định e2e-owner), E2E_OWNER_PASSWORD
//   E2E_WORKSHOP_USERNAME (mặc định e2e-xuong), E2E_WORKSHOP_PASSWORD
//   E2E_SHOTS=1: chụp ảnh vào ../.proteam/evidence/dot2-f1a-*.png
// Cần nguyên liệu seed (VQ Vỏ quế, 3 hạng) và ít nhất 1 xã. Thôn, người bán, đồi, giá hôm nay tạo qua API.
// Trang in sau khi lưu do task khác làm: ở đây chỉ kiểm đường dẫn, dữ liệu kiểm qua API.
import { expect, type Page, test } from "@playwright/test";

const OWNER = process.env.E2E_OWNER_USERNAME ?? "e2e-owner";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? "";
const WORKSHOP = process.env.E2E_WORKSHOP_USERNAME ?? "e2e-xuong";
const WORKSHOP_PASSWORD = process.env.E2E_WORKSHOP_PASSWORD ?? "";
const SHOTS = process.env.E2E_SHOTS === "1";
const HIDE_DEV_TOOLBAR = "astro-dev-toolbar { display: none !important; }";
const PRINT_URL = /\/quan-ly\/phieu-nhap\/(\d+)\/in$/;

const stamp = Date.now().toString(36);
const village = `E2E Thôn PN ${stamp}`;
const farmer = `E2E Hùng ${stamp}`;
const trader = `E2E Thương lái ${stamp}`;
const newcomer = `E2E Hộ mới ${stamp}`;

type Lot = { code: string; grade_name: string; weight_kg: string; stream: string; status: string };
type Receipt = {
  code: string;
  plot_id: number | null;
  total_kg: string;
  total_amount?: number;
  lines: Lot[];
};

let communeName = "";
let farmerPlot = 0;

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
  // Chân màn cố định đè lên nội dung khi chụp cả trang: kéo cao khung nhìn cho vừa trang.
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: size.width, height: Math.max(height, size.height) });
  await page.screenshot({
    path: `../.proteam/evidence/dot2-f1a-${name}.png`,
    style: HIDE_DEV_TOOLBAR,
  });
  await page.setViewportSize(size);
}

async function write<T>(
  page: Page,
  method: "post" | "put" | "patch",
  path: string,
  data: unknown,
): Promise<T> {
  const csrf = (await page.context().cookies()).find((c) => c.name === "csrftoken")?.value ?? "";
  const response = await page.request[method](`/api/v1${path}`, {
    data,
    headers: { "X-CSRFToken": csrf, Origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(`/api/v1${path}`);
  expect(response.status(), path).toBe(200);
  return (await response.json()) as T;
}

async function chooseSupplier(page: Page, query: string, name: string): Promise<void> {
  await page.goto("/quan-ly/nhap-hang");
  const search = page.locator("[data-supplier-search]");
  await expect(search).toBeFocused();
  await search.fill(query);
  await page.locator("[data-supplier-grid] button", { hasText: name }).click();
  await expect(page.locator("[data-supplier-chosen]")).toContainText(name);
}

async function addLine(page: Page, grade: string, weight: string): Promise<void> {
  await page.locator("[data-materials] button", { hasText: "Vỏ quế" }).click();
  await page.locator("[data-grades] button", { hasText: grade }).click();
  const input = page.getByLabel("Số cân (kg)");
  await expect(input).toBeFocused();
  await input.fill(weight);
  await input.press("Enter");
}

/** Bấm lưu, chờ sang trang in rồi đọc lại phiếu qua API. */
async function save(page: Page): Promise<{ id: number; receipt: Receipt }> {
  await page.locator("[data-save]").click();
  await expect(page).toHaveURL(PRINT_URL);
  const id = Number(PRINT_URL.exec(page.url())?.[1]);
  return { id, receipt: await read<Receipt>(page, `/receipts/${id}`) };
}

async function pendingCount(page: Page): Promise<number> {
  await page.goto("/quan-ly");
  const badge = page.locator("[data-pending-suppliers]");
  if ((await badge.count()) === 0) return 0;
  return Number(/^\d+/.exec(((await badge.textContent()) ?? "").trim())?.[0] ?? 0);
}

test.describe.configure({ mode: "serial" });

test.describe("Phiếu nhập quế", () => {
  test.skip(
    !OWNER_PASSWORD || !WORKSHOP_PASSWORD,
    "Đặt E2E_OWNER_PASSWORD và E2E_WORKSHOP_PASSWORD",
  );

  test.beforeAll(async ({ browser }) => {
    if (!OWNER_PASSWORD) return;
    const page = await browser.newPage();
    await login(page, OWNER, OWNER_PASSWORD);

    type Area = { id: number; name: string; level: string; status: string; children?: Area[] };
    const flat = (nodes: Area[]): Area[] => nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
    const commune = flat(await read<Area[]>(page, "/areas")).find(
      (a) => a.level === "COMMUNE" && a.status === "ACTIVE",
    );
    expect(commune, "cần ít nhất 1 xã").toBeTruthy();
    communeName = commune?.name ?? "";
    const area = await write<{ id: number }>(page, "post", "/areas", {
      code: `e2e-pn-${stamp}`,
      level: "VILLAGE",
      name: village,
      parent_id: commune?.id,
    });

    // Người bán A: hộ dân, luồng kiểm soát, đúng 1 đồi.
    const a = await write<{ id: number }>(page, "post", "/suppliers", {
      name: farmer,
      kind: "FARMER",
      area_id: area.id,
    });
    const plot = await write<{ id: number }>(page, "post", `/suppliers/${a.id}/plots`, {
      area_id: area.id,
      planted_year: 2012,
    });
    farmerPlot = plot.id;
    await write(page, "patch", `/suppliers/${a.id}`, { stream: "CONTROLLED" });
    await write(page, "post", "/suppliers", { name: trader, kind: "TRADER", area_id: area.id });

    // Giá mua hôm nay của Vỏ quế: loại 1 = 45.000 đ (AC-01).
    type Material = { code: string; grades: Array<{ id: number; rank: number }> };
    const bark = (await read<Material[]>(page, "/materials")).find((m) => m.code === "VQ");
    expect(bark, "cần nguyên liệu seed VQ").toBeTruthy();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
      new Date(),
    );
    const buy: Record<number, number> = { 1: 45000, 2: 38000, 3: 30000 };
    await write(page, "put", `/prices/${today}`, {
      items: (bark?.grades ?? [])
        .filter((g) => buy[g.rank])
        .map((g) => ({ grade_id: g.id, buy_price: buy[g.rank], sell_price: buy[g.rank] })),
    });
    await page.close();
  });

  test("AC-01: 120,5 kg × 45.000 = 5.422.500 đ, lô kiểm soát, gắn đồi duy nhất", async ({
    page,
  }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    // Tìm không dấu: «e2e hung …» ra «E2E Hùng …».
    await chooseSupplier(page, `e2e hung ${stamp}`, farmer);
    await expect(page.locator('[data-stream-tag="CONTROLLED"]')).toHaveText("Vùng kiểm soát");
    await expect(page.locator("[data-step-plot]")).toBeHidden();
    await addLine(page, "Loại 1", "120,5");
    await expect(page.locator("[data-total-kg]")).toHaveText("120,5 kg");
    await expect(page.locator("[data-total-amount]")).toHaveText("5.422.500 đ");
    await shot(page, "01-ac01-truoc-khi-luu");

    const { receipt } = await save(page);
    expect(receipt.code).toMatch(/^PN-/);
    expect(receipt.total_kg).toBe("120.50");
    expect(receipt.total_amount).toBe(5_422_500);
    expect(receipt.plot_id).toBe(farmerPlot);
    expect(receipt.lines).toHaveLength(1);
    expect(receipt.lines[0]).toMatchObject({ stream: "CONTROLLED", status: "IN_STOCK" });
    expect(receipt.lines[0]?.code).toMatch(/^NL-/);
  });

  test("AC-02: ba dòng ba loại thành ba lô riêng; sửa phiếu, cảnh báo lệch giá", async ({
    page,
  }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    await chooseSupplier(page, farmer, farmer);
    await addLine(page, "Loại 1", "10");
    await addLine(page, "Loại 2", "20,5");
    await addLine(page, "Loại 3", "30");
    await expect(page.locator("[data-line]")).toHaveCount(3);
    await expect(page.locator("[data-total-kg]")).toHaveText("60,5 kg");
    await expect(page.locator("[data-total-amount]")).toHaveText("2.129.000 đ");

    // «Sửa giá» dòng 2 lệch hơn 20%: cảnh báo vàng, vẫn lưu được.
    await page.locator('[data-line="2"]').getByRole("button", { name: "Sửa giá" }).click();
    await page.getByLabel("Đơn giá (đ/kg)").fill("52000");
    await page.getByLabel("Đơn giá (đ/kg)").press("Enter");
    await expect(page.locator("[data-price-warning]")).toContainText("lệch hơn 20%");
    await expect(page.locator("[data-save]")).toBeEnabled();
    await shot(page, "02-ac02-ba-dong-canh-bao-gia");

    const { id, receipt } = await save(page);
    expect(receipt.lines.map((l) => [l.grade_name, l.weight_kg])).toEqual([
      ["Loại 1", "10.00"],
      ["Loại 2", "20.50"],
      ["Loại 3", "30.00"],
    ]);
    expect(new Set(receipt.lines.map((l) => l.code)).size).toBe(3);

    // Sửa trong ngày: đổi cân dòng 1, bỏ dòng 3.
    await page.goto(`/quan-ly/nhap-hang/${id}/sua`);
    await expect(page.locator("[data-line]")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Đổi người bán" })).toHaveCount(0);
    await page.locator('[data-line="1"]').click();
    await page.getByLabel("Số cân (kg)").fill("12");
    await page.getByLabel("Số cân (kg)").press("Enter");
    await page.locator('[data-line="3"]').click();
    await page.getByRole("button", { name: "Xoá dòng" }).click();
    await expect(page.locator("[data-line]")).toHaveCount(2);
    await shot(page, "03-sua-phieu");
    const edited = (await save(page)).receipt;
    const live = edited.lines.filter((l) => l.status === "IN_STOCK");
    expect(live.map((l) => [l.code, l.weight_kg])).toEqual([
      [receipt.lines[0]?.code, "12.00"],
      [receipt.lines[1]?.code, "20.50"],
    ]);
    expect(edited.lines.filter((l) => l.status === "CANCELLED")).toHaveLength(1);
  });

  test("AC-03: thương lái thì hàng chung, tem lô là GENERAL", async ({ page }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    await page.goto("/quan-ly/nhap-hang");
    await page.locator("[data-supplier-search]").fill(trader);
    const tile = page.locator("[data-supplier-grid] button", { hasText: trader });
    await expect(page.locator("[data-supplier-grid] button")).toHaveCount(1);
    await expect(tile).toContainText("Hàng chung");
    await shot(page, "04-ac03-luoi-nguoi-ban");
    await tile.click();
    await expect(page.locator('[data-stream-tag="GENERAL"]')).toContainText("Hàng chung");
    await addLine(page, "Loại 1", "8");
    const { id, receipt } = await save(page);
    expect(receipt.lines[0]?.stream).toBe("GENERAL");
    const print = await read<{ labels: Array<{ stream: string }> }>(page, `/receipts/${id}/print`);
    expect(print.labels).toMatchObject([{ stream: "GENERAL" }]);
  });

  test("AC-04: người bán mới → lô hàng chung, chủ thấy thêm 1 người chờ duyệt", async ({
    page,
  }) => {
    await login(page, OWNER, OWNER_PASSWORD);
    const before = await pendingCount(page);

    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    await page.goto("/quan-ly/nhap-hang");
    await page.getByRole("button", { name: "+ Người bán mới" }).click();
    await expect(page.locator("[data-new-hint]")).toContainText("hàng chung");
    await expect(page.locator("[data-new-hint]")).toContainText("duyệt sau");
    await page.locator("[data-new-name]").fill(newcomer);
    await page.locator("[data-new-kind]").getByRole("button", { name: "Hộ dân" }).click();
    await page
      .locator("[data-new-commune]")
      .getByRole("button", { name: communeName, exact: true })
      .click();
    await page.locator("[data-new-village]").getByRole("button", { name: village }).click();
    await shot(page, "05-ac04-nguoi-ban-moi");
    await page.getByRole("button", { name: "Lưu và chọn người bán này" }).click();
    await expect(page.locator("[data-supplier-chosen]")).toContainText(newcomer);
    await expect(page.locator('[data-stream-tag="GENERAL"]')).toHaveText("Hàng chung · chờ duyệt");
    await addLine(page, "Loại 2", "5");
    await shot(page, "06-ac04-phieu-hang-chung");
    const { receipt } = await save(page);
    expect(receipt.lines[0]?.stream).toBe("GENERAL");

    await login(page, OWNER, OWNER_PASSWORD);
    expect(await pendingCount(page)).toBe(before + 1);
    await expect(page.locator("[data-pending-suppliers]")).toContainText("người bán chờ duyệt");
    await shot(page, "07-ac04-trang-chu-chu-doanh-nghiep");
  });
});
