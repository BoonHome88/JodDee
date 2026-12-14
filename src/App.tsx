import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  Activity, CalendarDays, ChartNoAxesCombined, Home, LogOut, Menu, Plus, ScanLine, Settings as SettingsIcon, ShieldCheck, Users, WifiOff, X,
} from "lucide-react";
import { isConfigured, supabase } from "./lib/supabase";
import { usePrefs } from "./lib/prefs";
import { longToday, monthKey, shortMonth } from "./lib/format";
import {
  acceptInvite, captureInviteFromUrl, clearPendingInvite, describeError, readPendingInvite,
} from "./lib/family";
import type { Category, Household, Member, Role, Transaction, TransactionDraft, TransactionType } from "./types";
import { Logo, Spinner } from "./components/ui";
import { AuthScreen, HouseholdScreen, SetupScreen, type AuthResult } from "./components/Screens";
import { Overview, Reports } from "./components/Overview";
import { HistoryPanel, TransactionForm } from "./components/Transactions";
import { Family } from "./components/Family";
import { Settings, type InstallPrompt } from "./components/Settings";
import { SlipImport } from "./components/SlipImport";

type Page = "overview" | "history" | "reports" | "family" | "settings";

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function App() {
  const { t, language } = usePrefs();
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [household, setHousehold] = useState<Household | null>(null);
  const [myRole, setMyRole] = useState<Role>("member");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [page, setPage] = useState<Page>("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingInvite, setPendingInvite] = useState(() => captureInviteFromUrl());
  const [formOpen, setFormOpen] = useState(false);
  const [slipOpen, setSlipOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [formType, setFormType] = useState<TransactionType>("expense");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  const user = session?.user ?? null;
  const displayName = (user?.user_metadata?.display_name as string | undefined) || user?.email || "";

  // ---- environment: connectivity, install prompt, notices ------------------------------
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    const beforeInstall = (e: Event) => { e.preventDefault(); setInstallPrompt(e as InstallPrompt); };
    window.addEventListener("online", up); window.addEventListener("offline", down);
    window.addEventListener("beforeinstallprompt", beforeInstall);
    return () => {
      window.removeEventListener("online", up); window.removeEventListener("offline", down);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(id);
  }, [notice]);

  // ---- auth ------------------------------------------------------------------------------
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!supabase || !user) return;
    setBusy(true); setError("");
    try {
      const { data: memberships, error: me } = await supabase
        .from("ff_household_members").select("household_id, role").eq("user_id", user.id).limit(1);
      if (me) throw me;
      const membership = memberships?.[0];
      if (!membership) { setHousehold(null); setTransactions([]); setCategories([]); setMembers([]); return; }
      setMyRole(membership.role as Role);

      const { data: h, error: he } = await supabase.from("ff_households").select("id,name").eq("id", membership.household_id).single();
      if (he) throw he;
      setHousehold(h as Household);

      const [tx, cats, mem] = await Promise.all([
        supabase.from("ff_transactions").select("*").eq("household_id", h.id).is("deleted_at", null)
          .order("transaction_date", { ascending: false }).order("created_at", { ascending: false }),
        supabase.from("ff_categories").select("*").eq("household_id", h.id).eq("is_active", true).order("name_th"),
        supabase.from("ff_household_members").select("user_id,role,joined_at").eq("household_id", h.id).order("joined_at", { ascending: true }),
      ]);
      if (tx.error) throw tx.error;
      if (cats.error) throw cats.error;
      if (mem.error) throw mem.error;

      const ids = [...new Set([...(mem.data || []).map((m: any) => m.user_id), ...(tx.data || []).map((r: any) => r.created_by)].filter(Boolean))];
      const { data: profiles, error: pe } = ids.length
        ? await supabase.from("ff_profiles").select("user_id,display_name").in("user_id", ids)
        : { data: [] as any[], error: null };
      if (pe) throw pe;
      const names = new Map<string, string>((profiles || []).map((p: any) => [p.user_id, p.display_name]));
      const catMap = new Map<string, any>((cats.data || []).map((c: any) => [c.id, c]));
      const memberIds = new Set((mem.data || []).map((m: any) => m.user_id));
      const nameOf = (id: string | null) => (id && names.get(id)) || (id === user.id ? displayName : "") ;

      setTransactions((tx.data || []).map((row: any) => {
        const c = row.category_id ? catMap.get(row.category_id) : null;
        const who = nameOf(row.created_by) || (memberIds.has(row.created_by) ? t("สมาชิก", "Member") : t("อดีตสมาชิก", "Former member"));
        return {
          ...row, type: row.kind,
          category: c ? { name: language === "th" ? c.name_th : c.name_en, icon: c.icon || "ellipsis" } : null,
          member: { display_name: who },
        } as Transaction;
      }));
      setCategories((cats.data || []).map((c: any) => ({ ...c, name: language === "th" ? c.name_th : c.name_en, type: c.kind })) as Category[]);
      setMembers((mem.data || []).map((m: any) => ({
        user_id: m.user_id, role: m.role, joined_at: m.joined_at, is_self: m.user_id === user.id,
        display_name: nameOf(m.user_id) || t("สมาชิก", "Member"),
      })));
    } catch (err: any) {
      setError(err?.message || t("ไม่สามารถโหลดข้อมูลครอบครัวได้", "Could not load family data"));
    } finally {
      setBusy(false); setLoaded(true);
    }
  }, [user?.id, language]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user) void loadWorkspace();
    else { setHousehold(null); setTransactions([]); setMembers([]); setLoaded(false); }
  }, [loadWorkspace, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Already in a family but opened an invite link: drop it with a hint.
  useEffect(() => {
    if (household && pendingInvite) {
      clearPendingInvite(); setPendingInvite("");
      setNotice(t("คุณอยู่ในครอบครัวแล้ว ลิงก์เชิญถูกข้าม", "You're already in a family, so the invite link was skipped"));
    }
  }, [household?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // PWA shortcut: /?action=add
  useEffect(() => {
    if (!household) return;
    const u = new URL(window.location.href);
    const action = u.searchParams.get("action");
    if (action === "add" || action === "slip") {
      u.searchParams.delete("action");
      window.history.replaceState({}, "", u.pathname + u.search + u.hash);
      if (action === "slip") setSlipOpen(true); else openForm("expense");
    }
  }, [household?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- actions ---------------------------------------------------------------------------
  async function authenticate(mode: "login" | "signup", email: string, password: string, name: string): Promise<AuthResult> {
    if (!supabase) return {};
    const result = mode === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { display_name: name, full_name: name } } });
    if (result.error) return { error: result.error.message };
    if (mode === "signup" && !result.data.session) return { info: t("สมัครสมาชิกสำเร็จ กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ", "Signed up! Please confirm your email, then sign in.") };
    return {};
  }

  async function createHousehold(name: string): Promise<string | null> {
    if (!supabase) return null;
    const { error: e } = await supabase.rpc("ff_create_household", { p_name: name.trim() || t("ครอบครัวของเรา", "Our family") });
    if (e) return e.message;
    await loadWorkspace(); return null;
  }

  async function joinHousehold(code: string): Promise<string | null> {
    try {
      await acceptInvite(code);
      clearPendingInvite(); setPendingInvite("");
      await loadWorkspace();
      setNotice(t("เข้าร่วมครอบครัวเรียบร้อย", "Joined the family"));
      return null;
    } catch (e) { return describeError(e, t); }
  }

  function openForm(type: TransactionType = "expense", item?: Transaction) {
    setEditing(item || null); setFormType(item?.type || type); setFormOpen(true);
  }

  async function saveTransaction(d: TransactionDraft): Promise<string | null> {
    if (!supabase || !household || !user) return null;
    setBusy(true);
    const base = { household_id: household.id, updated_by: user.id, ...d };
    const res = editing
      ? await supabase.from("ff_transactions").update(base).eq("id", editing.id).eq("household_id", household.id)
      : await supabase.from("ff_transactions").insert({ ...base, created_by: user.id });
    setBusy(false);
    if (res.error) return res.error.message;
    setFormOpen(false); await loadWorkspace();
    return null;
  }

  async function saveSlips(drafts: TransactionDraft[]): Promise<string | null> {
    if (!supabase || !household || !user) return null;
    setBusy(true);
    const { error: e } = await supabase.from("ff_transactions").insert(
      drafts.map((d) => ({ household_id: household.id, created_by: user.id, updated_by: user.id, ...d })));
    setBusy(false);
    if (e) return e.message;
    setSlipOpen(false);
    await loadWorkspace();
    setNotice(t(`นำเข้า ${drafts.length} รายการจากสลิปแล้ว`, `Imported ${drafts.length} transactions from slips`));
    return null;
  }

  async function deleteTransaction(item: Transaction) {
    if (!supabase || !household || !user) return;
    if (!confirm(t(`ลบรายการ "${item.title}" ใช่หรือไม่?`, `Delete "${item.title}"?`))) return;
    const { error: e } = await supabase.from("ff_transactions")
      .update({ deleted_at: new Date().toISOString(), updated_by: user.id }).eq("id", item.id).eq("household_id", household.id);
    if (e) setError(e.message); else await loadWorkspace();
  }

  // ---- derived numbers ---------------------------------------------------------------------
  const currentMonth = monthKey(new Date());
  const monthTx = useMemo(() => transactions.filter((x) => x.transaction_date.startsWith(currentMonth)), [transactions, currentMonth]);
  const sum = (rows: Transaction[], k: TransactionType) => rows.filter((x) => x.type === k).reduce((s, x) => s + Number(x.amount), 0);
  const income = sum(monthTx, "income");
  const expense = sum(monthTx, "expense");
  const balance = income - expense;
  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    const none = t("ไม่ระบุหมวดหมู่", "Uncategorized");
    monthTx.filter((x) => x.type === "expense").forEach((x) => { const k = x.category?.name || none; map.set(k, (map.get(k) || 0) + Number(x.amount)); });
    return [...map].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [monthTx, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const trendData = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i));
    const key = monthKey(d);
    const rows = transactions.filter((x) => x.transaction_date.startsWith(key));
    return { month: shortMonth(d, language), income: sum(rows, "income"), expense: sum(rows, "expense") };
  }), [transactions, language]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- screens -----------------------------------------------------------------------------
  if (!isConfigured) return <SetupScreen />;
  if (!authReady) return <div className="center-screen"><Logo size={140} className="pulse" /></div>;
  if (!session || !user) return <AuthScreen hasInvite={Boolean(pendingInvite)} onSubmit={authenticate} />;
  if (!loaded) return <div className="center-screen"><Logo size={140} className="pulse" /></div>;
  if (!household) {
    return <HouseholdScreen displayName={displayName} initialCode={pendingInvite || readPendingInvite()}
      onCreate={createHousehold} onJoin={joinHousehold} onSignOut={() => void supabase?.auth.signOut()} />;
  }

  const nav: { id: Page; label: string; icon: typeof Home }[] = [
    { id: "overview", label: t("ภาพรวม", "Overview"), icon: Home },
    { id: "history", label: t("ประวัติรายการ", "Transactions"), icon: Activity },
    { id: "reports", label: t("รายงาน", "Reports"), icon: ChartNoAxesCombined },
    { id: "family", label: t("สมาชิกครอบครัว", "Family"), icon: Users },
    { id: "settings", label: t("ตั้งค่า", "Settings"), icon: SettingsIcon },
  ];
  const go = (p: Page) => { setPage(p); setMobileMenu(false); window.scrollTo({ top: 0 }); };
  const tab = (id: Page) => nav.find((n) => n.id === id)!;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
        <div className="brand">
          <Logo size={132} />
          <small>FAMILY MONEY, MADE CLEAR</small>
          <button className="icon-btn close-menu" onClick={() => setMobileMenu(false)} aria-label={t("ปิดเมนู", "Close menu")}><X /></button>
        </div>
        <div className="household-chip" onClick={() => go("family")} role="button" tabIndex={0}>
          <div className="avatar">{household.name.slice(0, 1)}</div>
          <div><b>{household.name}</b><small>{t(`${members.length || 1} สมาชิก`, `${members.length || 1} member${members.length === 1 ? "" : "s"}`)}</small></div>
        </div>
        <div className="nav-label">{t("เมนูหลัก", "Menu")}</div>
        <nav>{nav.map((n) => <button key={n.id} className={`nav-item ${page === n.id ? "active" : ""}`} onClick={() => go(n.id)}><n.icon size={19} strokeWidth={1.75} />{n.label}</button>)}</nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><ShieldCheck size={17} /><span>{t("ข้อมูลส่วนตัวของครอบครัว ปลอดภัยด้วยสิทธิ์สมาชิก", "Your family's data is protected by member-only access")}</span></div>
          <button className="nav-item" onClick={() => void supabase?.auth.signOut()}><LogOut size={18} />{t("ออกจากระบบ", "Sign out")}</button>
        </div>
      </aside>
      {mobileMenu && <div className="scrim" onClick={() => setMobileMenu(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => setMobileMenu(true)} aria-label={t("เปิดเมนู", "Open menu")}><Menu /></button>
          <div className="topbar-title"><span className="eyebrow">{household.name}</span><h1>{tab(page).label}</h1></div>
          <div className="top-actions">
            <span className="today-label"><CalendarDays size={16} />{longToday(language)}</span>
            <button className="soft-btn slip-btn" onClick={() => setSlipOpen(true)} aria-label={t("นำเข้าสลิป", "Import slips")}><ScanLine size={18} /><span>{t("นำเข้าสลิป", "Import slips")}</span></button>
            <button className="primary-btn add-btn" onClick={() => openForm("expense")}><Plus size={18} /><span>{t("เพิ่มรายการ", "Add")}</span></button>
          </div>
        </header>

        {!online && <div className="notice offline"><WifiOff size={16} /><span>{t("ออฟไลน์ — ข้อมูลล่าสุดอาจไม่ตรงกับเซิร์ฟเวอร์", "You're offline — data may be out of date")}</span></div>}
        {error && <div className="alert" role="alert">{error}<button onClick={() => setError("")} aria-label="close"><X size={15} /></button></div>}
        {busy && <Spinner />}

        {page === "overview" && <Overview {...{ income, expense, balance, monthTx, categoryData, trendData }} onEdit={(x) => openForm(x.type, x)} />}
        {page === "history" && <HistoryPanel transactions={transactions} onEdit={(x) => openForm(x.type, x)} onDelete={deleteTransaction} />}
        {page === "reports" && <Reports {...{ income, expense, balance, trendData }} />}
        {page === "family" && (
          <Family household={household} members={members} myRole={myRole} userId={user.id}
            onChanged={loadWorkspace} onLeft={loadWorkspace} onError={setError} onNotice={setNotice} />
        )}
        {page === "settings" && <Settings installPrompt={installPrompt} onInstalled={() => setInstallPrompt(null)} email={user.email || ""} onSignOut={() => void supabase?.auth.signOut()} />}
      </main>

      <nav className="mobile-tabs" aria-label="primary">
        <button className={page === "overview" ? "selected" : ""} onClick={() => go("overview")}><Home size={21} strokeWidth={1.75} /><span>{tab("overview").label}</span></button>
        <button className={page === "history" ? "selected" : ""} onClick={() => go("history")}><Activity size={21} strokeWidth={1.75} /><span>{t("รายการ", "Activity")}</span></button>
        <button className="fab" onClick={() => openForm("expense")} aria-label={t("เพิ่มรายการ", "Add transaction")}><Plus size={26} /></button>
        <button className={page === "reports" ? "selected" : ""} onClick={() => go("reports")}><ChartNoAxesCombined size={21} strokeWidth={1.75} /><span>{tab("reports").label}</span></button>
        <button className={page === "family" ? "selected" : ""} onClick={() => go("family")}><Users size={21} strokeWidth={1.75} /><span>{t("ครอบครัว", "Family")}</span></button>
      </nav>

      {notice && <div className="toast" role="status">{notice}</div>}
      {formOpen && <TransactionForm key={editing?.id || "new"} editing={editing} initialType={formType} categories={categories} busy={busy} onClose={() => setFormOpen(false)} onSubmit={saveTransaction}
        onSlip={editing ? undefined : () => { setFormOpen(false); setSlipOpen(true); }} />}
      {slipOpen && <SlipImport categories={categories} existing={transactions} busy={busy} onClose={() => setSlipOpen(false)} onSave={saveSlips} />}
    </div>
  );
}
