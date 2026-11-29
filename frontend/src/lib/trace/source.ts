// Nguồn dữ liệu của /q/<serial>. GĐ2 chỉ cần thay thân getTrace bằng
// callApi(() => publicApi(request, "session").GET("/api/public/trace/{code}", …)):
// mode "session" để Django không đếm lượt quét của nhân viên (BR-18).
import type { ApiOutcome } from "../api/server";
import { DEMO_TRACES } from "./fixtures";
import type { TraceDto } from "./types";

/** closed: mẫu tắt nên chưa tra được mã nào, trang không kết luận thật hay giả.
 *  not_found: mã không có trong hệ thống. unavailable: trang trả 503. */
export type TraceOutcome = ApiOutcome<TraceDto> | { kind: "closed" };

/** Mẫu chỉ bật khi chạy dev hoặc đặt TRACE_DEMO=1 lúc chạy (đọc process.env, không nhúng lúc build). */
export function isDemoEnabled(dev: boolean, flag: string | undefined): boolean {
  return dev || flag === "1";
}

/** Mẫu có đang bật không: quyết định nhãn MẪU và màn «chưa mở», không phụ thuộc kết quả tra. */
export function demoEnabled(): boolean {
  return isDemoEnabled(import.meta.env.DEV, process.env.TRACE_DEMO);
}

/** `serial` null: mã sai định dạng, không tra cứu. */
export async function getTrace(
  serial: string | null,
  _request: Request,
  demo: boolean = demoEnabled(),
): Promise<TraceOutcome> {
  if (!demo) return { kind: "closed" };
  const data = serial ? DEMO_TRACES.get(serial) : undefined;
  return data ? { kind: "ok", data } : { kind: "not_found" };
}
