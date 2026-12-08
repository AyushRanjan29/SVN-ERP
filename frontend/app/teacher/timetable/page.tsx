import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import TeacherWeeklyTimetable from "./TeacherWeeklyTimetable";

export default async function TeacherTimetablePage() {
  await requireRole(["teacher"]);
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return <main className="p-6 text-rose-800">Your session has expired. Sign in again.</main>;
  const { data: teacher, error: teacherError } = await supabase.from("teachers").select("id").eq("user_id", user.id).maybeSingle();
  if (teacherError) return <main className="p-6 text-rose-800">Unable to load teacher profile: {teacherError.message}</main>;
  if (!teacher) return <main className="p-6 text-slate-700">No teacher profile is linked to your account.</main>;
  const { data: entries, error } = await supabase.from("timetable_entries").select("id,academic_year_id,class_id,section_id,day_of_week,period_id,subject_id,teacher_id").eq("teacher_id", teacher.id).order("day_of_week");
  if (error) return <main className="p-6 text-rose-800">Unable to load your timetable: {error.message}</main>;
  const values = entries ?? [];
  const ids = {
    years: [...new Set(values.map((row) => row.academic_year_id))], classes: [...new Set(values.map((row) => row.class_id))], sections: [...new Set(values.map((row) => row.section_id))], subjects: [...new Set(values.map((row) => row.subject_id))], periods: [...new Set(values.map((row) => row.period_id))],
  };
  const [yearsResult, classesResult, sectionsResult, subjectsResult, periodsResult] = await Promise.all([
    ids.years.length ? supabase.from("academic_years").select("id,name").in("id", ids.years) : Promise.resolve({ data: [], error: null }),
    ids.classes.length ? supabase.from("classes").select("id,name").in("id", ids.classes) : Promise.resolve({ data: [], error: null }),
    ids.sections.length ? supabase.from("sections").select("id,name").in("id", ids.sections) : Promise.resolve({ data: [], error: null }),
    ids.subjects.length ? supabase.from("subjects").select("id,name").in("id", ids.subjects) : Promise.resolve({ data: [], error: null }),
    ids.periods.length ? supabase.from("timetable_periods").select("id,academic_year_id,period_number,name,start_time,end_time,period_type,is_active").in("id", ids.periods) : Promise.resolve({ data: [], error: null }),
  ]);
  const lookupError = [yearsResult.error, classesResult.error, sectionsResult.error, subjectsResult.error, periodsResult.error].find(Boolean);
  if (lookupError) return <main className="p-6 text-rose-800">Unable to load timetable details: {lookupError.message}</main>;
  const yearMap = new Map((yearsResult.data ?? []).map((row) => [row.id, row.name]));
  const classMap = new Map((classesResult.data ?? []).map((row) => [row.id, row.name]));
  const sectionMap = new Map((sectionsResult.data ?? []).map((row) => [row.id, row.name]));
  const subjectMap = new Map((subjectsResult.data ?? []).map((row) => [row.id, row.name]));
  const periodMap = new Map((periodsResult.data ?? []).map((row) => [row.id, row]));
  const rows = values.flatMap((row) => { const period = periodMap.get(row.period_id); return period ? [{ ...row, year_name: yearMap.get(row.academic_year_id) ?? "Academic year", class_name: classMap.get(row.class_id) ?? "Class", section_name: sectionMap.get(row.section_id) ?? "Section", subject_name: subjectMap.get(row.subject_id) ?? "Subject", period }] : []; });
  return <TeacherWeeklyTimetable rows={rows} />;
}
