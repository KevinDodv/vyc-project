// Sự kiện GA4 view_item của /san-pham/<slug> (frontend-seo.md 7.3). Chạy trên trình duyệt, đọc từ
// data-* của phần tử trong trang vì CSP chặn script inline.
export function pushViewItem(
  target: { dataLayer?: unknown[] },
  detail: { sku?: string; price?: string },
): void {
  if (!detail.sku) return;
  const item: { item_id: string; price?: number } = { item_id: detail.sku };
  // Sản phẩm «Liên hệ» không có giá: bỏ hẳn trường, không gửi 0.
  if (detail.price) item.price = Number(detail.price);
  target.dataLayer ||= [];
  target.dataLayer.push({ event: "view_item", items: [item] });
}
