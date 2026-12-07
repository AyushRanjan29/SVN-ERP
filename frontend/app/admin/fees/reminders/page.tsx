import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { nextFeeReminderDate } from "@/lib/fees/sms";
import ReminderAdmin from "./ReminderAdmin";

export default async function FeeRemindersPage({ searchParams }: { searchParams: Promise<{ date?: string; status?: string; class?: string; section?: string; page?: string; q?: string; studentsPage?: string }> }) {
  const mockConfigured = process.env.FEE_SMS_PROVIDER === "mock";
  const mockMode = mockConfigured && process.env.NODE_ENV !== "production";
  await requireRole(["admin"]); const params = await searchParams; const statuses = ["pending", "submitted", "delivered", "failed"] as const; const selectedStatus = statuses.find((status) => status === params.status); const page = Math.max(1, Number(params.page) || 1); const size = 50; const studentsPage = Math.max(1, Number(params.studentsPage) || 1); const supabase = await createClient();
  let logs = supabase.from("fee_reminder_admin_history").select("id,student_id,enrollment_id,fee_period,reminder_date,reminder_type,guardian_phone,outstanding_amount,template_id,provider_message_id,delivery_status,failure_reason,attempt_count,initiated_by,created_at,admission_number,first_name,last_name,class_id,section_id,academic_year_id,class_name,section_name,academic_year_name", { count: "exact" }).order("created_at", { ascending: false });
  if (params.date) logs = logs.eq("reminder_date", params.date); if (selectedStatus) logs = logs.eq("delivery_status", selectedStatus); if (params.class) logs = logs.eq("class_id", Number(params.class)); if (params.section) logs = logs.eq("section_id", Number(params.section));
  const studentSearch = String(params.q ?? "").trim().replace(/[^\p{L}\p{N}\s-]/gu, "").slice(0, 50);
  let studentQuery = supabase.from("students").select("id,admission_number,first_name,last_name,guardian_phone", { count: "exact" }).not("guardian_phone", "is", null).order("id", { ascending: false });
  if (studentSearch) studentQuery = studentQuery.or(`first_name.ilike.%${studentSearch}%,last_name.ilike.%${studentSearch}%,admission_number.ilike.%${studentSearch}%`);
  const [{ data: logRows, error, count }, { data: students, error: studentError, count: studentCount }, classes, sections] = await Promise.all([
    logs.range((page - 1) * size, page * size - 1),
    studentQuery.range((studentsPage - 1) * 50, studentsPage * 50 - 1),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,name,class_id").order("name"),
  ]);
  const { data: consents, error: consentError } = students?.length
    ? await supabase.from("fee_sms_consents").select("student_id,guardian_phone,consented,consented_at,updated_at").in("student_id", students.map((item) => item.id))
    : { data: [], error: null };
  const { data: activeYearRows, error: activeYearError } = await supabase.from("academic_years").select("id").eq("is_active", true);
  const activeYearIds = (activeYearRows ?? []).map((item) => item.id);
  const { data: enrollments, error: enrollmentError } = activeYearIds.length
    ? await supabase.from("enrollments").select("id,student_id").eq("status", "active").in("academic_year_id", activeYearIds)
    : { data: [], error: null };
  const enrollmentByStudent = Object.fromEntries((enrollments ?? []).map((item) => [item.student_id, item.id]));
  const failure = error ?? studentError ?? consentError ?? classes.error ?? sections.error ?? activeYearError ?? enrollmentError;
  const nextReminderDate = nextFeeReminderDate();
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold">Guardian SMS reminders</h1><div className={`mb-5 rounded-xl border p-4 text-sm ${mockMode ? "border-violet-200 bg-violet-50 text-violet-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{mockMode ? "DEVELOPMENT MOCK MODE: manual reminders are simulated and no SMS is sent. Mock mode is blocked in production." : mockConfigured ? "Mock SMS mode is configured but disabled in production. Set FEE_SMS_PROVIDER=msg91 and configure MSG91 before sending." : "MSG91 delivery requires server-side credentials, an approved DLT template and sender header, current guardian consent, and an active production scheduler. Configure these before sending."} Next scheduled date: {nextReminderDate} (Asia/Kolkata).</div>{failure ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Unable to load reminder records: {failure.message}</p> : <ReminderAdmin logs={logRows ?? []} count={count ?? 0} page={page} pageSize={size} students={students ?? []} studentCount={studentCount ?? 0} studentsPage={studentsPage} studentSearch={params.q ?? ""} consents={consents ?? []} classes={classes.data ?? []} sections={sections.data ?? []} filters={{ ...params, status: selectedStatus }} enrollmentByStudent={enrollmentByStudent} />}</div></main>;
}
