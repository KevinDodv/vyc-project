/** Mã QR mức sửa lỗi M (TK mục 11) dưới dạng đường vẽ SVG. */
import { encode } from "uqr";

/** Viền trắng quanh mã, tính bằng ô. */
export const QR_BORDER = 2;

export type QrPath = {
  /** Số ô mỗi cạnh, gồm cả viền: dùng làm viewBox. */
  size: number;
  /** Thuộc tính `d` của các ô đen. */
  path: string;
};

export function qrPath(value: string): QrPath {
  const { size, data } = encode(value, { ecc: "M", border: QR_BORDER });
  let path = "";
  for (const [y, row] of data.entries()) {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (row[x]) x += 1;
      path += `M${start} ${y}h${x - start}v1h${start - x}z`;
    }
  }
  return { size, path };
}
