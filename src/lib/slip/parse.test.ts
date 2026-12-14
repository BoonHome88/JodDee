import { describe, expect, it } from "vitest";
import { findAmount, findDate, normalizeText, parseSlip } from "./parse";
import { guessCategory } from "./categorize";
import type { Category } from "../../types";

const NOW = new Date(2026, 11, 14, 12, 0); // 14 Dec 2026

describe("parseSlip", () => {
  it("KBank style slip with memo (Thai OCR inserts spaces between letters)", () => {
    const text = `โอน เงิน สำเร็จ
13 ธ.ค. 69 14:32 น.
จาก นาย สมชาย ใจดี
ธ. กสิกรไทย xxx-x-x1234-x
ไป ยัง บจก. การ ไฟฟ้า นคร หลวง
ธนาคารกรุงไทย xxx-x-x5678-x
จำนวน เงิน 1,850.00 บาท
ค่า ธรรมเนียม 0.00 บาท
เลขที่ รายการ 016347143221CPP01234
บันทึก ช่วย จำ ค่าไฟ เดือน ธันวา`;
    const r = parseSlip(text, NOW);
    expect(r.amount).toBe(1850);
    expect(r.date).toBe("2026-12-13");
    expect(r.recipient.replace(/\s/g, "")).toContain("การไฟฟ้านครหลวง");
    expect(r.memo.replace(/\s/g, "")).toBe("ค่าไฟเดือนธันวา");
    expect(r.level).toBe("full");
  });

  it("SCB style with Buddhist 4-digit year and amount on its own line", () => {
    const text = `โอนเงินสำเร็จ
13 ธ.ค. 2569 - 09:15
จากนายสมชาย ใจดี
ไปยัง
น.ส. สมหญิง รักดี
กสิกรไทย xxx-x-xx567-x
จำนวนเงิน
3,200.00 บาท
ค่าธรรมเนียม 0.00 บาท`;
    const r = parseSlip(text, NOW);
    expect(r.amount).toBe(3200);
    expect(r.date).toBe("2026-12-13");
    expect(r.recipient).toBe("สมหญิง รักดี");
    expect(r.level).toBe("full");
  });

  it("English slip", () => {
    const r = parseSlip(`Transfer successful\n12 Dec 2026 10:20\nFrom Mr. John Smith\nTo: Ms. Anna Lee\nAmount 1,250.50 THB\nFee 0.00 THB\nMemo: lunch`, NOW);
    expect(r.amount).toBe(1250.5);
    expect(r.date).toBe("2026-12-12");
    expect(r.recipient).toBe("Anna Lee");
    expect(r.memo).toBe("lunch");
  });

  it("amount only → level amount, user supplies the name", () => {
    const r = parseSlip(`ทำรายการสำเร็จ\nจำนวนเงิน 640.00 THB\nค่าธรรมเนียม 0.00`, NOW);
    expect(r.amount).toBe(640);
    expect(r.recipient).toBe("");
    expect(r.level).toBe("amount");
  });

  it("never picks the fee or the balance as the amount", () => {
    expect(findAmount(normalizeText("ค่าธรรมเนียม 25.00 บาท\nคงเหลือ 98,000.00 บาท\nจำนวนเงิน 500.00 บาท"))).toBe(500);
    expect(findAmount(normalizeText("ค่าธรรมเนียม 25.00 บาท"))).toBeNull();
  });

  it("keeps the real spaces in names and merges numbers broken by OCR", () => {
    const r = parseSlip("ไปยัง น.ส. สมหญิง รักดี\n3 .200.00 บาท\nค่าธรรมเนียม 0.00 บาท", NOW);
    expect(r.recipient).toBe("สมหญิง รักดี");
    expect(r.amount).toBe(3200);
  });

  it("amount whose decimals were lost by OCR", () => {
    expect(findAmount(normalizeText("จำนวนเงิน 1,250 บาท"))).toBe(1250);
  });

  it("Thai digits are converted", () => {
    expect(findAmount(normalizeText("จำนวนเงิน ๑,๒๕๐.๐๐ บาท"))).toBe(1250);
  });

  it("garbage → none", () => {
    const r = parseSlip("ฟ หก ดเ asdf ;;; 12", NOW);
    expect(r.amount).toBeNull();
    expect(r.level).toBe("none");
  });

  it("does not take account numbers as money", () => {
    const r = parseSlip("xxx-x-x1234-x\n0123456789\nจำนวนเงิน 99.00 บาท", NOW);
    expect(r.amount).toBe(99);
  });
});

describe("findDate", () => {
  it("2-digit Buddhist year, numeric format and future dates", () => {
    expect(findDate(["13/12/69"], NOW)).toBe("2026-12-13");
    expect(findDate(["13/12/2026"], NOW)).toBe("2026-12-13");
    expect(findDate(["13-12-26"], NOW)).toBe("2026-12-13");
    expect(findDate(["25 ธ.ค. 69"], NOW)).toBeNull(); // future
  });
  it("full Thai month name", () => {
    expect(findDate(["5 พฤศจิกายน 2569"], NOW)).toBe("2026-11-05");
  });
});

describe("guessCategory", () => {
  const cat = (id: string, icon: string, type: "income" | "expense" = "expense") => ({ id, icon, type } as Category);
  const cats = [cat("food", "utensils"), cat("car", "car"), cat("home", "house"), cat("shop", "shopping-bag"), cat("sal", "briefcase", "income")];
  it("maps keywords to category icons", () => {
    expect(guessCategory("โอนให้ การไฟฟ้านครหลวง", cats)).toBe("home");
    expect(guessCategory("ค่าน้ำมัน ปตท", cats)).toBe("car");
    expect(guessCategory("ร้านอาหาร ข้าวมันไก่", cats)).toBe("food");
    expect(guessCategory("Shopee", cats)).toBe("shop");
  });
  it("returns empty when unsure", () => {
    expect(guessCategory("สมหญิง รักดี", cats)).toBe("");
    expect(guessCategory("", cats)).toBe("");
  });
});
