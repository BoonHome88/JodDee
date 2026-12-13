import type { Lang } from "../types";

const locale = (l: Lang) => (l === "th" ? "th-TH" : "en-GB");

export const money = (n: number, lang: Lang = "th") =>
  new Intl.NumberFormat(locale(lang), { style: "currency", currency: "THB", maximumFractionDigits: 2 }).format(n || 0);

const pad = (n: number) => String(n).padStart(2, "0");
/** Local-time YYYY-MM-DD (never shifted by UTC). */
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Local-time YYYY-MM. */
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const today = () => dateKey(new Date());

export const fmtDate = (iso: string, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "2-digit" }) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(locale(lang), opts);

export const fmtDateTime = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: "numeric" });

export const longToday = (lang: Lang) => new Date().toLocaleDateString(locale(lang), { dateStyle: "long" });
export const shortMonth = (d: Date, lang: Lang) => d.toLocaleDateString(locale(lang), { month: "short" });

export const initial = (name: string) => (Array.from(name.trim())[0] || "•").toUpperCase();
