// Sự kiện GA4 trace_scan (TK 8.3). Chạy trên trình duyệt, đọc từ data-* của phần tử trong trang
// vì CSP chặn script inline.
export function pushTraceScan(
  target: { dataLayer?: unknown[] },
  detail: { sku?: string; result?: string },
): void {
  target.dataLayer ||= [];
  target.dataLayer.push({ event: "trace_scan", sku: detail.sku || null, result: detail.result });
}
