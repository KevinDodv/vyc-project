/** Logic của màn /quan-ly/trang-tinh (TK mục 8.1, 9): query danh sách, nhãn trạng thái, ô nhập, bộ đếm SEO.
 *  Tên file bắt đầu bằng «_» nên Astro không coi là endpoint. */

import {
  DEFAULT_PAGE_SIZE,
  type FieldDef,
  MAX_PAGE_SIZE,
  parseListQuery,
} from "../../../lib/admin/catalog";
import {
  SEO_DESCRIPTION_LIMIT,
  SEO_TITLE_LIMIT,
  type SeoLevel,
  type SeoLimit,
  seoCount,
} from "../../../lib/admin/catalog-products/seo";
import { slugify } from "../../../lib/admin/catalog-products/slug";
import type { components } from "../../../lib/api/v1";

export type SitePage = components["schemas"]["SitePageOut"];
export type SitePageStatus = SitePage["status"];
/** Giá trị gửi được khi sửa. API lưu `INACTIVE` thành `DRAFT`. */
export type SitePageStatusInput = NonNullable<components["schemas"]["SitePagePatch"]["status"]>;

export const PAGE_LIST_PATH = "/quan-ly/trang-tinh";

export const PAGE_STATUS_LABEL: Record<SitePageStatus, string> = {
  DRAFT: "Nháp",
  PUBLISHED: "Đã đăng",
};

export const PAGE_STATUS_OPTIONS: ReadonlyArray<{ value: SitePageStatusInput; label: string }> = [
  { value: "DRAFT", label: PAGE_STATUS_LABEL.DRAFT },
  { value: "PUBLISHED", label: PAGE_STATUS_LABEL.PUBLISHED },
  { value: "INACTIVE", label: "Ngừng dùng" },
];

export const PAGE_STATUS_FILTER: ReadonlyArray<{ value: SitePageStatus | ""; label: string }> = [
  { value: "", label: "Tất cả" },
  { value: "DRAFT", label: PAGE_STATUS_LABEL.DRAFT },
  { value: "PUBLISHED", label: PAGE_STATUS_LABEL.PUBLISHED },
];

export type PageListQuery = {
  q: string;
  status: SitePageStatus | "";
  page: number;
  pageSize: number;
};

function isPageStatus(value: unknown): value is SitePageStatus {
  return value === "DRAFT" || value === "PUBLISHED";
}

export function parsePageListQuery(params: URLSearchParams): PageListQuery {
  const { q, page, pageSize } = parseListQuery(params);
  const status = params.get("status");
  return { q, page, pageSize, status: isPageStatus(status) ? status : "" };
}

export function pageListUrl(query: Partial<PageListQuery>): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.pageSize && query.pageSize !== DEFAULT_PAGE_SIZE) {
    params.set("page_size", String(Math.min(query.pageSize, MAX_PAGE_SIZE)));
  }
  const text = params.toString();
  return text ? `${PAGE_LIST_PATH}?${text}` : PAGE_LIST_PATH;
}

export function pageListApiQuery(query: PageListQuery): Record<string, string | number> {
  const out: Record<string, string | number> = { page: query.page, page_size: query.pageSize };
  if (query.q) out.q = query.q;
  if (query.status) out.status = query.status;
  return out;
}

/** Đường dẫn công khai của trang; `null` khi chưa đăng (website trả 404). */
export function publicHref(page: Pick<SitePage, "slug" | "status">): string | null {
  return page.status === "PUBLISHED" ? `/${encodeURIComponent(page.slug)}` : null;
}

/** Giờ Việt Nam, dạng «29/11/2026 09:30»; chuỗi không đọc được thì giữ nguyên. */
export function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** Hai ô đầu do CatalogForm dựng; các ô còn lại nằm trong slot của _PageForm.astro. */
export function pageHeadFields(page?: SitePage): FieldDef[] {
  return [
    {
      name: "title",
      label: "Tiêu đề",
      required: true,
      maxlength: 200,
      value: page?.title ?? "",
      wide: true,
    },
    {
      name: "slug",
      label: "Slug (đường dẫn)",
      required: true,
      maxlength: 120,
      mono: true,
      value: page?.slug ?? "",
      placeholder: "cau-chuyen",
      hint: page
        ? "Chữ thường không dấu, số, gạch nối. Đổi slug thì đường dẫn cũ báo không tìm thấy (404)."
        : "Chữ thường không dấu, số và dấu gạch nối (gõ có dấu sẽ tự đổi). Trang nằm ở địa chỉ /<slug>.",
      wide: true,
    },
  ];
}

export const SEO_FIELDS = {
  seo_title: SEO_TITLE_LIMIT,
  seo_description: SEO_DESCRIPTION_LIMIT,
} as const satisfies Record<string, SeoLimit>;

const LEVEL_CLASS: Record<SeoLevel, string> = {
  ok: "text-base-content/70",
  warn: "text-warning",
  over: "text-error",
};

function updateCounter(form: ParentNode, name: string, limit: SeoLimit): void {
  const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
  const out = form.querySelector<HTMLElement>(`[data-seo-counter="${name}"]`);
  if (!field || !out) return;
  const result = seoCount(field.value, limit);
  out.textContent = result.message ? `${result.label}. ${result.message}` : result.label;
  out.className = `text-sm ${LEVEL_CLASS[result.level]}`;
  out.dataset.level = result.level;
}

/** Đếm ký tự dưới ô tiêu đề SEO và mô tả SEO, cập nhật theo từng phím. */
export function bindSeoCounters(root: ParentNode = document): void {
  for (const [name, limit] of Object.entries(SEO_FIELDS)) {
    root
      .querySelector(`[name="${name}"]`)
      ?.addEventListener("input", () => updateCounter(root, name, limit));
    updateCounter(root, name, limit);
  }
}

/** Gõ «Câu chuyện» vào ô slug thì đổi thành «cau-chuyen» khi rời ô: API chỉ nhận chữ thường không dấu,
 *  số, gạch nối và báo lỗi bằng biểu thức chính quy. Chữ không đổi được (toàn ký hiệu) giữ nguyên. */
export function bindSlugField(root: ParentNode = document): void {
  const field = root.querySelector<HTMLInputElement>('[name="slug"]');
  field?.addEventListener("change", () => {
    field.value = slugify(field.value) || field.value;
  });
}
