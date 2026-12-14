import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Download, Pencil, ScanLine, Search, Trash2, X } from "lucide-react";
import { CategoryIcon, Empty } from "./ui";
import { usePrefs } from "../lib/prefs";
import { fmtDate, monthKey, money, today } from "../lib/format";
import type { Category, Transaction, TransactionDraft, TransactionType } from "../types";

export function TransactionTable(p: {
  rows: Transaction[];
  onEdit?: (t: Transaction) => void;
  onDelete?: (t: Transaction) => void;
  compact?: boolean;
}) {
  const { t, language } = usePrefs();
  if (!p.rows.length) return <Empty text={t("ไม่มีรายการในช่วงเวลานี้", "No transactions in this period")} />;
  return (
    <div className="tx-list" role="list">
      {p.rows.map((r) => (
        <div className="tx-row" role="listitem" key={r.id}>
          <span className={`tx-symbol ${r.type}`}>{r.type === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
          <div className="tx-main">
            <b>{r.title}</b>
            <small>
              <CategoryIcon name={r.category?.icon} /> {r.category?.name || t("ไม่ระบุหมวดหมู่", "Uncategorized")}
              {r.note ? ` · ${r.note}` : ""}
            </small>
          </div>
          <div className="tx-meta">
            <span>{fmtDate(r.transaction_date, language)}</span>
            <small>{r.member?.display_name || t("สมาชิก", "Member")}</small>
          </div>
          <div className={`tx-amount ${r.type === "income" ? "positive" : "negative"}`}>
            {r.type === "income" ? "+" : "−"}{money(Number(r.amount), language)}
          </div>
          {!p.compact && p.onEdit && p.onDelete && (
            <div className="row-actions">
              <button onClick={() => p.onEdit?.(r)} title={t("แก้ไข", "Edit")} aria-label={t("แก้ไข", "Edit")}><Pencil size={15} /></button>
              <button onClick={() => p.onDelete?.(r)} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}><Trash2 size={15} /></button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function TransactionForm(p: {
  editing: Transaction | null;
  initialType: TransactionType;
  categories: Category[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (draft: TransactionDraft) => Promise<string | null>;
  onSlip?: () => void;
}) {
  const { t } = usePrefs();
  const e = p.editing;
  const [kind, setKind] = useState<TransactionType>(e?.type || p.initialType);
  const [amount, setAmount] = useState(e ? String(e.amount) : "");
  const [title, setTitle] = useState(e?.title || "");
  const [categoryId, setCategoryId] = useState(e?.category_id || "");
  const [date, setDate] = useState(e?.transaction_date || today());
  const [note, setNote] = useState(e?.note || "");
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") p.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const n = Number(amount);
    if (!n || n <= 0 || !title.trim()) { setError(t("กรุณากรอกชื่อรายการและจำนวนเงินให้ถูกต้อง", "Please enter a title and a valid amount")); return; }
    setError("");
    const err = await p.onSubmit({ kind, amount: n, title: title.trim(), category_id: categoryId || null, transaction_date: date, note: note.trim() || null });
    if (err) setError(err);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) p.onClose(); }}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div><span className="eyebrow">{e ? t("แก้ไขรายการ", "Edit transaction") : t("รายการใหม่", "New transaction")}</span><h2>{e ? t("แก้ไขรายการ", "Edit transaction") : t("บันทึกรายการ", "Add transaction")}</h2></div>
          <button type="button" className="icon-btn" onClick={p.onClose} aria-label={t("ปิด", "Close")}><X size={20} /></button>
        </div>
        {p.onSlip && (
          <button type="button" className="slip-link" onClick={p.onSlip}>
            <ScanLine size={18} /><span><b>{t("มีสลิปโอนเงิน?", "Have a transfer slip?")}</b><small>{t("นำเข้าจากรูปสลิป ระบบอ่านยอดและชื่อให้", "Import it from a photo and we'll read the details")}</small></span>
          </button>
        )}
        <div className="type-switch">
          <button type="button" className={kind === "expense" ? "expense-on" : ""} onClick={() => setKind("expense")}><ArrowUpRight size={17} />{t("รายจ่าย", "Expense")}</button>
          <button type="button" className={kind === "income" ? "income-on" : ""} onClick={() => setKind("income")}><ArrowDownLeft size={17} />{t("รายรับ", "Income")}</button>
        </div>
        <label>{t("จำนวนเงิน (บาท)", "Amount (THB)")}
          <input className="amount-input" autoFocus type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" value={amount} onChange={(x) => setAmount(x.target.value)} required />
        </label>
        <label>{t("ชื่อรายการ", "Title")}
          <input placeholder={t("เช่น ซื้อของเข้าบ้าน", "e.g. Groceries")} maxLength={180} value={title} onChange={(x) => setTitle(x.target.value)} required />
        </label>
        <label>{t("หมวดหมู่", "Category")}
          <select value={categoryId} onChange={(x) => setCategoryId(x.target.value)}>
            <option value="">{t("ไม่ระบุหมวดหมู่", "Uncategorized")}</option>
            {p.categories.filter((c) => c.type === kind).map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>{t("วันที่", "Date")}
          <input type="date" value={date} max={today()} onChange={(x) => setDate(x.target.value)} required />
        </label>
        <label>{t("หมายเหตุ", "Note")}
          <textarea rows={2} placeholder={t("รายละเอียดเพิ่มเติม (ไม่บังคับ)", "Optional details")} value={note} onChange={(x) => setNote(x.target.value)} />
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="primary-btn full" disabled={p.busy}>{p.busy ? t("กำลังบันทึก...", "Saving...") : t("บันทึกรายการ", "Save transaction")}</button>
      </form>
    </div>
  );
}

function csvCell(v: unknown) { return `"${String(v ?? "").replaceAll('"', '""')}"`; }

export function HistoryPanel(p: { transactions: Transaction[]; onEdit: (t: Transaction) => void; onDelete: (t: Transaction) => void }) {
  const { t, language } = usePrefs();
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState("all");
  const current = monthKey(new Date());
  const [month, setMonth] = useState(current);
  const minMonth = useMemo(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11); return monthKey(d); }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return p.transactions.filter((r) =>
      r.transaction_date.startsWith(month) &&
      (filterType === "all" || r.type === filterType) &&
      (!q || r.title.toLowerCase().includes(q) || (r.note || "").toLowerCase().includes(q)));
  }, [p.transactions, month, filterType, query]);

  function exportCsv() {
    const head = [t("วันที่", "Date"), t("ประเภท", "Type"), t("รายการ", "Title"), t("หมวดหมู่", "Category"), t("จำนวนเงิน", "Amount"), t("หมายเหตุ", "Note")];
    const lines = [head, ...rows.map((r) => [r.transaction_date, r.type === "income" ? t("รายรับ", "Income") : t("รายจ่าย", "Expense"), r.title, r.category?.name || "", r.amount, r.note || ""])]
      .map((l) => l.map(csvCell).join(","));
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url; a.download = `jotdee-${month}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div><h2>{t("ประวัติรายการ", "Transactions")}</h2><p>{t("เลือกดูข้อมูลย้อนหลังได้สูงสุด 12 เดือน · ข้อมูลเก็บไว้ทั้งหมด", "Browse up to 12 months back · all data is kept")}</p></div>
        <button className="soft-btn" onClick={exportCsv}><Download size={16} />{t("ส่งออก CSV", "Export CSV")}</button>
      </div>
      <div className="filters">
        <label className="searchbox"><Search size={17} /><input placeholder={t("ค้นหารายการหรือหมายเหตุ", "Search title or note")} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <input type="month" value={month} min={minMonth} max={current} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={language === "th" ? "เดือน" : "Month"} />
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} aria-label={t("ประเภท", "Type")}>
          <option value="all">{t("ทั้งหมด", "All")}</option><option value="income">{t("รายรับ", "Income")}</option><option value="expense">{t("รายจ่าย", "Expense")}</option>
        </select>
      </div>
      <TransactionTable rows={rows} onEdit={p.onEdit} onDelete={p.onDelete} />
    </section>
  );
}
