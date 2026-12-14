import type { Category } from "../../types";

/** Keyword groups → the category icon they belong to (icons are stable, names are user-editable). */
const RULES: { icon: string; re: RegExp }[] = [
  { icon: "house", re: /ไฟฟ้า|การไฟฟ้า|\bmea\b|\bpea\b|ประปา|\bmwa\b|\bpwa\b|ค่าน้ำ(?!มัน)|ค่าไฟ|อินเทอร์เน็ต|อินเตอร์เน็ต|internet|\bais\b|\btrue\b|dtac|3bb|\bnt\b|ค่าเช่า|ค่าห้อง|คอนโด|นิติบุคคล|ส่วนกลาง|ผ่อนบ้าน|สินเชื่อบ้าน|แก๊ส|ค่าโทรศัพท์|เน็ต|\brent\b|electric|water bill/i },
  { icon: "car", re: /น้ำมัน|ปตท|\bptt\b|shell|เชลล์|บางจาก|bangchak|esso|เอสโซ่|caltex|คาลเท็กซ์|ทางด่วน|easy ?pass|m-?pass|\bgrab\b|bolt|taxi|แท็กซี่|\bbts\b|\bmrt\b|รถไฟ|รถเมล์|ค่ารถ|จอดรถ|parking|วินมอเตอร์ไซค์|ตั๋ว|airasia|nok ?air|สายการบิน|ซ่อมรถ|ประกันรถ|พ\.ร\.บ|เดินทาง|fuel|gas station/i },
  { icon: "heart-pulse", re: /โรงพยาบาล|\bรพ\.|hospital|คลินิก|clinic|ร้านยา|pharmacy|วัตสัน|watsons|\bboots\b|หมอ|ทันตก|ฟัน|ประกันสุขภาพ|แล็บ|ตรวจสุขภาพ|ฟิตเนส|fitness|\bgym\b|วิตามิน|ยา\b/i },
  { icon: "users", re: /ค่าเทอม|โรงเรียน|school|ค่าเรียน|เรียนพิเศษ|เด็ก|ลูก|นมผง|ผ้าอ้อม|สัตว์|\bpet\b|อาหารสัตว์|ให้พ่อ|ให้แม่|ค่าขนม|คุณพ่อ|คุณแม่|ให้ย่า|ให้ยาย|ครอบครัว/i },
  { icon: "clapperboard", re: /netflix|disney|youtube|spotify|หนัง|\bmajor\b|\bsf cinema|เกม|steam|playstation|nintendo|คอนเสิร์ต|concert|คาราโอเกะ|karaoke|ท่องเที่ยว|โรงแรม|hotel|agoda|booking|ที่พัก|รีสอร์ท|resort|บันเทิง/i },
  { icon: "shopping-bag", re: /shopee|ช้อปปี้|lazada|ลาซาด้า|tiktok ?shop|central|เซ็นทรัล|robinson|โรบินสัน|uniqlo|\bh&m\b|ห้าง|เสื้อ|รองเท้า|ช้อป|amazon|\bikea\b|homepro|\bindex\b|powerbuy|banana|it ?city|ซื้อของ|shopping/i },
  { icon: "utensils", re: /อาหาร|ร้านอาหาร|ข้าว|กาแฟ|cafe|café|coffee|starbucks|สตาร์บัคส์|\bkfc\b|mcdonald|แมคโดนัลด์|pizza|ไลน์แมน|lineman|foodpanda|หมูกระทะ|ก๋วยเตี๋ยว|ชานม|เครื่องดื่ม|บุฟเฟ่|ตลาด|7-?eleven|เซเว่น|เซเว่น|โลตัส|lotus|big ?c|บิ๊กซี|makro|แม็คโครส?|\btops\b|ท็อปส์|supermarket|ซูเปอร์|food|restaurant|ขนม|เบเกอรี่|bakery/i },
];

/** Returns the id of the best matching expense category, or "" when nothing matches. */
export function guessCategory(text: string, categories: Category[]): string {
  const hay = text.toLowerCase();
  if (!hay.trim()) return "";
  for (const rule of RULES) {
    if (!rule.re.test(hay)) continue;
    const hit = categories.find((c) => c.type === "expense" && c.icon === rule.icon);
    if (hit) return hit.id;
  }
  return "";
}
