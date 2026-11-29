// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../../scripts/admin/api";
import {
  bindProductImages,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  type UploadedImage,
} from "./product-images";

// Khung tối thiểu giống `_ProductForm.astro` (fieldset data-field="images").
const FORM_HTML = `
<form>
  <fieldset data-field="images">
    <ul data-images data-initial-images="[]"></ul>
    <p data-images-empty>Chưa có ảnh.</p>
    <template data-image-template>
      <li data-image-row>
        <img alt="" data-image-thumb />
        <label>
          <span><span data-image-title>Mô tả ảnh (alt)</span></span>
          <input data-image-alt aria-required="true" />
        </label>
        <div>
          <button type="button" data-image-up>↑</button>
          <button type="button" data-image-down>↓</button>
          <button type="button" data-image-remove>Gỡ ảnh</button>
        </div>
      </li>
    </template>
    <input type="file" data-image-file />
    <p data-image-upload-status></p>
    <p data-image-upload-error hidden></p>
    <p data-error-for="images" hidden>Lỗi ảnh</p>
  </fieldset>
  <button type="submit" data-action="save">Lưu</button>
</form>`;

const uploaded = (key: string): UploadedImage => ({
  url: `/media/img/${key}-960.webp`,
  key,
  w: 960,
  h: 720,
  widths: [480, 960],
});

function mountForm(initialImages: unknown[] = []): HTMLFormElement {
  document.body.innerHTML = FORM_HTML;
  const form = document.querySelector("form") as HTMLFormElement;
  const list = form.querySelector<HTMLElement>("[data-images]");
  if (list) list.dataset.initialImages = JSON.stringify(initialImages);
  return form;
}

function rowsOf(form: HTMLFormElement): HTMLElement[] {
  return Array.from(form.querySelectorAll<HTMLElement>("[data-image-row]"));
}

function keysOf(form: HTMLFormElement): string[] {
  return rowsOf(form).map((row) => JSON.parse(row.dataset.image ?? "{}").key as string);
}

function clickRow(row: HTMLElement, selector: string): void {
  row.querySelector<HTMLButtonElement>(selector)?.click();
}

/** Gắn file vào ô chọn file rồi phát sự kiện change như trình duyệt. */
function chooseFiles(form: HTMLFormElement, files: File[]): HTMLInputElement {
  const input = form.querySelector<HTMLInputElement>("input[data-image-file]") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
  return input;
}

function fakeFile(name: string, type = "image/jpeg"): File {
  return new File(["x"], name, { type });
}

/** Thay size thật của File (không cần cấp phát 10 MB trong bộ nhớ). */
function bigFile(name: string, size: number): File {
  const file = fakeFile(name, "image/png");
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function saveButton(form: HTMLFormElement): HTMLButtonElement {
  return form.querySelector<HTMLButtonElement>('button[data-action="save"]') as HTMLButtonElement;
}

function errorText(form: HTMLFormElement): string {
  const box = form.querySelector<HTMLElement>("[data-image-upload-error]") as HTMLElement;
  return box.hidden ? "" : (box.textContent ?? "");
}

describe("bindProductImages (DOM)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("dựng sẵn các dòng từ danh sách ban đầu và đánh số đúng thứ tự", () => {
    const form = mountForm([
      { ...uploaded("a"), alt: "Ảnh a" },
      { ...uploaded("b"), alt: "Ảnh b" },
    ]);
    bindProductImages(form, vi.fn());
    const rows = rowsOf(form);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.querySelector("[data-image-title]")?.textContent).toBe("Mô tả ảnh 1 (alt)");
    expect(rows[1]?.querySelector<HTMLInputElement>("input[data-image-alt]")?.value).toBe("Ảnh b");
    expect(rows[1]?.querySelector("[data-image-remove]")?.getAttribute("aria-label")).toBe(
      "Gỡ ảnh 2",
    );
    expect((form.querySelector("[data-images-empty]") as HTMLElement).hidden).toBe(true);
  });

  it("thêm ảnh: tải lên xong dòng mới nằm cuối, alt trống, ô tải được bật lại", async () => {
    const form = mountForm([{ ...uploaded("a"), alt: "Ảnh a" }]);
    const upload = vi.fn(async () => uploaded("b"));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("b.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).toHaveBeenCalledTimes(1);
    expect(keysOf(form)).toEqual(["a", "b"]);
    const added = rowsOf(form)[1] as HTMLElement;
    expect(added.querySelector<HTMLInputElement>("input[data-image-alt]")?.value).toBe("");
    expect(form.querySelector("[data-image-upload-status]")?.textContent).toContain("Nhập mô tả");
  });

  it("gỡ ảnh: dòng bị xoá, các số còn lại được đánh lại", () => {
    const form = mountForm(["a", "b", "c"].map((k) => ({ ...uploaded(k), alt: k })));
    bindProductImages(form, vi.fn());
    clickRow(rowsOf(form)[1] as HTMLElement, "[data-image-remove]");

    expect(keysOf(form)).toEqual(["a", "c"]);
    expect(rowsOf(form)[1]?.querySelector("[data-image-title]")?.textContent).toBe(
      "Mô tả ảnh 2 (alt)",
    );
  });

  it("gỡ hết ảnh thì hiện lại dòng «Chưa có ảnh»", () => {
    const form = mountForm([{ ...uploaded("a"), alt: "a" }]);
    bindProductImages(form, vi.fn());
    clickRow(rowsOf(form)[0] as HTMLElement, "[data-image-remove]");
    expect(rowsOf(form)).toHaveLength(0);
    expect((form.querySelector("[data-images-empty]") as HTMLElement).hidden).toBe(false);
  });

  it("đổi thứ tự bằng ↑/↓ và khoá nút ở đầu, cuối", () => {
    const form = mountForm(["a", "b", "c"].map((k) => ({ ...uploaded(k), alt: k })));
    bindProductImages(form, vi.fn());

    clickRow(rowsOf(form)[2] as HTMLElement, "[data-image-up]");
    expect(keysOf(form)).toEqual(["a", "c", "b"]);

    clickRow(rowsOf(form)[0] as HTMLElement, "[data-image-down]");
    expect(keysOf(form)).toEqual(["c", "a", "b"]);

    const rows = rowsOf(form);
    expect(rows[0]?.querySelector<HTMLButtonElement>("[data-image-up]")?.disabled).toBe(true);
    expect(rows[0]?.querySelector<HTMLButtonElement>("[data-image-down]")?.disabled).toBe(false);
    expect(rows[2]?.querySelector<HTMLButtonElement>("[data-image-up]")?.disabled).toBe(false);
    expect(rows[2]?.querySelector<HTMLButtonElement>("[data-image-down]")?.disabled).toBe(true);
    expect(rows[0]?.querySelector("[data-image-up]")?.getAttribute("aria-label")).toBe(
      "Chuyển ảnh 1 lên",
    );
    expect(rows[2]?.querySelector("[data-image-down]")?.getAttribute("aria-label")).toBe(
      "Chuyển ảnh 3 xuống",
    );
  });

  it("khoá «Lưu» và ô chọn file trong lúc tải, mở lại khi xong", async () => {
    const form = mountForm();
    const save = saveButton(form);
    let finish: ((image: UploadedImage) => void) | undefined;
    const upload = vi.fn(
      () =>
        new Promise<UploadedImage>((resolve) => {
          finish = resolve;
        }),
    );
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("a.jpg")]);
    await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(input.disabled).toBe(true);
    expect(save.disabled).toBe(true);
    expect(form.querySelector("[data-image-upload-status]")?.textContent).toBe("Đang tải ảnh 1/1…");

    finish?.(uploaded("a"));
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(save.disabled).toBe(false);
    expect(keysOf(form)).toEqual(["a"]);
  });

  it("mở lại nút khi tải lỗi, không để «Lưu» bị khoá mãi", async () => {
    const form = mountForm();
    const save = saveButton(form);
    const upload = vi.fn(async () => {
      throw new ApiRequestError(400, "IMAGE_INVALID", "File đã hỏng");
    });
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("a.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(save.disabled).toBe(false);
    expect(errorText(form)).toBe("a.jpg: File đã hỏng");
  });

  it("sai loại file: báo đúng câu tiếng Việt kèm tên file, không gọi upload", async () => {
    const form = mountForm();
    const upload = vi.fn(async () => uploaded("x"));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("tai-lieu.pdf", "application/pdf")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).not.toHaveBeenCalled();
    expect(errorText(form)).toBe("tai-lieu.pdf: Chỉ nhận ảnh JPEG, PNG hoặc WebP");
    expect((form.querySelector("[data-image-upload-error]") as HTMLElement).hidden).toBe(false);
  });

  it("quá 10 MB: báo đúng câu kèm tên file, không gọi upload", async () => {
    const form = mountForm();
    const upload = vi.fn(async () => uploaded("x"));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [bigFile("to.png", MAX_IMAGE_BYTES + 1)]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).not.toHaveBeenCalled();
    expect(errorText(form)).toBe("to.png: Ảnh quá 10 MB, hãy giảm dung lượng rồi tải lại");
  });

  it("trình duyệt trả 413 từ proxy thì báo lỗi dung lượng", async () => {
    const form = mountForm();
    bindProductImages(
      form,
      vi.fn(async () => {
        throw new ApiRequestError(413, "HTTP_413", "Request Entity Too Large");
      }),
    );
    const input = chooseFiles(form, [fakeFile("a.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(errorText(form)).toContain("a.jpg: Ảnh quá 10 MB");
  });

  it("chạm giới hạn 20 ảnh: ảnh thứ 21 không gọi upload và báo đúng câu", async () => {
    const full = Array.from({ length: MAX_IMAGES }, (_, i) => ({
      ...uploaded(`k${i}`),
      alt: `k${i}`,
    }));
    const form = mountForm(full);
    const upload = vi.fn(async () => uploaded("moi"));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("moi.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).not.toHaveBeenCalled();
    expect(rowsOf(form)).toHaveLength(MAX_IMAGES);
    expect(errorText(form)).toBe(
      `moi.jpg: Mỗi sản phẩm tối đa ${MAX_IMAGES} ảnh, hãy gỡ bớt rồi tải thêm`,
    );
  });

  it("chạm giới hạn giữa lượt tải nhiều file: file vượt bị báo, file trong giới hạn được thêm", async () => {
    const form = mountForm(
      Array.from({ length: MAX_IMAGES - 1 }, (_, i) => ({ ...uploaded(`k${i}`), alt: `k${i}` })),
    );
    const upload = vi.fn(async (file: File) => uploaded(file.name));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("p.jpg"), fakeFile("q.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).toHaveBeenCalledTimes(1);
    expect(rowsOf(form)).toHaveLength(MAX_IMAGES);
    expect(errorText(form)).toContain("q.jpg: Mỗi sản phẩm tối đa");
  });

  it("trùng key: ảnh đã có không được thêm lần hai và báo lỗi", async () => {
    const form = mountForm([{ ...uploaded("a"), alt: "Ảnh a" }]);
    const upload = vi.fn(async () => uploaded("a"));
    bindProductImages(form, upload);

    const input = chooseFiles(form, [fakeFile("a-copy.jpg")]);
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    expect(upload).toHaveBeenCalledTimes(1);
    expect(keysOf(form)).toEqual(["a"]);
    expect(errorText(form)).toBe("a-copy.jpg: Ảnh này đã có trong danh sách");
  });

  it("gỡ ảnh xoá lỗi ảnh cũ (data-error-for=images)", () => {
    const form = mountForm([{ ...uploaded("a"), alt: "a" }]);
    bindProductImages(form, vi.fn());
    const slot = form.querySelector<HTMLElement>('[data-error-for="images"]') as HTMLElement;
    slot.hidden = false;
    clickRow(rowsOf(form)[0] as HTMLElement, "[data-image-remove]");
    expect(slot.hidden).toBe(true);
  });
});
