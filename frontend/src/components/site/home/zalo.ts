import { withUtm } from "../../../lib/buy";

/** Số trong nước (0…) hoặc quốc tế (+84…, 84…), sau khi bỏ dấu cách, chấm, gạch, ngoặc. */
const VN_PHONE = /^(?:\+?84|0)(\d{9,10})$/;

/** Link chat Zalo dựng từ số điện thoại. null khi số còn là chữ giữ chỗ hoặc không phải số VN,
 *  để trang không in link hỏng. */
export function zaloHref(phone: string): string | null {
  const match = VN_PHONE.exec(phone.replace(/[\s.()-]/g, ""));
  return match ? withUtm(`https://zalo.me/0${match[1]}`) : null;
}
