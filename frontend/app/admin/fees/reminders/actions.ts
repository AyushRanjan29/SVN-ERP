"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { Msg91SubmissionUnknownError } from "@/lib/fees/providers/msg91";
import { feePeriodFor, indiaDateParts, normalizeIndianMobile, sendFeeSms } from "@/lib/fees/sms";

type FeeBalance = { assignment_id: number; enrollment_id: number; student_id: number; academic_year_id: number; academic_year_name: string; first_name: string; last_name: string | null; class_name: string; section_name: string; fee_name: string; due_date: string | null; outstanding: number };
type ReminderGroup = { feePeriod: string; balances: FeeBalance[] };

async function sendForEnrollment(enrollmentId: number, retryLogId?: number) {
  const supabase = await createClient();
  const { data: balances, error: balanceError } = await supabase.from("fee_assignment_balances")
    .select("assignment_id,enrollment_id,student_id,academic_year_id,academic_year_name,first_name,last_name,class_name,section_name,fee_name,due_date,outstanding")
    .eq("enrollment_id", enrollmentId).gt("outstanding", 0);
  if (balanceError) throw new Error(balanceError.message);
  const { data: activeYears, error: yearError } = await supabase.from("academic_years").select("id").eq("is_active", true);
  if (yearError) throw new Error(yearError.message);
  const currentBalances = ((balances ?? []) as FeeBalance[]).filter((row) => activeYears?.some((year) => year.id === row.academic_year_id));
  if (!currentBalances.length) throw new Error("This student has no outstanding fees in the active academic year.");
  const { year, month, day } = indiaDateParts(); const reminderDate = `${year}-${month}-${day}`;
  const groupsByPeriod = new Map<string, FeeBalance[]>();
  for (const row of currentBalances) {
    const period = feePeriodFor(row.due_date, reminderDate);
    const group = groupsByPeriod.get(period) ?? [];
    group.push(row);
    groupsByPeriod.set(period, group);
  }
  let targetGroups: ReminderGroup[] = [...groupsByPeriod].map(([feePeriod, rows]) => ({ feePeriod, balances: rows }));
  let retry: { id: number; fee_period: string; delivery_status: string; attempt_count: number | null; failure_reason: string | null; provider_message_id: string | null } | null = null;
  if (retryLogId) {
    const { data, error } = await supabase.from("fee_reminder_logs").select("id,fee_period,delivery_status,attempt_count,failure_reason,provider_message_id,enrollment_id").eq("id", retryLogId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || data.delivery_status !== "failed" || data.enrollment_id !== enrollmentId) throw new Error("Only a failed reminder for this enrollment can be retried.");
    retry = data;
    const priorFailure = (data.failure_reason ?? "").toLowerCase();
    if (["outcome is unknown", "delivery status is unknown", "timed out", "timeout", "connection failed", "did not confirm acceptance", "could not confirm the log update"].some((phrase) => priorFailure.includes(phrase))) {
      const reviewReason = "Submission outcome is ambiguous. Check MSG91 SMS Logs before changing this record or retrying.";
      const { error: reviewError } = await supabase.from("fee_reminder_logs").update({ delivery_status: "pending", failure_reason: reviewReason, updated_at: new Date().toISOString() }).eq("id", retryLogId).eq("delivery_status", "failed");
      if (reviewError) throw new Error(reviewError.message);
      revalidatePath("/admin/fees/reminders");
      throw new Error(reviewReason);
    }
    targetGroups = targetGroups.filter((group) => group.feePeriod === data.fee_period);
    if (!targetGroups.length) throw new Error("This reminder period no longer has an outstanding balance; review the record before retrying.");
  }

  let submittedCount = 0;
  let simulatedCount = 0;
  let alreadyLoggedCount = 0;
  for (const group of targetGroups) {
    const first = group.balances[0];
    const outstanding = Number(group.balances.reduce((sum, row) => sum + Number(row.outstanding), 0).toFixed(2));
    const [{ data: student, error: studentError }, { data: consent, error: consentError }] = await Promise.all([
      supabase.from("students").select("guardian_phone").eq("id", first.student_id).maybeSingle(),
      supabase.from("fee_sms_consents").select("guardian_phone,consented").eq("student_id", first.student_id).maybeSingle(),
    ]);
    if (studentError || consentError) throw new Error(studentError?.message ?? consentError?.message);
    const phone = normalizeIndianMobile(student?.guardian_phone);
    if (!phone) throw new Error("No valid registered guardian phone number.");
    if (!consent?.consented || normalizeIndianMobile(consent.guardian_phone) !== phone) throw new Error("No current consent for the registered guardian number.");

    let logId: number;
    if (retryLogId && retry) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Your session expired. Sign in and retry.");
      const nextAttempt = (retry.attempt_count ?? 0) + 1;
      const retryNote = retry.provider_message_id ? `Retrying confirmed failed provider request ${retry.provider_message_id}.` : "Retrying confirmed failed submission.";
      const { data: claimed, error: claimError } = await supabase.from("fee_reminder_logs").update({
        delivery_status: "pending", provider_message_id: null, outstanding_amount: outstanding, guardian_phone: phone,
        failure_reason: retryNote, attempt_count: nextAttempt, initiated_by: user.id, updated_at: new Date().toISOString(),
      }).eq("id", retryLogId).eq("delivery_status", "failed").select("id").maybeSingle();
      if (claimError) throw new Error(claimError.message);
      if (!claimed) throw new Error("This failed reminder is already being retried or has changed status.");
      logId = claimed.id;
      retry = null;
    } else {
      const { data: log, error } = await supabase.rpc("create_manual_fee_reminder", {
        p_student_id: first.student_id, p_enrollment_id: enrollmentId, p_fee_period: group.feePeriod, p_reminder_date: reminderDate,
        p_guardian_phone: phone, p_outstanding_amount: outstanding, p_template_id: process.env.FEE_SMS_PROVIDER === "msg91" ? process.env.MSG91_FEE_TEMPLATE_ID ?? null : null,
      });
      if (error?.code === "23505") {
        const { data: duplicate, error: duplicateError } = await supabase.from("fee_reminder_logs").select("enrollment_id")
          .eq("student_id", first.student_id).eq("fee_period", group.feePeriod).eq("reminder_date", reminderDate).eq("reminder_type", "manual").maybeSingle();
        if (duplicateError) throw new Error(duplicateError.message);
        if (!duplicate) throw new Error(error.message);
        if (duplicate?.enrollment_id === enrollmentId) { alreadyLoggedCount += 1; continue; }
        throw new Error("A manual reminder already exists for this student and fee period under another enrollment. The existing unique key cannot represent a second enrollment; review the records before sending.");
      }
      if (error) throw new Error(error.message);
      if (!log) throw new Error("Unable to create reminder log.");
      logId = (log as { id: number }).id;
    }

    let acceptedMessageId: string | null = null;
    try {
      const result = await sendFeeSms({ to: phone, variables: {
        school_name: "Saraswati Vidya Niketan", student_name: `${first.first_name} ${first.last_name ?? ""}`.trim(),
        class_section: `${first.class_name}-${first.section_name}`, academic_year: first.academic_year_name,
        fee_period: new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${group.feePeriod}T00:00:00Z`)),
        outstanding_amount: outstanding.toFixed(2),
      } });
      acceptedMessageId = result.messageId;
      const { data: updated, error } = await supabase.from("fee_reminder_logs").update({ delivery_status: result.status, provider_message_id: result.messageId, failure_reason: null, updated_at: new Date().toISOString() })
        .eq("id", logId).eq("delivery_status", "pending").select("id");
      if (error) throw error;
      if (!updated?.length) throw new Error("Reminder status changed before the accepted provider request was saved.");
      submittedCount += 1;
      if (result.provider === "mock") simulatedCount += 1;
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message.slice(0, 350) : "SMS delivery failed.";
      const outcomeUnknown = cause instanceof Msg91SubmissionUnknownError || acceptedMessageId !== null;
      const failureReason = acceptedMessageId ? `MSG91 accepted request ${acceptedMessageId}; log confirmation failed. Reconcile with provider logs before retry. ${reason}`.slice(0, 500) : reason;
      const { data: persisted, error: persistError } = await supabase.from("fee_reminder_logs").update({ delivery_status: outcomeUnknown ? "pending" : "failed", provider_message_id: acceptedMessageId, failure_reason: failureReason, updated_at: new Date().toISOString() }).eq("id", logId).eq("delivery_status", "pending").select("id");
      revalidatePath("/admin/fees/reminders");
      if (persistError || !persisted?.length) throw new Error(`Reconciliation required for reminder ${logId}: its status could not be saved${persistError ? ` (${persistError.message})` : " because its state changed"}. Do not resend until provider logs are checked.`);
      throw new Error(outcomeUnknown ? `Reminder ${logId} remains pending for provider reconciliation. ${reason}` : reason);
    }
  }
  revalidatePath("/admin/fees/reminders");
  revalidatePath("/admin/fees/students");
  return { submittedCount, simulatedCount, alreadyLoggedCount };
}

export async function sendManualFeeReminder(enrollmentId: number): Promise<
  | { ok: true; submittedCount: number; simulatedCount: number; alreadyLoggedCount: number }
  | { ok: false; error: string }
> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(enrollmentId) || enrollmentId <= 0) return { ok: false, error: "Choose a valid enrollment." };
  try {
    return { ok: true, ...(await sendForEnrollment(enrollmentId)) };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : "Manual reminder failed." };
  }
}

export async function retryFeeReminder(logId: number) {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(logId) || logId <= 0) throw new Error("Choose a valid reminder.");
  const supabase = await createClient();
  const { data: log, error } = await supabase.from("fee_reminder_logs").select("enrollment_id").eq("id", logId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!log) throw new Error("Reminder not found.");
  return sendForEnrollment(log.enrollment_id, logId);
}
