// Danh sách phiếu nhập, hủy, in phiếu và tem lô (task #117; AC-03, AC-05, BR-05). Chạy trên stack đã
// dựng sẵn:
//   cd frontend && E2E_OWNER_PASSWORD=... E2E_WORKSHOP_PASSWORD=... npx playwright test -c e2e/playwright.config.ts ops-receipt-list
//
// Biến môi trường:
//   E2E_BASE_URL, E2E_OWNER_USERNAME (mặc định e2e-owner), E2E_OWNER_PASSWORD
//   E2E_WORKSHOP_USERNAME (mặc định e2e-xuong), E2E_WORKSHOP_PASSWORD
//   E2E_PYTHON: python của backend khi chạy trên stack không dùng Docker (kèm biến DB của stack đó).
//     Không đặt thì gọi `docker compose` vào stack CI (deploy/ci/stack.sh).
//   E2E_SHOTS=1: chụp ảnh, PDF vào ../.proteam/evidence/dot2-f1b-*
// Cần nguyên liệu seed (VQ Vỏ quế) và ít nhất 1 xã. Thôn, người bán, đồi, phiếu tạo qua API.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const OWNER = process.env.E2E_OWNER_USERNAME ?? "e2e-owner";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? "";
const WORKSHOP = process.env.E2E_WORKSHOP_USERNAME ?? "e2e-xuong";
const WORKSHOP_PASSWORD = process.env.E2E_WORKSHOP_PASSWORD ?? "";
const SHOTS = process.env.E2E_SHOTS === "1";
const HIDE_DEV_TOOLBAR = "astro-dev-toolbar { display: none !important; }";
const BLOCKED = "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước";
/** Một số tiền: «45.000 đ». */
const VND = /\d\.\d{3} đ/;

const stamp = Date.now().toString(36);
const farmer = `E2E Hộ Nguyễn Văn Hùng ${stamp}`;
const trader = `Thương lái Nguyễn Thị Bình`;

type Receipt = {
  id: number;
  code: string;
  receipt_date: string;
  status: string;
  cancel_reason: string | null;
  lines: Array<{ code: string; status: string; stream: string }>;
};

let farmerId = 0;
let traderId = 0;
let material = { id: 0, grades: [0, 0] };
/** Phiếu xưởng lập, đã lùi về hôm qua. */
let old: Receipt;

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
    path: `../.proteam/evidence/dot2-f1b-${name}.png`,
    fullPage: true,
    style: HIDE_DEV_TOOLBAR,
  });
}

async function send(page: Page, method: "post" | "put" | "patch", path: string, data: unknown) {
  const csrf = (await page.context().cookies()).find((c) => c.name === "csrftoken")?.value ?? "";
  return page.request[method](`/api/v1${path}`, {
    data,
    headers: { "X-CSRFToken": csrf, Origin: new URL(page.url()).origin },
  });
}

async function write<T>(
  page: Page,
  method: "post" | "put" | "patch",
  path: string,
  data: unknown,
): Promise<T> {
  const response = await send(page, method, path, data);
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(`/api/v1${path}`);
  expect(response.status(), path).toBe(200);
  return (await response.json()) as T;
}

/** Phiếu 2 dòng: 120,5 kg × 45.000 và 45 kg × 38.000. */
function createReceipt(page: Page, supplierId: number): Promise<Receipt> {
  const [first, second] = material.grades;
  return write<Receipt>(page, "post", "/receipts", {
    supplier_id: supplierId,
    lines: [
      { material_id: material.id, grade_id: first, weight_kg: "120.50", unit_price: 45000 },
      { material_id: material.id, grade_id: second, weight_kg: "45.00", unit_price: 38000 },
    ],
  });
}

/** API không lập được phiếu ngày trước: lùi ngày lập, ngày phiếu 1 ngày thẳng trong DB. */
function backdate(receiptId: number): void {
  const script = [
    "from datetime import timedelta",
    "from operations.models import Receipt",
    `r = Receipt.objects.get(pk=${Math.trunc(receiptId)})`,
    "day = timedelta(days=1)",
    "Receipt.objects.filter(pk=r.pk).update(created_at=r.created_at - day, receipt_date=r.receipt_date - day)",
  ].join("\n");
  const python = process.env.E2E_PYTHON;
  if (python) {
    execFileSync(python, ["manage.py", "shell", "-c", script], { cwd: "../backend" });
    return;
  }
  const files = ["compose.yml", "compose.prod.yml", "compose.ci.yml"];
  execFileSync("docker", [
    ...["compose", "--profile", "edge", "-p", "vyc-ci"],
    ...["dev-defaults", "ci-defaults"].flatMap((f) => ["--env-file", `../deploy/env/${f}`]),
    ...files.flatMap((f) => ["-f", `../deploy/${f}`]),
    ...["exec", "-T", "backend", "python", "manage.py", "shell", "-c", script],
  ]);
}

/** In ra PDF theo khổ giấy trang tự khai rồi đếm trang. */
async function expectPdfPages(page: Page, pages: number, name: string): Promise<void> {
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g), name).toHaveLength(pages);
  if (SHOTS) writeFileSync(`../.proteam/evidence/dot2-f1b-${name}.pdf`, pdf);
}

const row = (page: Page, code: string) => page.locator(`[data-receipt="${code}"]`);

/** Danh sách của một người bán, từ ngày của phiếu hôm qua đến hôm nay. */
async function openList(page: Page, supplierId: number): Promise<void> {
  await page.goto(`/quan-ly/phieu-nhap?from=${old.receipt_date}&to=&supplier_id=${supplierId}`);
}

test.describe.configure({ mode: "serial" });

test.describe("Danh sách và in phiếu nhập", () => {
  test.skip(
    !OWNER_PASSWORD || !WORKSHOP_PASSWORD,
    "Đặt E2E_OWNER_PASSWORD và E2E_WORKSHOP_PASSWORD",
  );

  test.beforeAll(async ({ browser }) => {
    if (!OWNER_PASSWORD || !WORKSHOP_PASSWORD) return;
    const page = await browser.newPage();
    await login(page, OWNER, OWNER_PASSWORD);

    type Area = { id: number; level: string; status: string; children?: Area[] };
    const flat = (nodes: Area[]): Area[] => nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
    const commune = flat(await read<Area[]>(page, "/areas")).find(
      (a) => a.level === "COMMUNE" && a.status === "ACTIVE",
    );
    expect(commune, "cần ít nhất 1 xã").toBeTruthy();
    const village = await write<{ id: number }>(page, "post", "/areas", {
      code: `e2e-ds-${stamp}`,
      level: "VILLAGE",
      name: `E2E Thôn DS ${stamp}`,
      parent_id: commune?.id,
    });
    farmerId = (
      await write<{ id: number }>(page, "post", "/suppliers", {
        name: farmer,
        kind: "FARMER",
        area_id: village.id,
      })
    ).id;
    await write(page, "post", `/suppliers/${farmerId}/plots`, {
      area_id: village.id,
      planted_year: 2012,
    });
    await write(page, "patch", `/suppliers/${farmerId}`, { stream: "CONTROLLED" });
    traderId = (
      await write<{ id: number }>(page, "post", "/suppliers", {
        name: trader,
        kind: "TRADER",
        area_id: village.id,
      })
    ).id;

    type Material = { id: number; code: string; grades: Array<{ id: number; rank: number }> };
    const bark = (await read<Material[]>(page, "/materials")).find((m) => m.code === "VQ");
    expect(bark, "cần nguyên liệu seed VQ").toBeTruthy();
    const grades = [...(bark?.grades ?? [])].sort((a, b) => a.rank - b.rank);
    material = { id: bark?.id ?? 0, grades: grades.slice(0, 2).map((g) => g.id) };

    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const created = await createReceipt(page, farmerId);
    backdate(created.id);
    old = await read<Receipt>(page, `/receipts/${created.id}`);
    expect(old.receipt_date < created.receipt_date, "chưa lùi được ngày phiếu").toBe(true);
    await page.close();
  });

  test("AC-05: xưởng không sửa được phiếu hôm qua, danh sách không có tiền", async ({ page }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const today = await createReceipt(page, farmerId);

    // Mở từ trang chủ: chỉ phiếu hôm nay.
    await page.goto("/quan-ly");
    await page.getByRole("main").locator('a[href="/quan-ly/phieu-nhap"]').first().click();
    await expect(row(page, today.code)).toBeVisible();
    await expect(row(page, old.code)).toHaveCount(0);

    // Lọc theo ngày và người bán bằng form.
    await page.getByLabel("Từ ngày").fill(old.receipt_date);
    await page.getByLabel("Người bán").selectOption(String(farmerId));
    await page.getByRole("button", { name: "Xem" }).click();
    await expect(page.locator("[data-receipt]")).toHaveCount(2);

    await expect(page.getByRole("columnheader", { name: "Tổng tiền" })).toHaveCount(0);
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await expect(page.locator("table")).not.toContainText(VND);

    const mine = row(page, today.code);
    await expect(mine).toContainText("165,5");
    await expect(mine.getByRole("link", { name: `Sửa phiếu ${today.code}` })).toHaveAttribute(
      "href",
      `/quan-ly/nhap-hang/${today.id}/sua`,
    );
    await expect(mine.getByRole("button", { name: `Hủy phiếu ${today.code}` })).toBeVisible();

    const past = row(page, old.code);
    await expect(past.locator("[data-blocked]")).toHaveText(BLOCKED);
    await expect(past.getByRole("link", { name: /^Sửa phiếu/ })).toHaveCount(0);
    await expect(past.getByRole("button", { name: /^Hủy phiếu/ })).toHaveCount(0);
    await shot(page, "01-danh-sach-xuong");

    // Vào thẳng màn sửa, và gọi thẳng API: cùng một câu, 403.
    await page.goto(`/quan-ly/nhap-hang/${old.id}/sua`);
    await expect(page.locator("[data-locked]")).toHaveText(BLOCKED);
    await shot(page, "02-ac05-sua-phieu-hom-qua");
    const denied = await send(page, "patch", `/receipts/${old.id}`, { note: "thử" });
    expect(denied.status()).toBe(403);
    expect(((await denied.json()) as { message: string }).message).toBe(BLOCKED);

    // In lại phiếu cũ: không có tiền, tem lô kiểm soát không có «CHUNG».
    await page.goto(`/quan-ly/phieu-nhap/${old.id}/in`);
    await expect(page.locator("[data-slip-line]")).toHaveCount(2);
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(VND);
    await expect(page.locator("[data-lot-label]")).toHaveCount(2);
    await expect(page.locator("[data-general]")).toHaveCount(0);
    await shot(page, "03-xuong-in-lai-phieu-cu");
  });

  test("xưởng hủy phiếu trong ngày: hỏi xác nhận, lô thành đã hủy", async ({ page }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const today = await createReceipt(page, farmerId);
    await openList(page, farmerId);
    const mine = row(page, today.code);
    const dialog = page.locator("[data-cancel-dialog]");

    await mine.getByRole("button", { name: `Hủy phiếu ${today.code}` }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(today.code);
    // Hộp nằm giữa màn hình, không dạt về góc.
    const box = await dialog.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - width / 2)).toBeLessThan(20);
    await expect(dialog.locator("[data-cancel-reason]")).toBeHidden();
    await shot(page, "04-hop-xac-nhan-huy");
    await dialog.getByRole("button", { name: "Không hủy" }).click();
    await expect(dialog).toBeHidden();
    expect((await read<Receipt>(page, `/receipts/${today.id}`)).status).toBe("SAVED");

    await mine.getByRole("button", { name: `Hủy phiếu ${today.code}` }).click();
    await dialog.getByRole("button", { name: "Hủy phiếu" }).click();
    await expect(mine.locator("[data-status]")).toContainText("Đã hủy");
    await expect(mine.locator("[data-actions] a, [data-actions] button")).toHaveCount(0);
    const cancelled = await read<Receipt>(page, `/receipts/${today.id}`);
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.lines.map((l) => l.status)).toEqual(["CANCELLED", "CANCELLED"]);
    await shot(page, "05-da-huy");

    await page.goto(`/quan-ly/phieu-nhap/${today.id}/in`);
    await expect(page.getByRole("alert")).toContainText(`${today.code} đã hủy`);
    await expect(page.locator("[data-lot-label]")).toHaveCount(0);
  });

  test("chủ thấy cột tiền; hủy phiếu ngày trước phải ghi lý do", async ({ page }) => {
    await login(page, OWNER, OWNER_PASSWORD);
    await openList(page, farmerId);
    await expect(page.getByRole("columnheader", { name: "Tổng tiền" })).toBeVisible();
    const past = row(page, old.code);
    await expect(past.locator("[data-money]")).toHaveText("7.132.500 đ");
    await expect(past.getByRole("link", { name: `Sửa phiếu ${old.code}` })).toBeVisible();

    const dialog = page.locator("[data-cancel-dialog]");
    await past.getByRole("button", { name: `Hủy phiếu ${old.code}` }).click();
    await dialog.getByRole("button", { name: "Hủy phiếu" }).click();
    await expect(dialog.locator("[data-cancel-error]")).toContainText("ghi lý do hủy");
    expect((await read<Receipt>(page, `/receipts/${old.id}`)).status).toBe("SAVED");
    await shot(page, "06-chu-huy-phieu-cu-thieu-ly-do");

    await dialog.getByLabel(/Lý do hủy/).fill("Cân nhầm người bán");
    await dialog.getByRole("button", { name: "Hủy phiếu" }).click();
    await expect(past.locator("[data-status]")).toContainText("Lý do: Cân nhầm người bán");
    const cancelled = await read<Receipt>(page, `/receipts/${old.id}`);
    expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "Cân nhầm người bán" });
    await shot(page, "07-chu-danh-sach-co-tien");
  });

  test("AC-03: trang in có phiếu, đủ tem và «CHUNG»; nút In gọi window.print", async ({ page }) => {
    // Đếm lần gọi thay cho hộp thoại in của hệ điều hành.
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = String(Number(document.body.dataset.printed ?? 0) + 1);
      };
    });
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const receipt = await createReceipt(page, traderId);
    await page.goto(`/quan-ly/phieu-nhap/${receipt.id}/in`);

    const slip = page.locator("[data-receipt-slip]");
    await expect(slip).toContainText(receipt.code);
    await expect(slip.locator("[data-slip-line]")).toHaveCount(2);
    // Phiếu đang lập của chính mình thì có tiền.
    await expect(slip).toContainText("45.000 đ");
    await expect(slip.locator("[data-total-amount]")).toHaveText("7.132.500 đ");
    await expect(page.locator("[data-label-preview] [data-lot-label]")).toHaveCount(2);
    await expect(page.locator("[data-label-preview] [data-general]")).toHaveCount(2);
    await page.getByRole("button", { name: "In" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "1");
    await shot(page, "08-trang-in-phieu");

    await page.emulateMedia({ media: "print" });
    await expect(slip).toBeVisible();
    await expect(page.locator("[data-label-preview]")).toBeHidden();
    await expect(page.locator("[data-print]")).toBeHidden();
    await shot(page, "09-ban-in-phieu");
    // Phiếu 2 dòng vừa một trang A5 (khổ mặc định trong cài đặt).
    await expectPdfPages(page, 1, "ban-in-phieu");
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("link", { name: "Sang in 2 tem lô" }).click();
    await expect(page).toHaveURL(/\/in\?loai=tem$/);
    const labels = page.locator("[data-lot-label]");
    await expect(labels).toHaveCount(2);
    for (const [index, line] of receipt.lines.entries()) {
      const label = labels.nth(index);
      await expect(label).toHaveAttribute("data-lot-label", line.code);
      await expect(label).toContainText("CHUNG");
      await expect(label).toContainText("…Thị Bình");
      await expect(label).not.toContainText("45.000");
      await expect(label.locator(`[data-qr="${line.code}"]`)).toBeVisible();
    }
    await expect(slip).toHaveCount(0);
    await page.getByRole("button", { name: "In" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "1");
    await shot(page, "10-trang-in-tem");

    await page.emulateMedia({ media: "print" });
    await expect(page.locator("[data-print]")).toBeHidden();
    await shot(page, "11-ban-in-tem");
    // Mỗi tem đúng một trang theo khổ trong cài đặt.
    await expectPdfPages(page, 2, "ban-in-tem");
  });
});
