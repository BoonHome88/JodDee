import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check, Copy, Crown, Database, LogOut, Pencil, Share2, ShieldCheck, Ticket, Trash2, UserMinus, X,
} from "lucide-react";
import { usePrefs } from "../lib/prefs";
import { fmtDateTime, initial } from "../lib/format";
import {
  FamilyError, createInvite, describeError, inviteLink, listInvites, prettyCode, removeMember, renameHousehold,
  revokeInvite, setMemberRole, transferOwnership, type Invite,
} from "../lib/family";
import type { Household, Member, Role } from "../types";

const ROLE_TEXT: Record<Role, [string, string]> = {
  owner: ["เจ้าของครอบครัว", "Owner"],
  admin: ["ผู้ดูแล", "Admin"],
  member: ["สมาชิก", "Member"],
};

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove(); return ok;
    } catch { return false; }
  }
}

export function Family(p: {
  household: Household;
  members: Member[];
  myRole: Role;
  userId: string;
  onChanged: () => Promise<void>;
  onLeft: () => Promise<void>;
  onError: (m: string) => void;
  onNotice: (m: string) => void;
}) {
  const { t, language } = usePrefs();
  const isAdmin = p.myRole === "owner" || p.myRole === "admin";
  const isOwner = p.myRole === "owner";
  const { household, members, userId } = p;

  const [invites, setInvites] = useState<Invite[]>([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [role, setRole] = useState<"member" | "admin">("member");
  const [maxUses, setMaxUses] = useState(1);
  const [days, setDays] = useState(7);
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState("");
  const [working, setWorking] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(household.name);

  const fail = (e: unknown) => p.onError(describeError(e, t));

  const refreshInvites = useCallback(async () => {
    if (!isAdmin) return;
    try { setInvites(await listInvites(household.id)); setMigrationMissing(false); }
    catch (e) {
      if (e instanceof FamilyError && e.token === "MIGRATION_MISSING") setMigrationMissing(true);
      else p.onError(describeError(e, t));
    }
  }, [household.id, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void refreshInvites(); }, [refreshInvites]);

  async function copy(text: string, what: string) {
    p.onNotice((await copyText(text)) ? t(`คัดลอก${what}แล้ว`, `${what} copied`) : t("คัดลอกไม่สำเร็จ", "Could not copy"));
  }

  async function share(code: string) {
    const url = inviteLink(code);
    const text = t(`ชวนเข้าร่วมครอบครัว “${household.name}” ใน จดดี รหัสเชิญ ${prettyCode(code)}`, `Join our family “${household.name}” on JotDee. Invite code ${prettyCode(code)}`);
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: "จดดี | JotDee", text, url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    await copy(`${text}\n${url}`, t("ข้อความเชิญ", "Invitation"));
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setWorking(true);
    try {
      const code = await createInvite({ householdId: household.id, role, maxUses, days, label });
      setCreated(code); setLabel("");
      await refreshInvites();
    } catch (err) { fail(err); }
    setWorking(false);
  }

  async function act(fn: () => Promise<void>, doneMsg: string, after?: () => Promise<void>) {
    try { await fn(); p.onNotice(doneMsg); await (after ?? p.onChanged)(); } catch (err) { fail(err); }
  }

  async function saveName(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    await act(() => renameHousehold(household.id, newName), t("เปลี่ยนชื่อครอบครัวแล้ว", "Family renamed"));
    setRenaming(false);
  }

  const canRemove = (m: Member) => m.user_id !== userId && m.role !== "owner" && (isOwner || (p.myRole === "admin" && m.role === "member"));
  const roleName = (r: Role) => t(...ROLE_TEXT[r]);

  return (
    <div className="family-grid">
      {migrationMissing && (
        <div className="notice gold span-2">
          <Database size={18} />
          <span><b>{t("ฐานข้อมูลยังไม่ได้อัปเดต", "Database update needed")}</b><br />
            {t("เปิด Supabase → SQL Editor แล้วรันไฟล์ supabase/002_family_invites.sql หนึ่งครั้ง เพื่อเปิดใช้การจัดการคำเชิญและสมาชิก (ข้อมูลเดิมไม่ถูกแตะต้อง) ระหว่างนี้ยังสร้างรหัสเชิญแบบเดิมได้", "Open Supabase → SQL Editor and run supabase/002_family_invites.sql once to enable invite and member management. Existing data is untouched. Basic invites still work meanwhile.")}</span>
        </div>
      )}

      <section className="panel span-2 household-card">
        <div className="household-head">
          <div className="avatar big">{initial(household.name)}</div>
          <div className="household-title">
            {renaming ? (
              <form className="inline-form" onSubmit={saveName}>
                <input value={newName} maxLength={100} autoFocus onChange={(e) => setNewName(e.target.value)} aria-label={t("ชื่อครอบครัว", "Family name")} />
                <button className="icon-btn" aria-label={t("บันทึก", "Save")}><Check size={18} /></button>
                <button type="button" className="icon-btn" onClick={() => { setRenaming(false); setNewName(household.name); }} aria-label={t("ยกเลิก", "Cancel")}><X size={18} /></button>
              </form>
            ) : (
              <h2>{household.name}{isAdmin && <button className="icon-btn ghost" onClick={() => setRenaming(true)} aria-label={t("เปลี่ยนชื่อครอบครัว", "Rename family")}><Pencil size={15} /></button>}</h2>
            )}
            <p>{t(`${members.length} สมาชิก · บทบาทของคุณ: ${roleName(p.myRole)}`, `${members.length} member${members.length === 1 ? "" : "s"} · Your role: ${roleName(p.myRole)}`)}</p>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>{t("สมาชิกครอบครัว", "Family members")}</h2><p>{t("แชร์ข้อมูลรายรับรายจ่ายร่วมกัน", "Everyone shares the same ledger")}</p></div></div>
        <div className="member-list">
          {members.map((m) => (
            <div className="member-row" key={m.user_id}>
              <div className="avatar">{initial(m.display_name)}</div>
              <div className="member-info">
                <b>{m.display_name}{m.is_self && <em className="you">{t("คุณ", "You")}</em>}</b>
                <small>{t("เข้าร่วมเมื่อ", "Joined")} {fmtDateTime(m.joined_at, language)}</small>
              </div>
              <span className={`role-pill ${m.role}`}>{m.role === "owner" && <Crown size={12} />}{roleName(m.role)}</span>
              <div className="member-actions">
                {isOwner && m.role !== "owner" && (
                  <select value={m.role} aria-label={t("เปลี่ยนบทบาท", "Change role")}
                    onChange={(e) => void act(() => setMemberRole(household.id, m.user_id, e.target.value as "admin" | "member"), t("เปลี่ยนบทบาทแล้ว", "Role updated"))}>
                    <option value="member">{roleName("member")}</option><option value="admin">{roleName("admin")}</option>
                  </select>
                )}
                {isOwner && m.role !== "owner" && (
                  <button className="icon-btn" title={t("โอนความเป็นเจ้าของ", "Transfer ownership")} aria-label={t("โอนความเป็นเจ้าของ", "Transfer ownership")}
                    onClick={() => { if (confirm(t(`โอนความเป็นเจ้าของให้ ${m.display_name}? คุณจะกลายเป็นผู้ดูแล`, `Transfer ownership to ${m.display_name}? You will become an admin.`))) void act(() => transferOwnership(household.id, m.user_id), t("โอนความเป็นเจ้าของแล้ว", "Ownership transferred")); }}><Crown size={16} /></button>
                )}
                {canRemove(m) && (
                  <button className="icon-btn danger" title={t("นำออกจากครอบครัว", "Remove from family")} aria-label={t("นำออกจากครอบครัว", "Remove from family")}
                    onClick={() => { if (confirm(t(`นำ ${m.display_name} ออกจากครอบครัว? ประวัติรายการยังอยู่ครบ`, `Remove ${m.display_name} from the family? The transaction history stays.`))) void act(() => removeMember(household.id, m.user_id), t("นำสมาชิกออกแล้ว", "Member removed")); }}><UserMinus size={16} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
        {!isOwner && (
          <button className="soft-btn leave-btn" onClick={() => { if (confirm(t("ออกจากครอบครัวนี้? คุณจะไม่เห็นข้อมูลของครอบครัวอีก จนกว่าจะได้รับเชิญใหม่", "Leave this family? You'll lose access until you're invited again."))) void act(() => removeMember(household.id, userId), t("ออกจากครอบครัวแล้ว", "You left the family"), p.onLeft); }}>
            <LogOut size={16} />{t("ออกจากครอบครัว", "Leave family")}
          </button>
        )}
        {isOwner && members.length > 1 && <p className="muted small">{t("เจ้าของออกจากครอบครัวไม่ได้ หากต้องการออก ให้โอนความเป็นเจ้าของก่อน", "The owner can't leave. Transfer ownership first if you want to.")}</p>}
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>{t("คำเชิญ", "Invitations")}</h2><p>{isAdmin ? t("ชวนคนในครอบครัวด้วยรหัสหรือลิงก์", "Invite family with a code or link") : t("เฉพาะเจ้าของและผู้ดูแลที่สร้างคำเชิญได้", "Only owners and admins can invite")}</p></div></div>
        {!isAdmin ? (
          <div className="notice"><ShieldCheck size={17} /><span>{t("ต้องการชวนคนเข้าครอบครัว? ขอให้เจ้าของหรือผู้ดูแลสร้างคำเชิญให้", "Want to add someone? Ask an owner or admin to create an invitation.")}</span></div>
        ) : (
          <>
            <form className="invite-form" onSubmit={create}>
              <label>{t("ชื่อเรียก (ไม่บังคับ)", "Label (optional)")}<input value={label} maxLength={60} placeholder={t("เช่น สำหรับพี่สาว", "e.g. for my sister")} onChange={(e) => setLabel(e.target.value)} /></label>
              <div className="invite-options">
                <label>{t("บทบาท", "Role")}<select value={role} onChange={(e) => setRole(e.target.value as "member" | "admin")}><option value="member">{roleName("member")}</option><option value="admin">{roleName("admin")}</option></select></label>
                <label>{t("ใช้ได้กี่คน", "Uses")}<select value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))}>{[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
                <label>{t("หมดอายุใน", "Expires in")}<select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{n} {t("วัน", n === 1 ? "day" : "days")}</option>)}</select></label>
              </div>
              <button className="primary-btn full" disabled={working}><Ticket size={17} />{working ? t("กำลังสร้าง...", "Creating...") : t("สร้างคำเชิญ", "Create invitation")}</button>
            </form>

            {created && (
              <div className="invite-result">
                <span className="eyebrow">{t("รหัสเชิญใหม่", "New invite code")}</span>
                <strong className="invite-code">{prettyCode(created)}</strong>
                <div className="btn-row">
                  <button className="soft-btn" onClick={() => void copy(prettyCode(created), t("รหัส", "Code"))}><Copy size={15} />{t("คัดลอกรหัส", "Copy code")}</button>
                  <button className="soft-btn" onClick={() => void copy(inviteLink(created), t("ลิงก์", "Link"))}><Copy size={15} />{t("คัดลอกลิงก์", "Copy link")}</button>
                  <button className="primary-btn" onClick={() => void share(created)}><Share2 size={15} />{t("แชร์", "Share")}</button>
                </div>
              </div>
            )}

            {!migrationMissing && (
              <div className="invite-list">
                <h3>{t("คำเชิญที่ใช้งานอยู่", "Active invitations")} <span className="count">{invites.length}</span></h3>
                {invites.length === 0 && <p className="muted small">{t("ยังไม่มีคำเชิญที่ใช้งานอยู่", "No active invitations")}</p>}
                {invites.map((i) => (
                  <div className="invite-row" key={i.id}>
                    <div className="invite-main">
                      <b className="mono">{prettyCode(i.short_code)}</b>
                      <small>{i.label ? `${i.label} · ` : ""}{roleName(i.role)} · {t("ใช้แล้ว", "used")} {i.uses}/{i.max_uses} · {t("หมดอายุ", "expires")} {fmtDateTime(i.expires_at, language)}</small>
                    </div>
                    <button className="icon-btn" title={t("คัดลอกลิงก์", "Copy link")} aria-label={t("คัดลอกลิงก์", "Copy link")} onClick={() => void copy(inviteLink(i.short_code), t("ลิงก์", "Link"))}><Copy size={16} /></button>
                    <button className="icon-btn" title={t("แชร์", "Share")} aria-label={t("แชร์", "Share")} onClick={() => void share(i.short_code)}><Share2 size={16} /></button>
                    <button className="icon-btn danger" title={t("ยกเลิกคำเชิญ", "Revoke")} aria-label={t("ยกเลิกคำเชิญ", "Revoke")}
                      onClick={() => { if (confirm(t("ยกเลิกคำเชิญนี้? รหัสจะใช้ไม่ได้อีก", "Revoke this invitation? The code will stop working."))) void act(() => revokeInvite(i.id), t("ยกเลิกคำเชิญแล้ว", "Invitation revoked"), refreshInvites); }}><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
