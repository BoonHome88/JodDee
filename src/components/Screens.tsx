import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LogOut, Ticket, UserPlus, Home as HomeIcon } from "lucide-react";
import { Logo } from "./ui";
import { usePrefs } from "../lib/prefs";
import {
  describeError, looksLikeCode, prettyCode, previewInvite, type InvitePreview,
} from "../lib/family";

export function SetupScreen() {
  const { t } = usePrefs();
  return (
    <div className="center-screen">
      <div className="auth-card">
        <Logo size={150} className="auth-logo" />
        <h1>{t("เริ่มต้นใช้งาน จดดี", "Get started with JotDee")}</h1>
        <p>{t("ตั้งค่าการเชื่อมต่อ Supabase ก่อนใช้งาน", "Connect Supabase before you begin")}</p>
        <ol className="steps">
          <li>{t("ใช้โปรเจกต์ Supabase ของคุณ", "Use your Supabase project")}</li>
          <li>{t("คัดลอก Project URL และ Publishable Key จาก Project Settings → API", "Copy the Project URL and Publishable Key from Project Settings → API")}</li>
          <li>{t("คัดลอก", "Copy")} <code>.env.example</code> {t("เป็น", "to")} <code>.env</code> {t("แล้วกรอกค่า", "and fill in the values")}</li>
          <li>{t("รัน", "Run")} <code>npm install</code> {t("และ", "and")} <code>npm run dev</code></li>
        </ol>
        <p className="muted">{t("คู่มือฉบับเต็มอยู่ใน README.md", "Full guide in README.md")}</p>
      </div>
    </div>
  );
}

export type AuthResult = { error?: string; info?: string };

export function AuthScreen(p: {
  hasInvite: boolean;
  onSubmit: (mode: "login" | "signup", email: string, password: string, name: string) => Promise<AuthResult>;
}) {
  const { t } = usePrefs();
  const [mode, setMode] = useState<"login" | "signup">(p.hasInvite ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<AuthResult>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg({});
    setMsg(await p.onSubmit(mode, email, password, name));
    setBusy(false);
  }

  return (
    <div className="center-screen">
      <form className="auth-card" onSubmit={submit}>
        <Logo size={170} className="auth-logo" />
        <span className="eyebrow">{t("บัญชีรายรับรายจ่ายสำหรับครอบครัว", "Family money, made clear")}</span>
        <h1>{mode === "login" ? t("จัดการเงินได้ แค่ปลายนิ้ว", "Manage money at your fingertips") : t("สร้างบัญชีของคุณ", "Create your account")}</h1>
        <p>{t("จัดการการเงินของบ้านได้ในแอพ : จดดี", "Run your household finances in JotDee")}</p>

        {p.hasInvite && (
          <div className="notice gold"><Ticket size={17} /><span>{t("คุณมีคำเชิญเข้าร่วมครอบครัว เข้าสู่ระบบหรือสมัครสมาชิกเพื่อดำเนินการต่อ", "You have a family invitation. Sign in or sign up to continue.")}</span></div>
        )}

        {mode === "signup" && (
          <label>{t("ชื่อที่แสดง", "Display name")}
            <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" placeholder={t("ชื่อของคุณ", "Your name")} />
          </label>
        )}
        <label>{t("อีเมล", "Email")}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="name@example.com" />
        </label>
        <label>{t("รหัสผ่าน", "Password")}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6}
            autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={t("อย่างน้อย 6 ตัวอักษร", "At least 6 characters")} />
        </label>

        {msg.error && <div className="alert" role="alert">{msg.error}</div>}
        {msg.info && <div className="notice"><CheckCircle2 size={17} /><span>{msg.info}</span></div>}

        <button className="primary-btn full" disabled={busy}>
          {busy ? t("กำลังดำเนินการ...", "Working...") : mode === "login" ? t("เข้าสู่ระบบ", "Sign in") : t("สมัครสมาชิก", "Sign up")}
        </button>
        <button type="button" className="text-btn" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg({}); }}>
          {mode === "login" ? t("ยังไม่มีบัญชี? สมัครสมาชิก", "No account yet? Sign up") : t("มีบัญชีอยู่แล้ว? เข้าสู่ระบบ", "Already have an account? Sign in")}
        </button>
      </form>
    </div>
  );
}

const STATUS_TEXT: Record<string, [string, string]> = {
  not_found: ["ไม่พบรหัสเชิญนี้", "Invite code not found"],
  revoked: ["คำเชิญนี้ถูกยกเลิกแล้ว", "This invitation was revoked"],
  expired: ["คำเชิญนี้หมดอายุแล้ว", "This invitation has expired"],
  used_up: ["คำเชิญนี้ถูกใช้ครบจำนวนแล้ว", "This invitation has no uses left"],
  in_other_household: ["คุณอยู่ในครอบครัวหนึ่งแล้ว", "You already belong to a family"],
};

export function HouseholdScreen(p: {
  displayName: string;
  initialCode: string;
  onCreate: (name: string) => Promise<string | null>;
  onJoin: (code: string) => Promise<string | null>;
  onSignOut: () => void;
}) {
  const { t } = usePrefs();
  const [tab, setTab] = useState<"join" | "create">(p.initialCode ? "join" : "create");
  const [name, setName] = useState("");
  const [code, setCode] = useState(p.initialCode ? prettyCode(p.initialCode) : "");
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setPreview(null);
    if (!looksLikeCode(code)) return;
    let live = true;
    setChecking(true);
    previewInvite(code)
      .then((r) => { if (live) setPreview(r); })
      .catch((e) => { if (live) setError(describeError(e, t)); })
      .finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const err = tab === "join" ? await p.onJoin(code) : await p.onCreate(name);
    if (err) setError(err);
    setBusy(false);
  }

  const blocked = tab === "join" && preview != null && preview.status !== "valid" && preview.status !== "already_member";
  const roleLabel = preview?.role === "admin" ? t("ผู้ดูแล", "Admin") : t("สมาชิก", "Member");

  return (
    <div className="center-screen">
      <form className="auth-card" onSubmit={submit}>
        <Logo size={130} className="auth-logo" />
        <span className="eyebrow">{t("พื้นที่ครอบครัว", "Family space")}</span>
        <h1>{t("เริ่มต้นพื้นที่ครอบครัว", "Set up your family space")}</h1>
        <p>{t(`สวัสดี ${p.displayName}`, `Hello, ${p.displayName}`)} · {t("สร้างครอบครัวใหม่ หรือเข้าร่วมด้วยรหัสเชิญ", "create a family or join with an invite code")}</p>

        <div className="segmented" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "join"} className={tab === "join" ? "on" : ""} onClick={() => { setTab("join"); setError(""); }}><Ticket size={16} />{t("มีรหัสเชิญ", "I have a code")}</button>
          <button type="button" role="tab" aria-selected={tab === "create"} className={tab === "create" ? "on" : ""} onClick={() => { setTab("create"); setError(""); }}><HomeIcon size={16} />{t("สร้างครอบครัวใหม่", "New family")}</button>
        </div>

        {tab === "create" ? (
          <label>{t("ชื่อครอบครัว", "Family name")}
            <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={t("เช่น บ้านของเรา", "e.g. Our home")} />
          </label>
        ) : (
          <>
            <label>{t("รหัสเชิญจากครอบครัว", "Family invite code")}
              <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXXX-XXXXX" required />
            </label>
            {checking && <small className="muted">{t("กำลังตรวจสอบรหัส...", "Checking code...")}</small>}
            {preview && preview.status !== "not_found" && preview.household_name && (
              <div className={`invite-preview ${blocked ? "bad" : ""}`}>
                <div className="avatar"><HomeIcon size={18} /></div>
                <div>
                  <b>{preview.household_name}</b>
                  <small>
                    {t(`${preview.member_count} สมาชิก`, `${preview.member_count} member${preview.member_count === 1 ? "" : "s"}`)}
                    {preview.inviter_name ? ` · ${t("เชิญโดย", "invited by")} ${preview.inviter_name}` : ""}
                    {preview.status === "valid" ? ` · ${t("ในบทบาท", "as")} ${roleLabel}` : ""}
                  </small>
                  {STATUS_TEXT[preview.status] && <small className="bad-text">{t(...STATUS_TEXT[preview.status])}</small>}
                  {preview.status === "already_member" && <small>{t("คุณเป็นสมาชิกครอบครัวนี้อยู่แล้ว", "You're already a member of this family")}</small>}
                </div>
              </div>
            )}
            {preview?.status === "not_found" && <div className="alert">{t(...STATUS_TEXT.not_found)}</div>}
          </>
        )}

        {error && <div className="alert" role="alert">{error}</div>}
        <button className="primary-btn full" disabled={busy || blocked || (tab === "join" && !looksLikeCode(code))}>
          {tab === "join" ? <UserPlus size={17} /> : <HomeIcon size={17} />}
          {busy ? t("กำลังดำเนินการ...", "Working...") : tab === "join" ? t("เข้าร่วมครอบครัว", "Join family") : t("สร้างครอบครัว", "Create family")}
        </button>
        <button type="button" className="text-btn" onClick={p.onSignOut}><LogOut size={15} /> {t("ออกจากระบบ", "Sign out")}</button>
      </form>
    </div>
  );
}
