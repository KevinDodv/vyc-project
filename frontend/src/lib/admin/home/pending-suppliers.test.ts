import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPendingBadge, pendingBadge } from "./pending-suppliers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const request = new Request("http://localhost:4321/quan-ly", {
  headers: { cookie: "sessionid=abc" },
});

const page = (waiting: number | null) => ({
  kind: "ok" as const,
  page: { items: [], total: 0, page: 1, page_size: 50 },
  waiting,
});

function stubApi(status: number, total = 0) {
  const fetcher = vi.fn(
    async (_url: URL | string) =>
      new Response(JSON.stringify({ items: [], total, page: 1, page_size: 1 }), { status }),
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("pendingBadge (AC-04)", () => {
  it("0 người chờ thì không hiện", () => {
    expect(pendingBadge(page(0))).toBeNull();
  });
  it("1 và nhiều người chờ: nhãn kèm đường dẫn màn chờ duyệt", () => {
    expect(pendingBadge(page(1))).toEqual({
      label: "1 người bán chờ duyệt",
      href: "/quan-ly/nguoi-ban/cho-duyet",
    });
    expect(pendingBadge(page(12))?.label).toBe("12 người bán chờ duyệt");
  });
  it("API lỗi, hết phiên hoặc không đếm được thì ẩn", () => {
    expect(pendingBadge({ kind: "unavailable" })).toBeNull();
    expect(pendingBadge({ kind: "unauthorized" })).toBeNull();
    expect(pendingBadge(page(null))).toBeNull();
  });
});

describe("loadPendingBadge", () => {
  it("OWNER: lấy số người bán approved=false từ API", async () => {
    const fetcher = stubApi(200, 3);
    expect((await loadPendingBadge(request, "OWNER"))?.label).toBe("3 người bán chờ duyệt");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("approved=false");
  });
  it("OWNER, API lỗi: trả null, không ném lỗi", async () => {
    stubApi(500);
    expect(await loadPendingBadge(request, "OWNER")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("mạng");
      }),
    );
    expect(await loadPendingBadge(request, "OWNER")).toBeNull();
  });
  it("WORKSHOP và chưa rõ vai: không thấy, không gọi API", async () => {
    const fetcher = stubApi(200, 3);
    expect(await loadPendingBadge(request, "WORKSHOP")).toBeNull();
    expect(await loadPendingBadge(request, undefined)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
