// Dải trượt sản phẩm ở trang chủ. Vùng cuộn là CSS scroll-snap nên tắt JS vẫn cuộn tay được; đoạn
// này chỉ thêm nút trước/sau và phím mũi tên. Chạy trên trình duyệt qua <script> của Featured.astro.

/** Sai số khi so vị trí cuộn: đệm ngang của vùng cuộn và số lẻ lúc zoom. */
const EDGE = 2;

export interface ScrollMetrics {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

/** `scrollable` false: đủ chỗ, ẩn hai nút. `atStart`/`atEnd`: khóa nút ở đầu tương ứng. */
export function carouselState({ scrollLeft, scrollWidth, clientWidth }: ScrollMetrics) {
  const max = scrollWidth - clientWidth;
  return {
    scrollable: max > EDGE,
    atStart: scrollLeft <= EDGE,
    atEnd: scrollLeft >= max - EDGE,
  };
}

/** Mỗi lần bấm cuộn gần một khung; scroll-snap tự canh vào mép thẻ. */
export function scrollStep(clientWidth: number, direction: -1 | 1): number {
  return direction * clientWidth * 0.9;
}

/** Chiều cuộn của một phím; 0: để trình duyệt xử lý (gồm Alt+mũi tên là lùi/tới trang). */
export function keyDirection(
  e: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">,
): -1 | 0 | 1 {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return 0;
  if (e.key === "ArrowLeft") return -1;
  if (e.key === "ArrowRight") return 1;
  return 0;
}

/** Gắn nút và phím cho mọi `[data-carousel]` trong `root`. */
export function initCarousels(root: ParentNode = document): void {
  for (const carousel of root.querySelectorAll<HTMLElement>("[data-carousel]")) {
    const track = carousel.querySelector<HTMLElement>("[data-track]");
    const prev = carousel.querySelector<HTMLButtonElement>("[data-prev]");
    const next = carousel.querySelector<HTMLButtonElement>("[data-next]");
    if (!track || !prev || !next) continue;

    const scroll = (direction: -1 | 1) =>
      track.scrollBy({ left: scrollStep(track.clientWidth, direction) });
    const update = () => {
      const { scrollable, atStart, atEnd } = carouselState(track);
      // Nút đang giữ focus mà sắp ẩn hoặc khóa thì chuyển focus về dải, không để rơi về <body>.
      const losing =
        (document.activeElement === prev && (atStart || !scrollable)) ||
        (document.activeElement === next && (atEnd || !scrollable));
      if (losing) track.focus({ preventScroll: true });
      prev.hidden = !scrollable;
      next.hidden = !scrollable;
      prev.disabled = atStart;
      next.disabled = atEnd;
    };

    prev.addEventListener("click", () => scroll(-1));
    next.addEventListener("click", () => scroll(1));
    track.addEventListener("keydown", (e) => {
      const direction = keyDirection(e);
      if (!direction) return;
      e.preventDefault();
      scroll(direction);
    });
    track.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    // Thanh cuộn chỉ ẩn khi đã có nút (biến thể data-ready ở Featured.astro).
    track.dataset.ready = "";
    update();
  }
}
