import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePrefs } from "../lib/prefs";
import { money } from "../lib/format";

export type TrendPoint = { month: string; income: number; expense: number };
export type CategorySlice = { name: string; value: number };

/** Chart colours come from the brand palette: gold, black, gray and tints of them. */
export const useChartColors = () => {
  const { theme } = usePrefs();
  const dark = theme === "dark";
  return {
    income: "#C5A15A",
    expense: dark ? "#FFFFFF" : "#171717",
    grid: dark ? "#2E2E2E" : "#ECEDEF",
    tick: "#9CA3AF",
    tooltipBg: dark ? "#1F1F1F" : "#FFFFFF",
    tooltipLine: dark ? "#3A3A3A" : "#E5E7EB",
    slices: dark
      ? ["#C5A15A", "#FFFFFF", "#9CA3AF", "#E3CFA0", "#6B7280", "#8F7230"]
      : ["#C5A15A", "#171717", "#9CA3AF", "#E3CFA0", "#4B5563", "#8F7230"],
  };
};

export function TrendChart({ data, tall }: { data: TrendPoint[]; tall?: boolean }) {
  const { t, language } = usePrefs();
  const c = useChartColors();
  return (
    <div className={`chart-area ${tall ? "tall" : ""}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.income} stopOpacity={0.32} /><stop offset="100%" stopColor={c.income} stopOpacity={0} /></linearGradient>
            <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.expense} stopOpacity={0.12} /><stop offset="100%" stopColor={c.expense} stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" vertical={false} stroke={c.grid} />
          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: c.tick, fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: c.tick, fontSize: 12 }} width={44} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
          <Tooltip formatter={(v) => money(Number(v), language)} contentStyle={{ background: c.tooltipBg, border: `1px solid ${c.tooltipLine}`, borderRadius: 12, fontFamily: "Mitr, sans-serif" }} />
          <Area type="monotone" dataKey="income" name={t("รายรับ", "Income")} stroke={c.income} fill="url(#incomeFill)" strokeWidth={2.25} />
          <Area type="monotone" dataKey="expense" name={t("รายจ่าย", "Expense")} stroke={c.expense} fill="url(#expenseFill)" strokeWidth={1.75} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ data, total }: { data: CategorySlice[]; total: number }) {
  const { t, language } = usePrefs();
  const c = useChartColors();
  return (
    <>
      <div className="donut-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={62} outerRadius={86} paddingAngle={2} stroke="none">
              {data.map((_, i) => <Cell key={i} fill={c.slices[i % c.slices.length]} />)}
            </Pie>
            <Tooltip formatter={(v) => money(Number(v), language)} contentStyle={{ background: c.tooltipBg, border: `1px solid ${c.tooltipLine}`, borderRadius: 12, fontFamily: "Mitr, sans-serif" }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center"><b>{money(total, language)}</b><small>{t("รายจ่ายรวม", "Total spent")}</small></div>
      </div>
      <div className="category-legend">
        {data.slice(0, 5).map((d, i) => (
          <div key={d.name}><span><i style={{ background: c.slices[i % c.slices.length] }} />{d.name}</span><b>{money(d.value, language)}</b></div>
        ))}
      </div>
    </>
  );
}
