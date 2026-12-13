import { supabase } from "./supabase";
import type { Role } from "../types";

export type InviteStatus =
  | "valid" | "not_found" | "revoked" | "expired" | "used_up" | "already_member" | "in_other_household";

export type InvitePreview = {
  household_id: string | null;
  household_name: string | null;
  role: "admin" | "member" | null;
  expires_at: string | null;
  member_count: number;
  inviter_name: string | null;
  status: InviteStatus;
};

export type Invite = {
  id: string;
  short_code: string;
  role: "admin" | "member";
  label: string | null;
  max_uses: number;
  uses: number;
  expires_at: string;
  created_at: string;
  created_by_name: string | null;
};

type RpcError = { message?: string; code?: string; details?: string } | null | undefined;

/** Error carrying a stable token such as FORBIDDEN or MIGRATION_MISSING. */
export class FamilyError extends Error {
  constructor(public token: string, message?: string) { super(message || token); }
}

/** True when Postgres/PostgREST says the RPC does not exist (migration 002 not applied yet). */
export function isMissingFunction(err: RpcError): boolean {
  if (!err) return false;
  const m = `${err.message || ""} ${err.details || ""}`;
  return err.code === "PGRST202" || err.code === "42883" || /could not find the function|schema cache/i.test(m);
}

const LEGACY: Record<string, string> = {
  "invite code not found": "INVITE_NOT_FOUND",
  "invite code has expired": "INVITE_EXPIRED",
  "invite code has reached its usage limit": "INVITE_USED_UP",
  "only household admins can create invites": "FORBIDDEN",
  "authentication required": "AUTH_REQUIRED",
};

export function toToken(err: RpcError): string {
  const msg = (err?.message || "").trim();
  const upper = msg.match(/^[A-Z_]{4,}$/);
  if (upper) return upper[0];
  return LEGACY[msg.toLowerCase()] || "UNKNOWN";
}

function fail(err: NonNullable<RpcError>): never {
  if (isMissingFunction(err)) throw new FamilyError("MIGRATION_MISSING");
  throw new FamilyError(toToken(err), err.message);
}

/** Human message for any token, in the current language. */
export function describeError(e: unknown, t: (th: string, en: string) => string): string {
  const token = e instanceof FamilyError ? e.token : "UNKNOWN";
  switch (token) {
    case "MIGRATION_MISSING": return t("ฐานข้อมูลยังไม่ได้อัปเดต กรุณารันไฟล์ supabase/002_family_invites.sql", "Database not updated yet. Please run supabase/002_family_invites.sql");
    case "AUTH_REQUIRED": return t("กรุณาเข้าสู่ระบบอีกครั้ง", "Please sign in again");
    case "INVITE_NOT_FOUND": return t("ไม่พบรหัสเชิญนี้ กรุณาตรวจสอบอีกครั้ง", "Invite code not found. Please check it again");
    case "INVITE_REVOKED": return t("คำเชิญนี้ถูกยกเลิกแล้ว", "This invitation has been revoked");
    case "INVITE_EXPIRED": return t("คำเชิญนี้หมดอายุแล้ว", "This invitation has expired");
    case "INVITE_USED_UP": return t("คำเชิญนี้ถูกใช้ครบจำนวนแล้ว", "This invitation has no uses left");
    case "ALREADY_IN_HOUSEHOLD": return t("คุณอยู่ในครอบครัวหนึ่งแล้ว ต้องออกจากครอบครัวเดิมก่อนจึงจะเข้าร่วมใหม่ได้", "You already belong to a family. Leave it first to join another");
    case "FORBIDDEN": return t("คุณไม่มีสิทธิ์ทำรายการนี้", "You don't have permission to do this");
    case "TOO_MANY_INVITES": return t("มีคำเชิญที่ยังใช้งานได้ครบ 20 รายการแล้ว กรุณายกเลิกอันที่ไม่ใช้ก่อน", "You already have 20 active invitations. Revoke unused ones first");
    case "OWNER_CANNOT_LEAVE": return t("เจ้าของครอบครัวออกไม่ได้ กรุณาโอนความเป็นเจ้าของให้สมาชิกคนอื่นก่อน", "The owner can't leave. Transfer ownership to another member first");
    case "CANNOT_CHANGE_OWNER": return t("ไม่สามารถเปลี่ยนบทบาทของเจ้าของครอบครัวได้", "The owner's role can't be changed");
    case "MEMBER_NOT_FOUND": return t("ไม่พบสมาชิกคนนี้ในครอบครัว", "That member is not in this family");
    case "INVALID_TARGET": return t("เลือกสมาชิกคนอื่นที่ไม่ใช่ตัวคุณเอง", "Choose a member other than yourself");
    case "INVALID_LABEL": return t("ชื่อเรียกยาวเกินไป (ไม่เกิน 60 ตัวอักษร)", "Label is too long (60 characters max)");
    default: return e instanceof Error && e.message && e.message !== "UNKNOWN"
      ? e.message
      : t("เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง", "Something went wrong. Please try again");
  }
}

function db() {
  if (!supabase) throw new FamilyError("UNKNOWN", "Supabase is not configured");
  return supabase;
}

export async function previewInvite(code: string): Promise<InvitePreview | null> {
  const { data, error } = await db().rpc("ff_preview_invite", { p_code: code });
  if (error) {
    if (isMissingFunction(error)) return null; // legacy mode: no preview, accept directly
    fail(error);
  }
  const row = Array.isArray(data) ? data[0] : data;
  return (row as InvitePreview) ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function acceptInvite(code: string): Promise<string> {
  const c = code.trim();
  const { data, error } = await db().rpc("ff_accept_invite", { p_code: c });
  if (!error) return String(data);
  if (isMissingFunction(error) && UUID_RE.test(c)) {
    const legacy = await db().rpc("ff_accept_household_invite", { p_invite_code: c });
    if (legacy.error) fail(legacy.error);
    return String(legacy.data);
  }
  return fail(error);
}

export type CreateInviteInput = { householdId: string; role: "admin" | "member"; maxUses: number; days: number; label: string };

/** Returns the code to share. Falls back to the original UUID RPC if migration 002 is missing. */
export async function createInvite(i: CreateInviteInput): Promise<string> {
  const { data, error } = await db().rpc("ff_create_invite", {
    p_household_id: i.householdId, p_role: i.role, p_max_uses: i.maxUses, p_expires_in_days: i.days, p_label: i.label.trim() || null,
  });
  if (!error) return String(data);
  if (isMissingFunction(error)) {
    const legacy = await db().rpc("ff_create_household_invite", {
      p_household_id: i.householdId, p_role: i.role, p_max_uses: i.maxUses, p_expires_in_days: i.days,
    });
    if (legacy.error) fail(legacy.error);
    return String(legacy.data);
  }
  return fail(error);
}

export async function listInvites(householdId: string): Promise<Invite[]> {
  const { data, error } = await db().rpc("ff_list_invites", { p_household_id: householdId });
  if (error) fail(error);
  return (data || []) as Invite[];
}

export async function revokeInvite(id: string): Promise<void> {
  const { error } = await db().rpc("ff_revoke_invite", { p_invite_id: id });
  if (error) fail(error);
}

export async function setMemberRole(householdId: string, userId: string, role: Exclude<Role, "owner">): Promise<void> {
  const { error } = await db().rpc("ff_set_member_role", { p_household_id: householdId, p_user_id: userId, p_role: role });
  if (error) fail(error);
}

export async function removeMember(householdId: string, userId: string): Promise<void> {
  const { error } = await db().rpc("ff_remove_member", { p_household_id: householdId, p_user_id: userId });
  if (error) fail(error);
}

export async function transferOwnership(householdId: string, userId: string): Promise<void> {
  const { error } = await db().rpc("ff_transfer_ownership", { p_household_id: householdId, p_user_id: userId });
  if (error) fail(error);
}

export async function renameHousehold(householdId: string, name: string): Promise<void> {
  const { error } = await db().from("ff_households").update({ name: name.trim() }).eq("id", householdId);
  if (error) throw new FamilyError("UNKNOWN", error.message);
}

// ---- invite codes & links -------------------------------------------------------------

/** Pretty-print: K7Q2M9XPAB -> K7Q2M-9XPAB (UUID codes are left untouched). */
export function prettyCode(code: string): string {
  const c = code.trim();
  if (UUID_RE.test(c)) return c;
  const n = c.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return n.length === 10 ? `${n.slice(0, 5)}-${n.slice(5)}` : c;
}

/** True if the text looks complete enough to preview/accept. */
export function looksLikeCode(code: string): boolean {
  const c = code.trim();
  return UUID_RE.test(c) || c.replace(/[^A-Za-z0-9]/g, "").length === 10;
}

export const inviteLink = (code: string) => `${window.location.origin}/?invite=${encodeURIComponent(prettyCode(code))}`;

const PENDING_KEY = "jd-pending-invite";
export function savePendingInvite(code: string) { try { localStorage.setItem(PENDING_KEY, code); } catch { /* ignore */ } }
export function readPendingInvite(): string { try { return localStorage.getItem(PENDING_KEY) || ""; } catch { return ""; } }
export function clearPendingInvite() { try { localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ } }

/** Reads ?invite=CODE once, stores it, and removes it from the address bar. */
export function captureInviteFromUrl(): string {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("invite");
  if (code) {
    savePendingInvite(code);
    url.searchParams.delete("invite");
    window.history.replaceState({}, "", url.pathname + (url.search || "") + url.hash);
  }
  return readPendingInvite();
}
