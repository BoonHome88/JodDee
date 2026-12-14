/**
 * Pure text → fields parser for Thai bank transfer slips (KBank, SCB, Krungthai, BBL,
 * Krungsri, TTB, GSB, PromptPay, English layouts). No DOM, easy to unit test.
 *
 * OCR text is noisy, so everything here is lenient and the UI always lets the user correct it.
 */

export type SlipParse = {
  amount: number | null;
  /** YYYY-MM-DD, never in the future */
  date: string | null;
  recipient: string;
  memo: string;
  /** full = amount+date+name, amount = only the amount was found, none = nothing usable */
  level: "full" | "amount" | "none";
};

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const TH = "\\u0E00-\\u0E7F";

/** Removes the spaces Thai OCR sometimes puts between letters. Used only for matching labels/months, never for values. */
const squash = (l: string) => l.replace(new RegExp(`(?<=[${TH}.])\\s+(?=[${TH}.])`, "g"), "");

/** Normalise OCR output: Thai digits, nikhahit+sara-aa, broken numbers ("3 .200.00"), repeated spaces. Real spaces are kept. */
export function normalizeText(raw: string): string[] {
  return raw
    .replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)))
    .replace(/\u0E4D\u0E32/g, "\u0E33")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) =>
      l
        .replace(/(\d)[ \t]+(?=[.,]\d)/g, "$1") // "3 .200.00" -> "3.200.00"
        .replace(/(\d[.,])[ \t]+(?=\d)/g, "$1") // "1, 850.00"  -> "1,850.00"
        .replace(/(?<![\d.,])(\d{1,3})[.,](\d{3})[.,](\d{2})(?!\d)/g, "$1,$2.$3") // "3.200.00" -> "3,200.00"
        .replace(/[ \t]+/g, " ")
        .trim())
    .filter(Boolean);
}

/** If `re` (whose group 1 is the remainder) matches the squashed line, return the remainder taken from the ORIGINAL line. */
function afterLabel(line: string, re: RegExp): string | null {
  const sq = squash(line);
  const m = sq.match(re);
  if (!m) return null;
  const labelLen = m[0].length - (m[1] ?? "").length;
  const nonSpace = sq.slice(0, labelLen).replace(/\s/g, "").length;
  let seen = 0, i = 0;
  while (i < line.length && seen < nonSpace) { if (!/\s/.test(line[i])) seen++; i++; }
  return line.slice(i).replace(/^[\s:：]+/, "").trim();
}

// ---- amount -------------------------------------------------------------------------------

const MONEY = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{1,9})[.,](\d{2})(?![\d])/g;
const AMOUNT_LABEL = /จ.{0,2}นวน|ยอด|amount|total|THB|บาท|baht/i;
const NOT_AMOUNT = /ค่าธรรมเนียม|ค่าบริการ|fee|charge|vat|ภาษี|คงเหลือ|balance|ยอดเงินในบัญชี|ref|เลขที่|รหัส/i;

function toNumber(intPart: string, dec: string) {
  return Number(intPart.replace(/,/g, "") + "." + dec);
}

export function findAmount(lines: string[]): number | null {
  type Cand = { value: number; score: number; order: number };
  const cands: Cand[] = [];
  let order = 0;
  lines.forEach((line, i) => {
    const sq = squash(line);
    const prev = squash(lines[i - 1] || "");
    const labelHere = AMOUNT_LABEL.test(sq);
    const labelPrev = AMOUNT_LABEL.test(prev) && !NOT_AMOUNT.test(prev);
    const bad = NOT_AMOUNT.test(sq);
    for (const m of line.matchAll(MONEY)) {
      const value = toNumber(m[1], m[2]);
      if (!(value > 0 && value < 100_000_000)) continue;
      let score = 0;
      if (labelHere) score += 3;
      if (labelPrev) score += 2;
      if (/บาท|THB|baht/i.test(sq)) score += 1;
      if (bad && !/จ.{0,2}นวน/.test(sq)) score -= 6;
      cands.push({ value, score, order: order++ });
    }
    // "1,250 บาท" with the decimals lost by OCR
    if (!bad) {
      for (const m of line.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{2,9})\s*(?:บาท|THB|baht)/gi)) {
        const value = Number(m[1].replace(/,/g, ""));
        if (value > 0 && value < 100_000_000) cands.push({ value, score: 2, order: order++ });
      }
    }
  });
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score || a.order - b.order);
  return cands[0].score < -1 ? null : cands[0].value;
}

// ---- date ---------------------------------------------------------------------------------

const MONTHS: [RegExp, number][] = [
  [/^(ม\.?ค\.?|มกราคม|jan(uary)?)$/i, 1], [/^(ก\.?พ\.?|กุมภาพันธ์|feb(ruary)?)$/i, 2],
  [/^(มี\.?ค\.?|มีนาคม|mar(ch)?)$/i, 3], [/^(เม\.?ย\.?|เมษายน|apr(il)?)$/i, 4],
  [/^(พ\.?ค\.?|พฤษภาคม|may)$/i, 5], [/^(มิ\.?ย\.?|มิถุนายน|jun(e)?)$/i, 6],
  [/^(ก\.?ค\.?|กรกฎาคม|jul(y)?)$/i, 7], [/^(ส\.?ค\.?|สิงหาคม|aug(ust)?)$/i, 8],
  [/^(ก\.?ย\.?|กันยายน|sep(t(ember)?)?)$/i, 9], [/^(ต\.?ค\.?|ตุลาคม|oct(ober)?)$/i, 10],
  [/^(พ\.?ย\.?|พฤศจิกายน|nov(ember)?)$/i, 11], [/^(ธ\.?ค\.?|ธันวาคม|dec(ember)?)$/i, 12],
];
const MONTH_WORD = `[${TH}.]{2,12}|[A-Za-z]{3,9}`;

const pad = (n: number) => String(n).padStart(2, "0");

function monthFromWord(w: string): number | null {
  for (const [re, n] of MONTHS) if (re.test(w.replace(/\s/g, ""))) return n;
  return null;
}

/** 2569 → 2026; 69 → 2026 (Buddhist) ; 26 → 2026 (Gregorian) — whichever is a valid, non-future date nearest to today. */
function resolveYear(y: number, month: number, day: number, now: Date): number | null {
  const options = y >= 2400 ? [y - 543] : y >= 1900 ? [y] : y < 100 ? [2000 + y, 1957 + y] : [];
  const limit = now.getTime() + 36 * 3600 * 1000; // one day of slack for time zones
  const ok = options.filter((yy) => {
    const d = new Date(yy, month - 1, day);
    return d.getMonth() === month - 1 && d.getDate() === day && d.getTime() <= limit && now.getFullYear() - yy <= 5;
  });
  return ok.length ? ok.sort((a, b) => Math.abs(now.getFullYear() - a) - Math.abs(now.getFullYear() - b))[0] : null;
}

export function findDate(lines: string[], now: Date = new Date()): string | null {
  const textual = new RegExp(`(?<!\\d)(\\d{1,2})\\s*[ ./-]?\\s*(${MONTH_WORD})\\s*[ ./-]?\\s*(\\d{4}|\\d{2})(?!\\d)`);
  const numeric = /(?<!\d)(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})(?!\d)/;
  for (const original of lines) {
    const line = squash(original);
    const t = line.match(textual);
    if (t) {
      const month = monthFromWord(t[2]);
      if (month) {
        const y = resolveYear(Number(t[3]), month, Number(t[1]), now);
        if (y) return `${y}-${pad(month)}-${pad(Number(t[1]))}`;
      }
    }
    const n = line.match(numeric);
    if (n) {
      const day = Number(n[1]), month = Number(n[2]);
      if (month >= 1 && month <= 12) {
        const y = resolveYear(Number(n[3]), month, day, now);
        if (y) return `${y}-${pad(month)}-${pad(day)}`;
      }
    }
  }
  return null;
}

// ---- recipient & memo ----------------------------------------------------------------------

const RECIPIENT_LABEL = /^(?:ไปยัง|ผู้รับเงิน|ผู้รับ|ถึง|รับเงินโดย|ชื่อผู้รับ|ชำระให้|ชำระเงินให้|ร้านค้า|ชื่อร้านค้า|ผู้ขาย|to|beneficiary|merchant|payee)(?![A-Za-z0-9])\s*[:：]?\s*(.*)$/i;
const MEMO_LABEL = /^(?:บันทึกช่วยจำ|บันทึก|หมายเหตุ|memo|note|remark)(?![A-Za-z0-9])\s*[:：]?\s*(.*)$/i;
const FROM_LABEL = /^(?:จาก|from|ผู้โอน|ชื่อผู้โอน)(?![A-Za-z0-9])/i;
const BANK_OR_ACCOUNT = /ธนาคาร|bank|พร้อมเพย์|promptpay|[xX*]{2,}|\d{3}-\d-|\d{3,}-\d{2,}|^\d[\d\s-]{6,}$|^(?:กสิกรไทย|ไทยพาณิชย์|กรุงเทพ|กรุงไทย|กรุงศรี|ทหารไทยธนชาต|ออมสิน|ttb|scb|kbank|ktb|bbl|bay|gsb)/i;
const TITLE = /^(?:นางสาว|น\.ส\.|นาย|นาง|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i;
const STOP = /^(?:จ.{0,2}นวน|ค่าธรรมเนียม|เลขที่|รหัส|ref|amount|fee|บันทึก|หมายเหตุ|memo|note|วันที่|date)/i;

function cleanName(s: string): string {
  return s.replace(/[|_[\]{}<>]/g, " ").replace(/\s+/g, " ").replace(TITLE, "").trim();
}

export function findRecipientAndMemo(lines: string[]): { recipient: string; memo: string } {
  let recipient = "";
  let memo = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const mm = afterLabel(line, MEMO_LABEL);
    if (mm !== null && !memo) {
      const v = (mm || lines[i + 1] || "").trim();
      if (v && !STOP.test(v) && !/^\d[\d,.\s]*$/.test(v)) memo = v;
      continue;
    }
    const rm = afterLabel(line, RECIPIENT_LABEL);
    if (rm !== null && !recipient) {
      const pick = [rm, lines[i + 1], lines[i + 2]].filter((x): x is string => Boolean(x && x.trim()));
      for (const cand of pick) {
        const sc = squash(cand);
        if (FROM_LABEL.test(sc) || STOP.test(sc) || BANK_OR_ACCOUNT.test(sc)) continue;
        const name = cleanName(cand);
        if (name.length >= 2) { recipient = name; break; }
      }
    }
  }
  return { recipient: recipient.slice(0, 80), memo: memo.slice(0, 100) };
}

// ---- entry point -----------------------------------------------------------------------------

export function parseSlip(raw: string, now: Date = new Date()): SlipParse {
  const lines = normalizeText(raw);
  const amount = findAmount(lines);
  const date = findDate(lines, now);
  const { recipient, memo } = findRecipientAndMemo(lines);
  const level: SlipParse["level"] = amount == null ? "none" : recipient || memo ? "full" : "amount";
  return { amount, date, recipient, memo, level };
}

/** Title shown in the form: the memo if there is one, otherwise "transfer to <name>". */
export function suggestTitle(p: SlipParse, transferTo: string): string {
  if (p.memo) return p.memo;
  if (p.recipient) return `${transferTo} ${p.recipient}`;
  return "";
}
