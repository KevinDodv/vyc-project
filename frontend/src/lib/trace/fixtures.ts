// DỮ LIỆU MẪU cho tới khi có GĐ2: mọi tên, số, ảnh đều là giả. Chỉ ra trang khi bật mẫu (source.ts).
import type { ImageRef } from "../image";
import type { TraceDto, TraceLot, TraceProduct, TraceScan } from "./types";

/** Ảnh giữ chỗ vẽ bằng SVG (CSP cho img-src data:), không cần file media. */
function demoImage(label: string, color: string): ImageRef {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">` +
    `<rect width="800" height="600" fill="${color}"/>` +
    `<text x="400" y="315" font-family="sans-serif" font-size="48" fill="#fffdf9" ` +
    `text-anchor="middle">${label}</text></svg>`;
  return {
    url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    alt: label,
    key: "",
    w: 800,
    h: 600,
    widths: [],
  };
}

const product: TraceProduct = {
  sku: "DEMO-TD-10",
  name: "Tinh dầu quế Văn Yên 10 ml (mẫu)",
  // Không trỏ tới sản phẩm thật: nút «Mua lại» về danh sách sản phẩm.
  slug: null,
  image: demoImage("Ảnh sản phẩm mẫu", "#8a3b12"),
  story_excerpt:
    "Đoạn câu chuyện mẫu: tinh dầu được chưng từ cành lá quế thu hái trên đồi, " +
    "đóng chai tại xưởng và dán tem truy xuất cho từng chai.",
};

const lot: TraceLot = { code: "DEMO-LO-01", mfg_date: "2026-10-05", exp_date: "2028-10-05" };

function scan(count: number): TraceScan {
  return { count, first_scanned_at: "2026-10-20T02:15:00Z", warning_threshold: 20 };
}

const genuine: Extract<TraceDto, { status: "IN_STOCK" | "ISSUED" }> = {
  status: "ISSUED",
  product,
  lot,
  material_area: {
    places: ["Thôn Mẫu 1, xã Mẫu A", "Thôn Mẫu 2, xã Mẫu B"],
    former_name: "Văn Yên, Yên Bái",
    planting_year_from: 2012,
    planting_year_to: 2016,
    photos: [
      demoImage("Ảnh đồi mẫu 1", "#0f6b3a"),
      demoImage("Ảnh đồi mẫu 2", "#2f7d4f"),
      demoImage("Ảnh đồi mẫu 3", "#3b5d2d"),
    ],
  },
  farmers: [
    { name: "Hộ mẫu đồng ý công khai", public_consent: true },
    { name: "Hộ mẫu không đồng ý", public_consent: false },
  ],
  certificates: [
    {
      name: "Chứng nhận OCOP (mẫu)",
      number: "MAU-001",
      issuer: "Cơ quan cấp mẫu",
      expires_on: "2028-12-31",
    },
  ],
  scan: scan(3),
};

export const DEMO_TRACES: ReadonlyMap<string, TraceDto> = new Map<string, TraceDto>([
  ["DEMO-OK", genuine],
  ["DEMO-UNASSIGNED", { status: "UNASSIGNED" }],
  ["DEMO-VOID", { status: "VOID" }],
  ["DEMO-RECALLED", { status: "RECALLED", product, lot, scan: scan(2) }],
  ["DEMO-MANYSCAN", { ...genuine, scan: scan(25) }],
  // Lô chỉ dùng dầu quế mua ngoài: không có vùng nguyên liệu, không có hộ trồng.
  ["DEMO-NOAREA", { ...genuine, material_area: null, farmers: [] }],
]);
