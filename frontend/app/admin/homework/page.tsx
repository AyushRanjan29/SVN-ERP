import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import HomeworkManagementDashboard, { type HomeworkRow } from "@/app/homework/HomeworkManagementDashboard";

export default async function AdminHomeworkPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [homeworkResult, assignmentResult, yearsResult, classesResult, sectionsResult, subjectsResult, teachersResult] = await Promise.all([
    supabase.from("homework_assignments").select("id,academic_year_id,class_id,section_id,subject_id,teacher_id,title,description,assigned_date,due_date,created_at,updated_at").order("assigned_date", { ascending: false }),
    supabase.from("teacher_assignments").select("id,academic_year_id,class_id,section_id,subject_id,teacher_id"),
    supabase.from("academic_years").select("id,name,is_active").order("start_date", { ascending: false }),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,name,class_id").order("name"),
    supabase.from("subjects").select("id,name").order("name"),
    supabase.from("teachers").select("id,first_name,last_name").order("first_name"),
  ]);
  const failure = [homeworkResult.error, assignmentResult.error, yearsResult.error, classesResult.error, sectionsResult.error, subjectsResult.error, teachersResult.error].find(Boolean);
  if (failure) return <main className="p-6"><div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Unable to load homework. Confirm the Phase 9 migration is installed, then refresh. {failure.message}</div></main>;

  const years = yearsResult.data ?? [];
  const classes = classesResult.data ?? [];
  const sections = sectionsResult.data ?? [];
  const subjects = subjectsResult.data ?? [];
  const teachers = teachersResult.data ?? [];
  const yearMap = new Map(years.map((item) => [item.id, item.name]));
  const classMap = new Map(classes.map((item) => [item.id, item.name]));
  const sectionMap = new Map(sections.map((item) => [item.id, item.name]));
  const subjectMap = new Map(subjects.map((item) => [item.id, item.name]));
  const teacherMap = new Map(teachers.map((item) => [item.id, `${item.first_name} ${item.last_name ?? ""}`.trim()]));
  const homework: HomeworkRow[] = (homeworkResult.data ?? []).map((item) => ({
    ...item,
    teacher_name: teacherMap.get(item.teacher_id) ?? "Unknown teacher",
    year_name: yearMap.get(item.academic_year_id) ?? "Unknown year",
    class_name: classMap.get(item.class_id) ?? "Unknown class",
    section_name: sectionMap.get(item.section_id) ?? "Unknown section",
    subject_name: subjectMap.get(item.subject_id) ?? "Unknown subject",
  }));

  return <HomeworkManagementDashboard role="admin" homework={homework} years={years} classes={classes} sections={sections} subjects={subjects} teachers={teachers.map((item) => ({ id: item.id, name: `${item.first_name} ${item.last_name ?? ""}`.trim() }))} assignments={assignmentResult.data ?? []} />;
}
