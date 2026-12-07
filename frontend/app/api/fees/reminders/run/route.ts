import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMsg91DeliveryStatuses, Msg91SubmissionUnknownError } from "@/lib/fees/providers/msg91";
import { feePeriodFor, indiaDateParts, normalizeIndianMobile, sendFeeSms } from "@/lib/fees/sms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.FEE_REMINDER_CRON_SECRET ?? process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !supplied) return false;
  const expected = Buffer.from(secret); const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

type RosterRow = { enrollment_id: number; student_id: number; academic_year_id: number; class_name: string; section_name: string; academic_year_name: string; first_name: string; last_name: string | null; due_date: string | null; outstanding: number };
type ReminderItem = { enrollmentId: number; studentId: number; period: string; amount: number; studentName: string; classSection: string; yearName: string };

async function runScheduledReminders(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.FEE_SMS_PROVIDER !== "msg91" || !process.env.MSG91_AUTH_KEY || !process.env.MSG91_FEE_TEMPLATE_ID || !process.env.SMS_PAYMENT_INSTRUCTIONS) return Response.json({ error: "MSG91 auth key, approved fee template, and payment instructions are required." }, { status: 503 });
  const { year, month, day } = indiaDateParts();
  const today = `${year}-${month}-${day}`;
  const supabase = createAdminClient();
  let statusesUpdated = 0;
  let statusSyncError: string | null = null;
  try {
    const previousDay = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) - 2));
    const startDate = `${previousDay.getUTCFullYear()}-${String(previousDay.getUTCMonth() + 1).padStart(2, "0")}-${String(previousDay.getUTCDate()).padStart(2, "0")}`;
    const statuses = await getMsg91DeliveryStatuses(startDate, today);
    const groupedStatuses = new Map<string, typeof statuses>();
    for (const status of statuses) groupedStatuses.set(status.requestId, [...(groupedStatuses.get(status.requestId) ?? []), status]);
    const idMap = new Map<string, (typeof statuses)[number]>();
    for (const [requestId, candidates] of groupedStatuses) {
      const terminal = candidates.filter((candidate) => candidate.status === "delivered" || candidate.status === "failed");
      const terminalTypes = new Set(terminal.map((candidate) => candidate.status));
      if (terminalTypes.size > 1) continue;
      idMap.set(requestId, terminal[0] ?? candidates[candidates.length - 1]);
    }
    const requestIds = [...idMap.keys()];
    for (let index = 0; index < requestIds.length; index += 100) {
      const { data: logs, error } = await supabase.from("fee_reminder_logs").select("id,provider_message_id,delivery_status").in("provider_message_id", requestIds.slice(index, index + 100));
      if (error) throw error;
      for (const log of logs ?? []) {
        const status = log.provider_message_id ? idMap.get(log.provider_message_id) : undefined;
        if (!status) continue;
        if (log.delivery_status === "delivered" || log.delivery_status === "failed") continue;
        const { data: updated, error: updateError } = await supabase.from("fee_reminder_logs").update({ delivery_status: status.status, failure_reason: status.failureReason, updated_at: new Date().toISOString() })
          .eq("id", log.id).eq("provider_message_id", status.requestId).in("delivery_status", ["pending", "submitted"]).select("id");
        if (updateError) throw updateError;
        statusesUpdated += updated?.length ?? 0;
      }
    }
  } catch (error) {
    statusSyncError = error instanceof Error ? error.message : "MSG91 status synchronization failed.";
  }
  if (day !== "01" && day !== "10") return Response.json({ status: "not_due", date: today, timezone: "Asia/Kolkata", statusesUpdated, statusSyncError });
  const reminderDate = `${year}-${month}-${day}`; const reminderType = day === "01" ? "first" : "tenth";
  try {
    const { data: activeYears, error: yearsError } = await supabase.from("academic_years").select("id").eq("is_active", true);
    if (yearsError) throw yearsError;
    const yearIds = (activeYears ?? []).map((row) => row.id);
    if (!yearIds.length) return Response.json({ status: "no_active_academic_year", date: reminderDate });
    const summary = { considered: 0, submitted: 0, failed: 0, pendingReview: 0, skipped: 0, skippedAmbiguousScope: 0, alreadyProcessed: 0, reconciliationNeeded: 0, reconciliationLogIds: [] as number[] };
    const grouped = new Map<string, ReminderItem>();
    let offset = 0; const fetchSize = 250;
    while (true) {
      const { data, error } = await supabase.from("fee_assignment_balances")
        .select("enrollment_id,student_id,academic_year_id,class_name,section_name,academic_year_name,first_name,last_name,due_date,outstanding")
        .in("academic_year_id", yearIds).gt("outstanding", 0).order("assignment_id", { ascending: true }).range(offset, offset + fetchSize - 1);
      if (error) throw error;
      const rows = (data ?? []) as RosterRow[];
      for (const row of rows) {
        const period = feePeriodFor(row.due_date, reminderDate); const key = `${row.student_id}:${period}:${row.enrollment_id}`;
        const item = grouped.get(key) ?? { enrollmentId: row.enrollment_id, studentId: row.student_id, period, amount: 0, studentName: `${row.first_name} ${row.last_name ?? ""}`.trim(), classSection: `${row.class_name}-${row.section_name}`, yearName: row.academic_year_name };
        item.amount += Number(row.outstanding);
        const classSection = `${row.class_name}-${row.section_name}`;
        if (!item.classSection.split(", ").includes(classSection)) item.classSection += `, ${classSection}`;
        grouped.set(key, item);
      }
      offset += rows.length;
      if (rows.length < fetchSize) break;
    }
    const items = [...grouped.values()];
    const enrollmentCounts = new Map<string, Set<number>>();
    for (const item of items) {
      const key = `${item.studentId}:${item.period}`;
      const enrollments = enrollmentCounts.get(key) ?? new Set<number>();
      enrollments.add(item.enrollmentId);
      enrollmentCounts.set(key, enrollments);
    }
    const ambiguousKeys = new Set([...enrollmentCounts].filter(([, ids]) => ids.size > 1).map(([key]) => key));
    const sendableItems = items.filter((item) => {
      if (!ambiguousKeys.has(`${item.studentId}:${item.period}`)) return true;
      summary.skippedAmbiguousScope += 1;
      return false;
    });
    summary.considered = items.length;
    for (let offsetItems = 0; offsetItems < items.length; offsetItems += 50) {
      const batch = sendableItems.slice(offsetItems, offsetItems + 50);
      const studentIds = [...new Set(batch.map((item) => item.studentId))];
      const [{ data: contacts, error: contactError }, { data: consentRows, error: consentError }] = await Promise.all([
        supabase.from("students").select("id,guardian_phone").in("id", studentIds),
        supabase.from("fee_sms_consents").select("student_id,guardian_phone,consented").in("student_id", studentIds).eq("consented", true),
      ]);
      if (contactError || consentError) throw contactError ?? consentError;
      const contactMap = new Map((contacts ?? []).map((item) => [item.id, item.guardian_phone as string | null]));
      const consentMap = new Map((consentRows ?? []).map((item) => [item.student_id, item]));
      for (const item of batch) {
        const consent = consentMap.get(item.studentId); const phone = normalizeIndianMobile(contactMap.get(item.studentId));
        const consentPhone = normalizeIndianMobile(consent?.guardian_phone);
        const skipReason = !phone ? "No valid registered guardian phone number." : !consent?.consented || consentPhone !== phone ? "No current opt-in consent for the registered guardian number." : null;
        if (skipReason) { summary.skipped += 1; continue; }
        const { data: claim, error: claimError } = await supabase.from("fee_reminder_logs").upsert({
          student_id: item.studentId, enrollment_id: item.enrollmentId, fee_period: item.period, reminder_date: reminderDate, reminder_type: reminderType,
          guardian_phone: phone, outstanding_amount: Number(item.amount.toFixed(2)), template_id: process.env.MSG91_FEE_TEMPLATE_ID,
          delivery_status: "pending", failure_reason: null, attempt_count: 1,
        }, { onConflict: "student_id,fee_period,reminder_date,reminder_type", ignoreDuplicates: true }).select("id").maybeSingle();
        if (claimError) throw claimError;
        if (!claim) { summary.alreadyProcessed += 1; continue; }
        let acceptedMessageId: string | null = null;
        try {
          const result = await sendFeeSms({ to: phone!, variables: {
            school_name: "Saraswati Vidya Niketan", student_name: item.studentName, class_section: item.classSection,
            academic_year: item.yearName,
            fee_period: new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${item.period}T00:00:00Z`)),
            outstanding_amount: Number(item.amount).toFixed(2),
          } });
          acceptedMessageId = result.messageId;
          const { data: saved, error } = await supabase.from("fee_reminder_logs").update({ delivery_status: result.status, provider_message_id: result.messageId, failure_reason: null, updated_at: new Date().toISOString() }).eq("id", claim.id).eq("delivery_status", "pending").select("id");
          if (error) throw error;
          if (!saved?.length) throw new Error("Reminder status changed before the accepted request was saved.");
          summary.submitted += 1;
        } catch (error) {
          const reason = error instanceof Error ? error.message.slice(0, 500) : "SMS adapter request failed.";
          const outcomeUnknown = error instanceof Msg91SubmissionUnknownError || acceptedMessageId !== null;
          const failureReason = acceptedMessageId ? `MSG91 accepted request ${acceptedMessageId}, but the application could not confirm the log update. Check provider logs before retrying. ${reason}`.slice(0, 500) : reason;
          const { data: persisted, error: updateError } = await supabase.from("fee_reminder_logs").update({ delivery_status: outcomeUnknown ? "pending" : "failed", provider_message_id: acceptedMessageId, failure_reason: failureReason, updated_at: new Date().toISOString() }).eq("id", claim.id).eq("delivery_status", "pending").select("id");
          if (updateError || !persisted?.length) {
            summary.reconciliationNeeded += 1;
            summary.reconciliationLogIds.push(claim.id);
          } else if (outcomeUnknown) summary.pendingReview += 1;
          else summary.failed += 1;
        }
      }
    }
    const reconciliationError = summary.reconciliationNeeded > 0 ? "One or more reminder log updates could not be confirmed. Review reconciliationLogIds and check MSG91 before retrying." : null;
    return Response.json({ date: reminderDate, reminderType, timezone: "Asia/Kolkata", statusesUpdated, statusSyncError, reconciliationError, ...summary });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Fee reminder job failed." }, { status: 500 });
  }
}

// Vercel Cron calls GET; POST is available to a secured external scheduler.
export async function GET(request: Request) { return runScheduledReminders(request); }
export async function POST(request: Request) { return runScheduledReminders(request); }
