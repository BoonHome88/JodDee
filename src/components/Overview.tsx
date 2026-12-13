import { ArrowDownLeft, ArrowUpRight, CalendarDays, Wallet } from "lucide-react";
import { Donut, TrendChart, type CategorySlice, type TrendPoint } from "./Charts";
import { Empty, SummaryCard } from "./ui";
import { TransactionTable } from "./Transactions";
import { usePrefs } from "../lib/prefs";
import { money } from "../lib/format";
import type { Transaction } from "../types";

type Totals = { income: number; expense: number; balance: number };

export function SummaryRow({ income, expense, balance, withHints }: Totals & { withHints?: boolean }) {
  const { t, language } = usePrefs();
  return (
    <section className="summary-grid">
      <SummaryCard tone="balance" label={t("คงเหลือสุทธิ", "Net balance")} value={money(balance, language)} icon={<Wallet size={18} />} hint={withHints ? t("รายรับหักรายจ่าย", "Income minus expenses") : undefined} />
      <SummaryCard tone="income" label={t("รายรับเดือนนี้", "Income this month")} value={money(income, language)} icon={<ArrowDownLeft size={18} />} hint={withHints ? t("เงินที่ได้รับในเดือนนี้", "Money received this month") : undefined} />
      <SummaryCard tone="expense" label={t("รายจ่ายเดือนนี้", "Expenses this month")} value={money(expense, language)} icon={<ArrowUpRight size={18} />} hint={withHints ? t("เงินที่ใช้จ่ายในเดือนนี้", "Money spent this month") : undefined} />
    </section>
  );
}

export function Overview(p: Totals & { monthTx: Transaction[]; categoryData: CategorySlice[]; trendData: TrendPoint[]; onEdit: (t: Transaction) => void }) {
  const { t } = usePrefs();
  return (
    <>
      <section className="welcome-row">
        <div><h2>{t("ภาพรวมการเงินของครอบครัว", "Family financial overview")}</h2><p>{t("ติดตามทุกความเคลื่อนไหวได้ในที่เดียว", "Keep track of every family transaction")}</p></div>
        <span className="period-pill"><CalendarDays size={15} />{t("เดือนนี้", "This month")}</span>
      </section>
      <SummaryRow income={p.income} expense={p.expense} balance={p.balance} withHints />
      <section className="dashboard-grid">
        <div className="panel chart-panel">
          <div className="panel-heading">
            <div><h2>{t("กระแสเงินสด", "Cash flow")}</h2><p>{t("เปรียบเทียบรายรับและรายจ่าย 6 เดือนล่าสุด", "Income vs. expenses over the last 6 months")}</p></div>
            <span className="legend"><i className="dot gold" />{t("รายรับ", "Income")} <i className="dot ink" />{t("รายจ่าย", "Expense")}</span>
          </div>
          <TrendChart data={p.trendData} />
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>{t("สัดส่วนรายจ่าย", "Expense breakdown")}</h2><p>{t("แยกตามหมวดหมู่ในเดือนนี้", "By category this month")}</p></div></div>
          {p.categoryData.length ? <Donut data={p.categoryData} total={p.expense} /> : <Empty text={t("ยังไม่มีข้อมูลรายจ่ายในเดือนนี้", "No expenses recorded this month")} />}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>{t("รายการล่าสุด", "Recent transactions")}</h2><p>{t("ความเคลื่อนไหวของครอบครัว", "Your family activity")}</p></div></div>
        <TransactionTable rows={p.monthTx.slice(0, 6)} onEdit={p.onEdit} compact />
      </section>
    </>
  );
}

export function Reports(p: Totals & { trendData: TrendPoint[] }) {
  const { t } = usePrefs();
  return (
    <>
      <SummaryRow income={p.income} expense={p.expense} balance={p.balance} />
      <div className="panel">
        <div className="panel-heading">
          <div><h2>{t("รายงานรายรับและรายจ่าย", "Income and expense report")}</h2><p>{t("แนวโน้มย้อนหลัง 6 เดือน", "Last 6 months trend")}</p></div>
          <span className="legend"><i className="dot gold" />{t("รายรับ", "Income")} <i className="dot ink" />{t("รายจ่าย", "Expense")}</span>
        </div>
        <TrendChart data={p.trendData} tall />
      </div>
    </>
  );
}
