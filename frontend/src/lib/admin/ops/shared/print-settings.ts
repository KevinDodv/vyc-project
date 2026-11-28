/** Khổ in lấy từ cài đặt (`GET /api/v1/settings`, cả hai vai đọc được). Chỉ dùng ở máy chủ Astro
 *  (frontmatter của trang): module này đọc `astro:env/server`, không import từ script trình duyệt. */
import type { components } from "../../../api/v1";
import { getJson } from "../../catalog-suppliers/server";
import { DEFAULT_LABEL_SIZE, type LabelSize } from "./lot-label";

type Settings = components["schemas"]["SettingsOut"];

export type PrintSettings = {
  print_format: Settings["print_format"];
  label_size: LabelSize;
  /** true: chưa đọc được cài đặt, đang dùng mặc định. Trang nên báo cho người in. */
  fallback: boolean;
};

export async function loadPrintSettings(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<PrintSettings> {
  const result = await getJson<Settings>(request, "/settings", {}, fetcher);
  if (result.kind !== "ok") {
    return { print_format: "A5", label_size: DEFAULT_LABEL_SIZE, fallback: true };
  }
  const { print_format, label_size } = result.data;
  return { print_format, label_size, fallback: false };
}
