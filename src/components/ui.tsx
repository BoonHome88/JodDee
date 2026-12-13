import type { ReactNode } from "react";
import {
  Briefcase, Clapperboard, Car, Ellipsis, Gift, HeartPulse, House, ShoppingBag, TrendingUp, Users, Utensils, Wallet,
  type LucideIcon,
} from "lucide-react";
import logoUrl from "../assets/logo.webp";
import emblemUrl from "../assets/emblem.webp";
import { usePrefs } from "../lib/prefs";

/** The original JotDee logo. `full` = house + wordmark, `emblem` = house only (tight spaces). */
export function Logo({ size = 96, variant = "full", className = "" }: { size?: number; variant?: "full" | "emblem"; className?: string }) {
  return (
    <span className={`logo-plate ${className}`} style={{ width: size, height: size }}>
      <img src={variant === "full" ? logoUrl : emblemUrl} alt="จดดี JotDee" width={size} height={size} decoding="async" draggable={false} />
    </span>
  );
}

const ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase, "trending-up": TrendingUp, gift: Gift, wallet: Wallet, utensils: Utensils, car: Car,
  house: House, "shopping-bag": ShoppingBag, "heart-pulse": HeartPulse, users: Users, clapperboard: Clapperboard, ellipsis: Ellipsis,
};
export function CategoryIcon({ name, size = 14 }: { name?: string | null; size?: number }) {
  const Icon = (name && ICONS[name]) || Ellipsis;
  return <Icon size={size} strokeWidth={1.75} aria-hidden />;
}

export function Empty({ text, hint }: { text: string; hint?: string }) {
  const { t } = usePrefs();
  return (
    <div className="empty">
      <div className="empty-icon"><Wallet size={22} strokeWidth={1.5} /></div>
      <b>{text}</b>
      <small>{hint ?? t("รายการที่บันทึกจะแสดงในส่วนนี้", "Saved transactions will appear here")}</small>
    </div>
  );
}

export function SummaryCard(p: { label: string; value: string; icon: ReactNode; tone: "income" | "expense" | "balance"; hint?: string }) {
  return (
    <div className={`summary-card tone-${p.tone}`}>
      <div className="summary-top"><span>{p.label}</span><i className="summary-icon">{p.icon}</i></div>
      <strong>{p.value}</strong>
      {p.hint && <small>{p.hint}</small>}
    </div>
  );
}

export function Spinner() { return <div className="loading-line" role="progressbar" aria-label="loading" />; }
