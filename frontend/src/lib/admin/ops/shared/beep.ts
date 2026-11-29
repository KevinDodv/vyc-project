/** Âm phản hồi khi quét (TK mục 11): bíp ngắn khi đúng, bíp dài khi sai. Chỉ chạy ở trình duyệt.
 *  Trình duyệt chỉ cho phát tiếng sau khi người dùng đã bấm hoặc gõ trên trang (máy quét tính là gõ).
 *  Không có Web Audio hoặc bị chặn thì im lặng, không ném lỗi: luôn phải có cả báo bằng chữ trên màn. */

type Tone = { frequency: number; seconds: number; type: OscillatorType };

export const OK_TONE: Tone = { frequency: 1200, seconds: 0.12, type: "sine" };
export const ERROR_TONE: Tone = { frequency: 220, seconds: 0.6, type: "square" };

const VOLUME = 0.2;

let shared: AudioContext | null = null;

function play(tone: Tone): boolean {
  try {
    if (typeof AudioContext === "undefined") return false;
    shared ??= new AudioContext();
    if (shared.state === "suspended") void shared.resume().catch(() => {});
    const oscillator = shared.createOscillator();
    const gain = shared.createGain();
    oscillator.type = tone.type;
    oscillator.frequency.value = tone.frequency;
    gain.gain.value = VOLUME;
    oscillator.connect(gain);
    gain.connect(shared.destination);
    oscillator.start(shared.currentTime);
    oscillator.stop(shared.currentTime + tone.seconds);
    return true;
  } catch {
    return false;
  }
}

/** Trả `false` khi không phát được. */
export function beepOk(): boolean {
  return play(OK_TONE);
}

export function beepError(): boolean {
  return play(ERROR_TONE);
}
