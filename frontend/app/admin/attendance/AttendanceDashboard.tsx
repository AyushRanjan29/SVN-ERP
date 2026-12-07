import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Enrollment = { id: number; student_id: number; class_id: number; section_id: number };
type AttendanceStatus = "present" | "absent" | "late" | "leave" | "half_day";
type Attendance = { enrollment_id: number; status: AttendanceStatus };
type Group = { classId: number; sectionId: number; students: number; recorded: number; present: number; absent: number; late: number; leave: number; half_day: number };

function schoolDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
}

export default async function AttendanceDashboard() {
  const supabase = await createClient();
  const date = schoolDate();
  const { data: years, error: yearError } = await supabase.from("academic_years").select("id").eq("is_active", true);
  if (yearError) return <DashboardError message={yearError.message} />;
  const yearIds = (years ?? []).map((year) => year.id);
  if (!yearIds.length) return <DashboardEmpty date={date} message="There is no active academic year. Set an active year to show the school attendance summary." />;

  const enrollments: Enrollment[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase.from("enrollments").select("id, student_id, class_id, section_id")
      .in("academic_year_id", yearIds).eq("status", "active").order("id").range(from, from + 499);
    if (error) return <DashboardError message={error.message} />;
    const batch = (data ?? []) as Enrollment[];
    enrollments.push(...batch);
    if (batch.length < 500) break;
  }
  if (!enrollments.length) return <DashboardEmpty date={date} message="No active student enrollments were found for the active academic year." />;

  const records: Attendance[] = [];
  const enrollmentIds = enrollments.map((item) => item.id);
  for (let index = 0; index < enrollmentIds.length; index += 100) {
    const batchIds = enrollmentIds.slice(index, index + 100);
    for (let from = 0; ; from += 500) {
      const { data, error } = await supabase.from("attendance_records").select("enrollment_id, status")
        .eq("attendance_date", date).in("enrollment_id", batchIds).order("id").range(from, from + 499);
      if (error) return <DashboardError message={error.message} />;
      const batch = (data ?? []) as Attendance[];
      records.push(...batch);
      if (batch.length < 500) break;
    }
  }

  const groups = new Map<string, Group>();
  for (const enrollment of enrollments) {
    const key = `${enrollment.class_id}:${enrollment.section_id}`;
    const group = groups.get(key) ?? { classId: enrollment.class_id, sectionId: enrollment.section_id, students: 0, recorded: 0, present: 0, absent: 0, late: 0, leave: 0, half_day: 0 };
    group.students += 1;
    groups.set(key, group);
  }
  const groupByEnrollment = new Map(enrollments.map((item) => [`${item.id}`, `${item.class_id}:${item.section_id}`]));
  const totals = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0 };
  for (const record of records) {
    const key = groupByEnrollment.get(String(record.enrollment_id));
    const group = key ? groups.get(key) : undefined;
    if (!group) continue;
    group.recorded += 1;
    group[record.status] += 1;
    totals[record.status] += 1;
  }
  const [classResult, sectionResult] = await Promise.all([
    supabase.from("classes").select("id, name").in("id", [...new Set([...groups.values()].map((item) => item.classId))]),
    supabase.from("sections").select("id, name").in("id", [...new Set([...groups.values()].map((item) => item.sectionId))]),
  ]);
  if (classResult.error || sectionResult.error) return <DashboardError message={classResult.error?.message ?? sectionResult.error?.message ?? "Unable to load class summaries."} />;

  const classNames = new Map((classResult.data ?? []).map((item) => [item.id, item.name]));
  const sectionNames = new Map((sectionResult.data ?? []).map((item) => [item.id, item.name]));
  const totalStudents = new Set(enrollments.map((item) => item.student_id)).size;
  const presentRate = records.length ? Math.round(((totals.present + totals.late) / records.length) * 100) : 0;
  const unmarked = Math.max(0, enrollments.length - records.length);

  return <section className="mb-8 space-y-5" aria-labelledby="today-attendance-heading">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-600">Administrator overview</p><h2 id="today-attendance-heading" className="mt-1 text-2xl font-bold text-slate-950">Today’s attendance · {date}</h2><p className="mt-1 text-sm text-slate-500">Attendance rate counts Present and Late over saved attendance records; other marked statuses count zero.</p></div><div className="flex gap-2"><Link href="#record-attendance" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Take attendance</Link><Link href="#attendance-reports" className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">View reports</Link></div></div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"><SummaryCard label="Total students" value={totalStudents} /><SummaryCard label="Present" value={totals.present} /><SummaryCard label="Absent" value={totals.absent} /><SummaryCard label="Late" value={totals.late} /><SummaryCard label="Unmarked" value={unmarked} /><SummaryCard label="Attendance rate" value={`${presentRate}%`} /></div>
    {records.length === 0 ? <DashboardEmpty date={date} message={`${enrollments.length} enrolled students are currently unmarked. Record today’s attendance to populate the class summary.`} /> : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Class</th><th className="p-3">Section</th><th className="p-3">Enrolled</th><th className="p-3">Recorded</th><th className="p-3">Present</th><th className="p-3">Absent</th><th className="p-3">Late</th><th className="p-3">Rate</th></tr></thead><tbody className="divide-y divide-slate-100">{[...groups.values()].sort((a, b) => (classNames.get(a.classId) ?? "").localeCompare(classNames.get(b.classId) ?? "") || (sectionNames.get(a.sectionId) ?? "").localeCompare(sectionNames.get(b.sectionId) ?? "")).map((group) => <tr key={`${group.classId}:${group.sectionId}`}><td className="p-3 font-medium">{classNames.get(group.classId) ?? "Class"}</td><td className="p-3">{sectionNames.get(group.sectionId) ?? "Section"}</td><td className="p-3">{group.students}</td><td className="p-3">{group.recorded}</td><td className="p-3">{group.present}</td><td className="p-3">{group.absent}</td><td className="p-3">{group.late}</td><td className="p-3">{group.recorded ? `${Math.round(((group.present + group.late) / group.recorded) * 100)}%` : "—"}</td></tr>)}</tbody></table></div>}
  </section>;
}

function SummaryCard({ label, value }: { label: string; value: number | string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>;
}

function DashboardEmpty({ date, message }: { date: string; message: string }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600"><p className="font-semibold text-slate-800">No attendance summary for {date}</p><p className="mt-1">{message}</p></div>;
}

function DashboardError({ message }: { message: string }) {
  return <p role="alert" className="mb-6 rounded-xl border border-rose-200 bg-white p-4 text-sm text-rose-700">Unable to load today’s attendance summary: {message}</p>;
}
