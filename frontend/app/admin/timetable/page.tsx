import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import WeeklyTimetable, { Assignment, ClassItem, Entry, Period, Section, Year } from "@/app/timetable/WeeklyTimetable";

export default async function AdminTimetablePage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [yearsResult, classesResult, sectionsResult, periodsResult, assignmentsResult, entriesResult] = await Promise.all([
    supabase.from("academic_years").select("id,name,is_active").order("name", { ascending: false }),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,class_id,name").order("name"),
    supabase.from("timetable_periods").select("id,academic_year_id,period_number,name,start_time,end_time,period_type,is_active").order("period_number"),
    supabase.from("teacher_assignments").select("id,academic_year_id,class_id,section_id,subject_id,teacher_id"),
    supabase.from("timetable_entries").select("id,academic_year_id,class_id,section_id,day_of_week,period_id,subject_id,teacher_id"),
  ]);
  const failure = [yearsResult.error, classesResult.error, sectionsResult.error, periodsResult.error, assignmentsResult.error, entriesResult.error].find(Boolean);
  if (failure) return <main className="mx-auto max-w-5xl p-6"><h1 className="text-2xl font-bold text-slate-900">Unable to load timetable management</h1><p className="mt-2 rounded-lg bg-rose-50 p-4 text-sm text-rose-800">{failure.message}</p></main>;
  const assignmentRows = (assignmentsResult.data ?? []) as Omit<Assignment, "subject_name" | "teacher_name">[];
  const subjectIds = [...new Set(assignmentRows.map((row) => row.subject_id))];
  const teacherIds = [...new Set(assignmentRows.map((row) => row.teacher_id))];
  const [{ data: subjectRows, error: subjectError }, { data: teacherRows, error: teacherError }] = await Promise.all([
    subjectIds.length ? supabase.from("subjects").select("id,name").in("id", subjectIds) : Promise.resolve({ data: [], error: null }),
    teacherIds.length ? supabase.from("teachers").select("id,first_name,last_name").in("id", teacherIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (subjectError || teacherError) return <main className="mx-auto max-w-5xl p-6"><h1 className="text-2xl font-bold">Unable to load timetable options</h1><p role="alert" className="mt-2 text-rose-700">{subjectError?.message ?? teacherError?.message}</p></main>;
  const subjectMap = new Map((subjectRows ?? []).map((row) => [row.id, row.name]));
  const teacherMap = new Map((teacherRows ?? []).map((row) => [row.id, `${row.first_name} ${row.last_name ?? ""}`.trim()]));
  const assignments = assignmentRows.map((row) => ({ ...row, subject_name: subjectMap.get(row.subject_id) ?? "Unknown subject", teacher_name: teacherMap.get(row.teacher_id) ?? "Unknown teacher" }));
  return <WeeklyTimetable years={(yearsResult.data ?? []) as Year[]} classes={(classesResult.data ?? []) as ClassItem[]} sections={(sectionsResult.data ?? []) as Section[]} periods={(periodsResult.data ?? []) as Period[]} assignments={assignments} entries={(entriesResult.data ?? []) as Entry[]} />;
}
