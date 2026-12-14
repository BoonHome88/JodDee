# จดดี (JotDee) — บัญชีรายรับรายจ่ายสำหรับครอบครัว

React 18 + Vite + TypeScript + Supabase · ฟอนต์ Mitr · PWA (รองรับ iPhone) · ธีม Luxury Minimal
(ขาว `#FFFFFF` · เทา `#9CA3AF` · ดำ `#171717` · ทอง `#C5A15A`)

## เริ่มต้นใช้งาน

```bash
cp .env.example .env     # ใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev              # พัฒนา
npm run build            # tsc -b + vite build  → โฟลเดอร์ dist/
npm run preview          # ทดลองรันโปรดักชัน
```

## ฐานข้อมูล Supabase (สำคัญ)

ข้อมูลและตารางเดิมไม่ถูกแตะต้อง โปรเจคนี้เพิ่มเฉพาะฟังก์ชันใหม่

| ลำดับ | ไฟล์ | ใช้เมื่อ |
|---|---|---|
| 1 | `supabase/schema.sql` | โปรเจคใหม่เท่านั้น (ถ้าเคยรันแล้วข้ามได้) |
| 2 | `supabase/profile_visibility_patch.sql` | โปรเจคใหม่เท่านั้น (002 รวมไว้ให้แล้ว) |
| 3 | **`supabase/002_family_invites.sql`** | **ต้องรันหนึ่งครั้ง** ทั้งโปรเจคเดิมและโปรเจคใหม่ (รันซ้ำได้ปลอดภัย) |

ถ้ายังไม่รัน 002 แอปยังใช้งานได้ตามเดิม และหน้า "สมาชิกครอบครัว" จะแสดงแถบแจ้งให้รัน ระหว่างนี้สร้างรหัสเชิญแบบเดิมได้

### ระบบสมาชิกและคำเชิญ

- รหัสเชิญสั้น เช่น `K7Q2M-9XPAB` + ลิงก์เชิญ `https://โดเมนของคุณ/?invite=รหัส` (แชร์ผ่านแชร์ของมือถือได้)
- ตั้งค่าต่อคำเชิญ: บทบาท (ผู้ดูแล/สมาชิก), ใช้ได้กี่คน (1–10), หมดอายุ (1–30 วัน), ชื่อเรียก
- ดูคำเชิญที่ยังใช้งานอยู่ / ยกเลิกคำเชิญ (สูงสุด 20 รายการที่ใช้งานอยู่)
- ผู้ถูกเชิญเปิดลิงก์ → สมัคร/เข้าสู่ระบบ → เห็นชื่อครอบครัวและผู้เชิญก่อนกดเข้าร่วม
- เจ้าของ: เปลี่ยนบทบาทสมาชิก, โอนความเป็นเจ้าของ, นำสมาชิกออก, เปลี่ยนชื่อครอบครัว
- ผู้ดูแล: สร้าง/ยกเลิกคำเชิญ, นำ "สมาชิก" ออก · สมาชิก: ออกจากครอบครัวเองได้
- 1 บัญชีอยู่ได้ 1 ครอบครัว · ประวัติรายการยังอยู่ครบเมื่อมีคนออก

## นำเข้าสลิปโอนเงิน

ปุ่ม **นำเข้าสลิป** (หน้าบนขวา / ในฟอร์มเพิ่มรายการ / เมนูลัดของ PWA) เลือกรูปสลิปได้ครั้งละสูงสุด 20 รูป

- อ่านด้วย OCR ภาษาไทย+อังกฤษ **บนเครื่องผู้ใช้** (tesseract.js) รูปไม่ถูกอัปโหลดหรือเก็บ ไม่ต้องมี API key
- ดึง ยอดเงิน · วันที่ (รองรับ พ.ศ./ค.ศ.) · ผู้รับ · บันทึกช่วยจำ แล้วเดาหมวดหมู่จากคีย์เวิร์ด (ไฟฟ้า, น้ำมัน, อาหาร ฯลฯ)
- ถ้าอ่านได้แค่ยอดเงิน → ช่อง "ชื่อรายการ" ว่างให้คุณพิมพ์เอง · ถ้าอ่านไม่ได้เลย → กรอกยอดและชื่อเอง
- ทุกรายการต้องผ่านการตรวจ/แก้ก่อนกด "บันทึก" และเตือนเมื่อยอด+วันที่ซ้ำกับรายการเดิม
- แคปหน้าจอจากแอปธนาคารอ่านแม่นที่สุด รูปถ่ายสลิปกระดาษหรือเอียง/เบลอจะแม่นน้อยลง
- ไฟล์ตัวอ่าน (~13 MB) ถูกคัดลอกจาก `node_modules` ไป `public/ocr` อัตโนมัติตอน `npm run dev` / `npm run build` (ไม่ต้อง commit) และโหลดเมื่อเปิดหน้านำเข้าเท่านั้น
- ปรับกฎอ่านสลิป: `src/lib/slip/parse.ts` · กฎเดาหมวดหมู่: `src/lib/slip/categorize.ts` · ทดสอบ: `npm test`

## PWA / iPhone

- `public/manifest.webmanifest`, `public/sw.js` (ออฟไลน์เฉพาะตัวแอป ไม่แคชข้อมูล Supabase)
- iPhone: เปิดใน Safari → แชร์ → "เพิ่มลงในหน้าจอโฮม" (หน้า ตั้งค่า มีคำแนะนำในแอป)
- รองรับ safe-area (Dynamic Island / home indicator), ช่องกรอก 16px กัน Safari ซูม
- ต้องเสิร์ฟผ่าน **HTTPS** และให้ทุกพาธตอบ `index.html` (SPA fallback) บน host ที่ใช้

## Deploy บน Vercel

1. อัปโหลดโปรเจคขึ้น GitHub (ไฟล์ `.gitignore` ตั้งไว้แล้ว ไม่อัปโหลด `.env`) แล้วที่ Vercel เลือก **Add New → Project → Import**
2. Vercel ตรวจเจอ Vite อัตโนมัติ (ค่าอยู่ใน `vercel.json` แล้ว: `npm ci`, `npm run build`, output `dist`)
3. ที่ **Settings → Environment Variables** เพิ่มสองค่านี้ให้ครบ Production / Preview / Development
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   แล้วกด **Deploy** (ค่า `VITE_` ถูกฝังตอนบิลด์ ถ้าแก้ภายหลังต้อง Redeploy)
4. **Supabase → Authentication → URL Configuration**
   - Site URL = โดเมน Vercel ของคุณ เช่น `https://jotdee.vercel.app`
   - Redirect URLs เพิ่ม `https://jotdee.vercel.app/**` (และโดเมนจริงถ้ามี) ไม่เช่นนั้นลิงก์ยืนยันอีเมลจะชี้ผิดที่
5. รัน `supabase/002_family_invites.sql` ถ้ายังไม่เคยรัน
6. ทดสอบ: เปิดลิงก์เชิญ `https://โดเมน/?invite=รหัส` และ "เพิ่มลงในหน้าจอโฮม" บน iPhone

ใช้ Vercel CLI แทนได้: `npx vercel` (ทดลอง) และ `npx vercel --prod`

`vercel.json` ตั้งไว้ให้: SPA fallback (เปิดลิงก์ลึก/รีเฟรชได้), แคชไฟล์ `assets/` ถาวร, `sw.js` และ `manifest` ไม่แคช (อัปเดตแอปได้ทันที), security headers พื้นฐาน

เช็กก่อน Deploy: `npm run typecheck && npm run build`

## โลโก้และไอคอน

- โลโก้ต้นฉบับ: `brand/logo-original.png` · ใช้ในแอป: `src/assets/logo.webp`, `src/assets/emblem.webp`
- ไอคอนแท็บ/แอป: `public/favicon.ico`, `public/icons/*`
- เปลี่ยนไอคอน: `pip install pillow && python3 scripts/make-icons.py ไอคอนใหม่.png`

## โครงสร้าง

```
src/App.tsx            โหลดข้อมูล Supabase และสลับหน้า
src/components/        Screens, Overview, Transactions, Family, Settings, Charts, ui
src/lib/               supabase, family (RPC คำเชิญ/สมาชิก), prefs (ภาษา/ธีม), format
supabase/              schema.sql, profile_visibility_patch.sql, 002_family_invites.sql
```
