import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { AlertTriangle, CheckCircle2, ImagePlus, Loader2, ScanLine, ShieldCheck, Trash2, X } from "lucide-react";
import { usePrefs } from "../lib/prefs";
import { money, today } from "../lib/format";
import { parseSlip, suggestTitle, type SlipParse } from "../lib/slip/parse";
import { guessCategory } from "../lib/slip/categorize";
import { MAX_FILE_BYTES, prepareForOcr } from "../lib/slip/image";
import { preloadOcr, recognize } from "../lib/slip/ocr";
import type { Category, Transaction, TransactionDraft, TransactionType } from "../types";

const MAX_FILES = 20;

type Level = SlipParse["level"] | "error";
type Item = {
  id: string;
  name: string;
  url: string;
  state: "queued" | "reading" | "done";
  progress: number;
  level: Level;
  text: string;
  recipient: string;
  kind: TransactionType;
  amount: string;
  title: string;
  categoryId: string;
  date: string;
  note: string;
  include: boolean;
  dup: boolean;
};

let seq = 0;

export function SlipImport(p: {
  categories: Category[];
  existing: Transaction[];
  busy: boolean;
  onClose: () => void;
  onSave: (drafts: TransactionDraft[]) => Promise<string | null>;
}) {
  const { t, language } = usePrefs();
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [dragging, setDragging] = useState(false);
  const queue = useRef<{ id: string; file: File }[]>([]);
  const running = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    preloadOcr();
    const urlList = urls.current;
    return () => { urlList.forEach((u) => URL.revokeObjectURL(u)); };
  }, []);

  const patch = (id: string, change: Partial<Item>) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...change } : i)));

  const isDuplicate = (amount: number, date: string, kind: TransactionType, others: Item[], selfId: string) =>
    amount > 0 && (
      p.existing.some((x) => x.type === kind && x.transaction_date === date && Number(x.amount) === amount) ||
      others.some((o) => o.id !== selfId && o.state === "done" && o.kind === kind && o.date === date && Number(o.amount) === amount));

  async function readOne(id: string, file: File) {
    patch(id, { state: "reading", progress: 0 });
    try {
      const blob = await prepareForOcr(file);
      const text = await recognize(blob, (pr) => patch(id, { progress: pr }));
      const parsed = parseSlip(text);
      const title = suggestTitle(parsed, t("โอนให้", "Transfer to"));
      const amount = parsed.amount != null ? String(parsed.amount) : "";
      const date = parsed.date || today();
      const categoryId = guessCategory(`${parsed.recipient} ${parsed.memo}`, p.categories);
      setItems((cur) => {
        const dup = isDuplicate(parsed.amount ?? 0, date, "expense", cur, id);
        return cur.map((i) => i.id !== id ? i : {
          ...i, state: "done", progress: 1, level: parsed.level, text, recipient: parsed.recipient,
          amount, title, categoryId, date, include: !dup,
          note: parsed.memo && parsed.recipient ? `${t("โอนให้", "Transfer to")} ${parsed.recipient}` : "", dup,
        });
      });
    } catch {
      patch(id, { state: "done", progress: 1, level: "error", include: true });
    }
  }

  async function pump() {
    if (running.current) return;
    running.current = true;
    try {
      for (let next = queue.current.shift(); next; next = queue.current.shift()) await readOne(next.id, next.file);
    } finally { running.current = false; }
  }

  function addFiles(list: FileList | File[] | null) {
    if (!list) return;
    setError("");
    const room = MAX_FILES - items.length;
    const all = Array.from(list);
    const images = all.filter((f) => f.type.startsWith("image/") && f.size <= MAX_FILE_BYTES);
    if (images.length < all.length) setError(t("ข้ามไฟล์ที่ไม่ใช่รูปภาพหรือใหญ่เกิน 20 MB", "Skipped files that aren't images or are over 20 MB"));
    const accepted = images.slice(0, Math.max(0, room));
    if (images.length > accepted.length) setError(t(`นำเข้าได้ครั้งละไม่เกิน ${MAX_FILES} รูป`, `You can import up to ${MAX_FILES} images at a time`));
    if (!accepted.length) return;
    const fresh: Item[] = accepted.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      const id = `slip-${++seq}`;
      queue.current.push({ id, file });
      return { id, name: file.name, url, state: "queued", progress: 0, level: "none", text: "", recipient: "", kind: "expense", amount: "", title: "", categoryId: "", date: today(), note: "", include: true, dup: false };
    });
    setItems((cur) => [...cur, ...fresh]);
    void pump();
  }

  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); };

  const remove = (id: string) => {
    queue.current = queue.current.filter((q) => q.id !== id);
    setItems((cur) => cur.filter((i) => i.id !== id));
  };

  const invalid = (i: Item) => !(Number(i.amount) > 0) || !i.title.trim();
  const chosen = items.filter((i) => i.state === "done" && i.include);
  const total = useMemo(() => chosen.reduce((s, i) => s + (i.kind === "income" ? Number(i.amount) || 0 : -(Number(i.amount) || 0)), 0), [chosen]);
  const reading = items.some((i) => i.state !== "done");

  async function save() {
    setTried(true);
    if (!chosen.length) { setError(t("เลือกอย่างน้อยหนึ่งรายการ", "Select at least one transaction")); return; }
    if (chosen.some(invalid)) { setError(t("กรุณากรอกยอดเงินและชื่อรายการให้ครบในรายการที่เลือก", "Please fill in the amount and title for every selected item")); return; }
    setError("");
    const err = await p.onSave(chosen.map((i) => ({
      kind: i.kind, amount: Number(i.amount), title: i.title.trim(), category_id: i.categoryId || null,
      transaction_date: i.date, note: i.note.trim() || null,
    })));
    if (err) setError(err);
  }

  function close() {
    if (chosen.length && !confirm(t("ยังไม่ได้บันทึก ปิดหน้านี้และทิ้งรายการที่อ่านไว้ใช่หรือไม่?", "Nothing is saved yet. Close and discard what was read?"))) return;
    p.onClose();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const status = (i: Item) => {
    if (i.state === "queued") return { icon: <Loader2 size={15} className="spin" />, text: t("รอคิวอ่าน...", "Waiting..."), tone: "" };
    if (i.state === "reading") return { icon: <Loader2 size={15} className="spin" />, text: `${t("กำลังอ่านสลิป", "Reading slip")} ${Math.round(i.progress * 100)}%`, tone: "" };
    if (i.level === "full") return { icon: <CheckCircle2 size={15} />, text: t("อ่านสลิปได้แล้ว ตรวจสอบก่อนบันทึก", "Slip read. Please review before saving"), tone: "ok" };
    if (i.level === "amount") return { icon: <AlertTriangle size={15} />, text: t("อ่านได้เฉพาะยอดเงิน โปรดระบุชื่อรายการเอง", "Only the amount could be read. Please name this expense"), tone: "warn" };
    if (i.level === "error") return { icon: <AlertTriangle size={15} />, text: t("เปิดรูปหรือเริ่มตัวอ่านสลิปไม่สำเร็จ กรอกข้อมูลเอง", "Couldn't open the image or start the reader. Enter details yourself"), tone: "warn" };
    return { icon: <AlertTriangle size={15} />, text: t("อ่านสลิปนี้ไม่ได้ กรอกยอดเงินและชื่อรายการเอง", "This slip couldn't be read. Enter the amount and title yourself"), tone: "warn" };
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal slip-modal" role="dialog" aria-modal="true" aria-label={t("นำเข้าสลิป", "Import slips")}>
        <div className="modal-head">
          <div><span className="eyebrow">{t("นำเข้าอัตโนมัติ", "Smart import")}</span><h2>{t("นำเข้าสลิปโอนเงิน", "Import transfer slips")}</h2></div>
          <button type="button" className="icon-btn" onClick={close} aria-label={t("ปิด", "Close")}><X size={20} /></button>
        </div>

        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />

        {items.length === 0 ? (
          <div className={`dropzone ${dragging ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
            <div className="empty-icon"><ScanLine size={24} strokeWidth={1.5} /></div>
            <b>{t("เลือกรูปสลิปได้หลายใบพร้อมกัน", "Choose one or more slip images")}</b>
            <small>{t("อ่านยอดเงิน วันที่ ผู้รับ และเดาหมวดหมู่ให้ คุณตรวจแก้ได้ก่อนบันทึก", "We read the amount, date and recipient, and suggest a category. You review everything before saving.")}</small>
            <button className="primary-btn" onClick={() => fileInput.current?.click()}><ImagePlus size={18} />{t("เลือกรูปสลิป", "Choose slip images")}</button>
            <small>{t("แคปหน้าจอจากแอปธนาคารอ่านได้แม่นที่สุด · ครั้งแรกอาจโหลดตัวอ่านสลิปสักครู่", "Screenshots from banking apps work best · first use may take a moment to load the reader")}</small>
          </div>
        ) : (
          <div className="slip-list">
            {items.map((i) => {
              const st = status(i);
              const ready = i.state === "done";
              const needsTitle = ready && tried && i.include && !i.title.trim();
              const needsAmount = ready && tried && i.include && !(Number(i.amount) > 0);
              return (
                <div className={`slip-card ${ready && !i.include ? "off" : ""}`} key={i.id}>
                  <img className="slip-thumb" src={i.url} alt={i.name} />
                  <div className="slip-body">
                    <div className="slip-top">
                      <span className={`slip-status ${st.tone}`}>{st.icon}{st.text}</span>
                      <label className="check"><input type="checkbox" checked={i.include} disabled={!ready} onChange={(e) => patch(i.id, { include: e.target.checked })} />{t("นำเข้า", "Import")}</label>
                      <button className="icon-btn danger sm" onClick={() => remove(i.id)} aria-label={t("เอาออก", "Remove")}><Trash2 size={15} /></button>
                    </div>
                    {i.dup && ready && <small className="dup">{t("อาจซ้ำกับรายการที่มีอยู่ (ยอดและวันที่ตรงกัน)", "Possible duplicate (same amount and date already exist)")}</small>}
                    {ready && (
                      <div className="slip-fields">
                        <label className={needsAmount ? "bad" : ""}>{t("ยอดเงิน", "Amount")}
                          <input type="number" inputMode="decimal" step="0.01" min="0" value={i.amount} placeholder="0.00" onChange={(e) => patch(i.id, { amount: e.target.value })} />
                        </label>
                        <label>{t("วันที่", "Date")}
                          <input type="date" value={i.date} max={today()} onChange={(e) => patch(i.id, { date: e.target.value })} />
                        </label>
                        <label className={`wide ${needsTitle || (i.level === "amount" && !i.title.trim()) ? "bad" : ""}`}>{t("ชื่อรายการ", "Title")}
                          <input value={i.title} maxLength={180} placeholder={t("เช่น ค่าไฟ, ข้าวกลางวัน", "e.g. Electricity, lunch")} onChange={(e) => patch(i.id, { title: e.target.value })} />
                        </label>
                        {i.recipient && <small className="wide hint">{t("ผู้รับในสลิป", "Recipient on slip")}: {i.recipient}</small>}
                        <label>{t("ประเภท", "Type")}
                          <select value={i.kind} onChange={(e) => patch(i.id, { kind: e.target.value as TransactionType, categoryId: "" })}>
                            <option value="expense">{t("รายจ่าย", "Expense")}</option><option value="income">{t("รายรับ", "Income")}</option>
                          </select>
                        </label>
                        <label>{t("หมวดหมู่", "Category")}
                          <select value={i.categoryId} onChange={(e) => patch(i.id, { categoryId: e.target.value })}>
                            <option value="">{t("ไม่ระบุหมวดหมู่", "Uncategorized")}</option>
                            {p.categories.filter((c) => c.type === i.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        </label>
                        <label className="wide">{t("หมายเหตุ", "Note")}
                          <input value={i.note} placeholder={t("ไม่บังคับ", "Optional")} onChange={(e) => patch(i.id, { note: e.target.value })} />
                        </label>
                        {i.text.trim() && (
                          <details className="wide raw"><summary>{t("ข้อความที่อ่านได้จากสลิป", "Text read from the slip")}</summary><pre>{i.text.trim()}</pre></details>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {items.length < MAX_FILES && (
              <button className="soft-btn" onClick={() => fileInput.current?.click()}><ImagePlus size={16} />{t("เพิ่มรูปอีก", "Add more images")}</button>
            )}
          </div>
        )}

        {error && <div className="alert" role="alert">{error}</div>}

        <div className="privacy-line"><ShieldCheck size={15} />{t("รูปสลิปถูกอ่านบนเครื่องของคุณ ไม่ถูกอัปโหลดหรือเก็บไว้ บันทึกเฉพาะข้อมูลรายการที่คุณยืนยัน", "Slips are read on your device. Images are never uploaded or stored; only the transactions you confirm are saved.")}</div>

        {items.length > 0 && (
          <div className="slip-footer">
            <span>{t(`เลือก ${chosen.length} รายการ`, `${chosen.length} selected`)} · {total < 0 ? "−" : "+"}{money(Math.abs(total), language)}</span>
            <button className="primary-btn" onClick={() => void save()} disabled={p.busy || reading || chosen.length === 0}>
              {reading ? t("กำลังอ่านสลิป...", "Reading...") : p.busy ? t("กำลังบันทึก...", "Saving...") : t(`บันทึก ${chosen.length} รายการ`, `Save ${chosen.length} transactions`)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
