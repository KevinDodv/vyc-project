/** Hàm dựng DOM nhỏ cho màn phiếu nhập. Chữ luôn đi qua `textContent`, không dùng innerHTML. */

type Props = {
  class?: string;
  text?: string;
  /** Thuộc tính HTML; giá trị false hoặc undefined thì bỏ. */
  attrs?: Record<string, string | number | boolean | undefined>;
  onClick?: (event: Event) => void;
};

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Array<Node | null | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = props.text;
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    if (value === false || value === undefined) continue;
    node.setAttribute(name, value === true ? "" : String(value));
  }
  if (props.onClick) node.addEventListener("click", props.onClick);
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

export function button(
  label: string,
  props: Props,
  ...children: Array<Node | null | false>
): HTMLButtonElement {
  const node = el("button", { ...props, attrs: { type: "button", ...props.attrs } }, ...children);
  if (label) node.prepend(label);
  return node;
}

/** Nút chọn một trong nhiều (người bán, đồi, hạng…): đang chọn thì tô nâu như mockup. */
export function choiceClass(selected: boolean, extra = ""): string {
  const tone = selected ? "btn-secondary" : "btn-outline border-base-300";
  return `btn h-auto flex-col gap-1 py-3 ${tone} ${extra}`.trim();
}

/** Một bước của phiếu: thẻ trắng có số thứ tự và tiêu đề. */
export function step(number: number, title: string, hook: string) {
  const badge = el("span", {
    class: "badge badge-secondary badge-lg font-bold",
    text: String(number),
  });
  const heading = el("span", { text: title });
  const body = el("div", { class: "flex flex-col gap-3" });
  const root = el(
    "section",
    {
      class: "card border border-base-300 bg-base-100",
      attrs: { [`data-step-${hook}`]: true },
    },
    el(
      "div",
      { class: "card-body gap-3 p-5" },
      el("h2", { class: "flex items-center gap-2 text-lg font-bold" }, badge, heading),
      body,
    ),
  );
  return { root, body, heading, badge };
}

/** Hiện hoặc ẩn một ô thông báo theo chữ. */
export function setMessage(box: HTMLElement, message: string | null): void {
  box.textContent = message ?? "";
  box.hidden = !message;
}
