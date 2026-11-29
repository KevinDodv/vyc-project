// Danh sách, chi tiết, hủy, in phiếu xuất quế khô (task #119; TK 6.3, BR-06). Chạy trên stack đã
// dựng sẵn:
//   cd frontend && E2E_OWNER_PASSWORD=... E2E_WORKSHOP_PASSWORD=... npx playwright test -c e2e/playwright.config.ts ops-issue-list
//
// Biến môi trường:
//   E2E_BASE_URL, E2E_OWNER_USERNAME (mặc định e2e-owner), E2E_OWNER_PASSWORD
//   E2E_WORKSHOP_USERNAME (mặc định e2e-xuong), E2E_WORKSHOP_PASSWORD
//   E2E_PYTHON: python của backend khi chạy trên stack không dùng Docker (kèm biến DB của stack đó).
//     Không đặt thì gọi `docker compose` vào stack CI (deploy/ci/stack.sh).
//   E2E_SHOTS=1: chụp ảnh vào ../.proteam/evidence/dot2-f2b-*.png
// Ảnh không chèn style ẩn thanh công cụ của astro dev (CSP chặn style nội tuyến): chụp trên bản build.
// Cần nguyên liệu seed (VQ Vỏ quế) và ít nhất 1 xã. Người bán, phiếu, khách được tạo qua API.
import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";

const OWNER = process.env.E2E_OWNER_USERNAME ?? "e2e-owner";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? "";
const WORKSHOP = process.env.E2E_WORKSHOP_USERNAME ?? "e2e-xuong";
const WORKSHOP_PASSWORD = process.env.E2E_WORKSHOP_PASSWORD ?? "";
const SHOTS = process.env.E2E_SHOTS === "1";
const BLOCKED = "Chỉ chủ doanh nghiệp được hủy phiếu ngày trước";
/** Một số tiền: «50.000 đ». */
const VND = /\d\.\d{3} đ/;

const stamp = Date.now().toString(36);
const buyer = `E2E Khách DS ${stamp}`;

type Issue = {
  id: number;
  code: string;
  issue_date: string;
  status: string;
  cancel_reason: string | null;
  lines: Array<{ lots: Array<{ code: string }> }>;
};

let buyerId = 0;
let supplierId = 0;
let material = { id: 0, grade: 0 };
/** Phiếu xưởng lập, đã lùi về hôm qua. */
let old: Issue;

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
  await page.screenshot({ path: `../.proteam/evidence/dot2-f2b-${name}.png`, fullPage: true });
}

async function send(page: Page, method: "post" | "put", path: string, data: unknown) {
  const csrf = (await page.context().cookies()).find((c) => c.name === "csrftoken")?.value ?? "";
  return page.request[method](`/api/v1${path}`, {
    data,
    headers: { "X-CSRFToken": csrf, Origin: new URL(page.url()).origin },
  });
}

async function write<T>(
  page: Page,
  method: "post" | "put",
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

/** Nhập một lô 1.250 kg rồi xuất cả lô, cân lại 1.180 kg × 50.000. */
async function createIssue(page: Page): Promise<Issue> {
  const receipt = await write<{ lines: Array<{ code: string }> }>(page, "post", "/receipts", {
    supplier_id: supplierId,
    lines: [
      { material_id: material.id, grade_id: material.grade, weight_kg: "1250", unit_price: 40000 },
    ],
  });
  return write<Issue>(page, "post", "/issues", {
    kind: "DRY_CINNAMON",
    customer_id: buyerId,
    channel: "EXPORTER",
    lines: [
      {
        material_id: material.id,
        grade_id: material.grade,
        weight_kg: "1180",
        unit_price: 50000,
        lot_codes: [receipt.lines[0]?.code],
      },
    ],
  });
}

const lotCode = (issue: Issue): string => issue.lines[0]?.lots[0]?.code ?? "";

const lotStatus = async (page: Page, code: string): Promise<string> =>
  (await read<{ status: string }>(page, `/material-lots/by-code/${code}`)).status;

/** API không lập được phiếu ngày trước: lùi ngày lập, ngày phiếu 1 ngày thẳng trong DB. */
function backdate(issueId: number): void {
  const script = [
    "from datetime import timedelta",
    "from operations.models import Issue",
    `i = Issue.objects.get(pk=${Math.trunc(issueId)})`,
    "day = timedelta(days=1)",
    "Issue.objects.filter(pk=i.pk).update(created_at=i.created_at - day, issue_date=i.issue_date - day)",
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

const row = (page: Page, code: string) => page.locator(`[data-issue="${code}"]`);

/** Danh sách của khách thử, từ ngày của phiếu hôm qua. */
async function openList(page: Page): Promise<void> {
  await page.goto(`/quan-ly/phieu-xuat?from=${old.issue_date}&customer_id=${buyerId}`);
}

test.describe.configure({ mode: "serial" });

test.describe("Danh sách và in phiếu xuất", () => {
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
      code: `e2e-dx-${stamp}`,
      level: "VILLAGE",
      name: `E2E Thôn DX ${stamp}`,
      parent_id: commune?.id,
    });
    supplierId = (
      await write<{ id: number }>(page, "post", "/suppliers", {
        name: `E2E Thương lái DX ${stamp}`,
        kind: "TRADER",
        area_id: village.id,
      })
    ).id;
    buyerId = (
      await write<{ id: number }>(page, "post", "/customers", { name: buyer, kind: "EXPORTER" })
    ).id;

    type Material = { id: number; code: string; grades: Array<{ id: number; rank: number }> };
    const bark = (await read<Material[]>(page, "/materials")).find((m) => m.code === "VQ");
    expect(bark, "cần nguyên liệu seed VQ").toBeTruthy();
    material = { id: bark?.id ?? 0, grade: bark?.grades.find((g) => g.rank === 2)?.id ?? 0 };

    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const created = await createIssue(page);
    backdate(created.id);
    old = await read<Issue>(page, `/issues/${created.id}`);
    expect(old.issue_date < created.issue_date, "chưa lùi được ngày phiếu").toBe(true);
    await page.close();
  });

  test("BR-06: xưởng không thấy cột tiền, không hủy được phiếu hôm qua", async ({ page }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const today = await createIssue(page);

    // Lọc theo ngày và khách bằng form.
    await page.goto("/quan-ly/phieu-xuat");
    await page.getByLabel("Từ ngày").fill(old.issue_date);
    await page.getByLabel("Khách").selectOption(String(buyerId));
    await page.getByRole("button", { name: "Lọc" }).click();
    await expect(page.locator("[data-issue]")).toHaveCount(2);

    await expect(page.getByRole("columnheader", { name: "Tổng tiền" })).toHaveCount(0);
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await expect(page.locator("table")).not.toContainText(VND);
    await expect(row(page, today.code)).toContainText("1.180");
    await shot(page, "01-danh-sach-xuong");

    await row(page, old.code)
      .getByRole("link", { name: `Xem phiếu ${old.code}` })
      .click();
    await expect(page.locator(`[data-lot="${lotCode(old)}"]`)).toBeVisible();
    await expect(page.locator("[data-blocked]")).toHaveText(BLOCKED);
    await expect(page.getByRole("button", { name: "Hủy phiếu" })).toHaveCount(0);
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await expect(page.locator("[data-ratio]")).toHaveCount(0);
    await shot(page, "02-xuong-phieu-hom-qua");

    // Gọi thẳng API: 403, cùng nội dung (máy chủ viết «huỷ», giao diện viết «hủy»).
    const denied = await send(page, "post", `/issues/${old.id}/cancel`, { reason: "thử" });
    expect(denied.status()).toBe(403);
    const { message } = (await denied.json()) as { message: string };
    expect(message.replace("huỷ", "hủy")).toBe(BLOCKED);
    expect(await lotStatus(page, lotCode(old))).toBe("SOLD");

    // In lại phiếu cũ: không có tiền.
    await page.goto(`/quan-ly/phieu-xuat/${old.id}/in`);
    await expect(page.locator("[data-slip-line]")).toHaveCount(1);
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(VND);
    await shot(page, "03-xuong-in-lai-phieu-cu");
  });

  test("BR-06: xưởng hủy phiếu trong ngày, lô về tồn", async ({ page }) => {
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const today = await createIssue(page);
    const code = lotCode(today);
    expect(await lotStatus(page, code)).toBe("SOLD");

    await page.goto(`/quan-ly/phieu-xuat/${today.id}`);
    const dialog = page.locator("[data-cancel-dialog]");
    await page.getByRole("button", { name: "Hủy phiếu" }).click();
    await expect(dialog).toContainText(today.code);
    await expect(dialog.locator("[data-cancel-reason]")).toBeHidden();
    // Hộp nằm giữa màn hình: class thiếu trong admin.css thì hộp dính góc trái trên.
    const box = await dialog.boundingBox();
    const view = page.viewportSize();
    expect(Math.abs((box?.x ?? 0) * 2 + (box?.width ?? 0) - (view?.width ?? 0))).toBeLessThan(40);
    expect(box?.y ?? 0).toBeGreaterThan(40);
    await shot(page, "04-hop-xac-nhan-huy");
    await dialog.getByRole("button", { name: "Không hủy" }).click();
    await expect(dialog).toBeHidden();
    expect((await read<Issue>(page, `/issues/${today.id}`)).status).toBe("SAVED");

    await page.getByRole("button", { name: "Hủy phiếu" }).click();
    await dialog.getByRole("button", { name: "Xác nhận hủy" }).click();
    await expect(page.locator("[data-issue-detail] [data-status]")).toHaveText("Đã hủy");
    await expect(page.locator("[data-actions] a, [data-actions] button")).toHaveCount(0);
    await expect(page.locator("[data-no-lots]")).toHaveText("Lô của dòng này đã về kho.");
    expect(await lotStatus(page, code)).toBe("IN_STOCK");
    await shot(page, "05-da-huy");

    await page.goto(`/quan-ly/phieu-xuat?customer_id=${buyerId}`);
    await expect(row(page, today.code).locator("[data-status]")).toContainText("Đã hủy");
    await expect(row(page, today.code).getByRole("link", { name: /^In phiếu/ })).toHaveCount(0);

    await page.goto(`/quan-ly/phieu-xuat/${today.id}/in`);
    await expect(page.getByRole("alert")).toContainText(`${today.code} đã hủy`);
    await expect(page.locator("[data-issue-slip]")).toHaveCount(0);
  });

  test("BR-06: chủ thấy tiền, tỷ lệ cân; hủy phiếu ngày trước phải ghi lý do", async ({ page }) => {
    await login(page, OWNER, OWNER_PASSWORD);
    await openList(page);
    await expect(page.getByRole("columnheader", { name: "Tổng tiền" })).toBeVisible();
    await expect(row(page, old.code).locator("td[data-money]")).toHaveText("59.000.000 đ");
    await shot(page, "06-chu-danh-sach-co-tien");

    await page.goto(`/quan-ly/phieu-xuat/${old.id}`);
    await expect(page.locator("[data-ratio]")).toContainText("(94,4%)");
    const dialog = page.locator("[data-cancel-dialog]");
    await page.getByRole("button", { name: "Hủy phiếu" }).click();
    await dialog.getByRole("button", { name: "Xác nhận hủy" }).click();
    await expect(dialog.locator("[data-cancel-error]")).toContainText("ghi lý do hủy");
    expect((await read<Issue>(page, `/issues/${old.id}`)).status).toBe("SAVED");
    await shot(page, "07-chu-huy-phieu-cu-thieu-ly-do");

    await dialog.getByLabel(/Lý do hủy/).fill("Cân nhầm khách");
    await dialog.getByRole("button", { name: "Xác nhận hủy" }).click();
    await expect(page.locator("[data-cancelled-note]")).toContainText("Cân nhầm khách");
    expect(await read<Issue>(page, `/issues/${old.id}`)).toMatchObject({
      status: "CANCELLED",
      cancel_reason: "Cân nhầm khách",
    });
    expect(await lotStatus(page, lotCode(old))).toBe("IN_STOCK");
  });

  test("trang in phiếu xuất: mã lô, tiền của phiếu đang lập; nút In gọi window.print", async ({
    page,
  }) => {
    // Đếm lần gọi thay cho hộp thoại in của hệ điều hành.
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = String(Number(document.body.dataset.printed ?? 0) + 1);
      };
    });
    await login(page, WORKSHOP, WORKSHOP_PASSWORD);
    const issue = await createIssue(page);
    await page.goto(`/quan-ly/phieu-xuat/${issue.id}/in`);

    const slip = page.locator("[data-issue-slip]");
    await expect(slip).toContainText(issue.code);
    await expect(slip).toContainText(buyer);
    await expect(slip.locator("[data-slip-lots]")).toHaveText(lotCode(issue));
    // Phiếu đang lập của chính mình thì có tiền; tờ đưa khách không có cân lúc mua, tỷ lệ.
    await expect(slip.locator("[data-total-amount]")).toHaveText("59.000.000 đ");
    await expect(slip).not.toContainText("94,4");
    await expect(slip).not.toContainText("1.250");
    await page.getByRole("button", { name: "In" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "1");
    await shot(page, "08-trang-in-phieu");

    await page.emulateMedia({ media: "print" });
    await expect(slip).toBeVisible();
    await expect(page.locator("[data-print]")).toBeHidden();
    await shot(page, "09-ban-in-phieu");
    // Phiếu 1 dòng vừa một trang A5 (khổ mặc định trong cài đặt).
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  });
});
