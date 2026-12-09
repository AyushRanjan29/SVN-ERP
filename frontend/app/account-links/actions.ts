"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type LinkResult = { ok: true } | { ok: false; error: string };

export async function createStudentAccountLink(input: { profileId: string; studentId: number; accountType: "student" | "parent" }): Promise<LinkResult> {
  await requireRole(["admin"]);
  const profileId = input?.profileId?.trim();
  if (!profileId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) return { ok: false, error: "Enter a valid account UUID from the school's authenticated account records." };
  if (!Number.isSafeInteger(input.studentId) || input.studentId <= 0) return { ok: false, error: "Choose a valid student record." };
  if (input.accountType !== "student" && input.accountType !== "parent") return { ok: false, error: "Choose a student or parent account type." };
  const supabase = await createClient();
  const { error } = await supabase.from("student_account_links").insert({ profile_id: profileId, student_id: input.studentId, account_type: input.accountType });
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("role") || message.includes("match")) return { ok: false, error: "The selected account's profile role does not match the account type." };
    if (message.includes("duplicate") || message.includes("unique")) return { ok: false, error: "That account is already linked, or the student already has a student login." };
    if (message.includes("foreign key")) return { ok: false, error: "The profile UUID or student record was not found." };
    if (message.includes("row-level security") || message.includes("permission")) return { ok: false, error: "Only an administrator can manage account links." };
    return { ok: false, error: "Unable to create this account link. Check the UUID and student record, then try again." };
  }
  revalidatePath("/admin/account-links"); revalidatePath("/student"); revalidatePath("/parent");
  return { ok: true };
}

export async function deleteStudentAccountLink(id: number): Promise<LinkResult> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "Invalid account link." };
  const supabase = await createClient();
  const { error } = await supabase.from("student_account_links").delete().eq("id", id);
  if (error) return { ok: false, error: error.message.toLowerCase().includes("row-level security") ? "Only an administrator can manage account links." : "Unable to remove this account link." };
  revalidatePath("/admin/account-links"); revalidatePath("/student"); revalidatePath("/parent");
  return { ok: true };
}

/** Admin-only teacher account association. The unique FK on teachers.user_id
 * enforces one account per teacher and one teacher per account in the database. */
export async function setTeacherAccountLink(input: { teacherId: number; profileId: string | null }): Promise<LinkResult> {
  await requireRole(["admin"]);
  if (!input || !Number.isSafeInteger(input.teacherId) || input.teacherId <= 0) return { ok: false, error: "Choose a valid teacher record." };
  if (input.profileId !== null && typeof input.profileId !== "string") return { ok: false, error: "Choose an existing teacher account." };
  const profileId = input.profileId?.trim() || null;
  if (profileId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) return { ok: false, error: "Choose an existing teacher account." };

  const supabase = await createClient();
  const { data: targetTeacher, error: targetTeacherError } = await supabase.from("teachers").select("id").eq("id", input.teacherId).maybeSingle();
  if (targetTeacherError || !targetTeacher) return { ok: false, error: "Teacher record not found or unavailable." };

  if (profileId) {
    // A scoped Admin API lookup proves Auth-user existence without exposing a
    // user listing or using service credentials in browser code.
    const admin = createAdminClient();
    const { data: authUserResult, error: authUserError } = await admin.auth.admin.getUserById(profileId);
    if (authUserError || !authUserResult.user || authUserResult.user.id !== profileId) return { ok: false, error: "No Supabase Auth user exists for that UUID." };

    const { data: profile, error: profileError } = await supabase.from("profiles").select("id,role").eq("id", profileId).maybeSingle();
    if (profileError || !profile || profile.id !== profileId) return { ok: false, error: "No profile exists for that Auth user." };
    if (profile.role !== "teacher") return { ok: false, error: "The selected account profile must have the teacher role." };
    const { data: existing, error: existingError } = await supabase.from("teachers").select("id").eq("user_id", profileId).maybeSingle();
    if (existingError) return { ok: false, error: "Unable to verify whether that account is already linked." };
    if (existing && existing.id !== input.teacherId) return { ok: false, error: "That teacher account is already linked to another teacher." };
  }

  const { data: teacher, error } = await supabase.from("teachers").update({ user_id: profileId }).eq("id", input.teacherId).select("id").maybeSingle();
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("duplicate") || message.includes("unique")) return { ok: false, error: "That teacher account is already linked to another teacher." };
    if (message.includes("foreign key")) return { ok: false, error: "That account no longer exists. Refresh and choose another account." };
    if (message.includes("row-level security") || message.includes("permission")) return { ok: false, error: "Only an administrator can manage teacher account links." };
    return { ok: false, error: "Unable to update this teacher account link." };
  }
  if (!teacher) return { ok: false, error: "Teacher record not found or unavailable." };
  revalidatePath("/admin/account-links");
  revalidatePath("/teacher");
  return { ok: true };
}
