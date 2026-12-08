import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import HomeworkManagementDashboard, { type HomeworkRow } from "@/app/homework/HomeworkManagementDashboard";

export default async function TeacherHomeworkPage() {
  await requireRole(["teacher"]);
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return <main className="p-6 text-rose-700">Your session has expired. Sign in again.</main>;
  const { data: teacher, error: teacherError } = await supabase.from("teachers").select("id").eq("user_id", user.id).maybeSingle();
  if (teacherError) return <main className="p-6"><div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Unable to load teacher profile: {teacherError.message}</div></main>;
  if (!teacher) return <main className="p-6 text-slate-700">No teacher profile is linked to your account.</main>;

  const [homeworkResult, assignmentResult, yearsResult, classesResult, sectionsResult, subjectsResult] = await Promise.all([
    supabase.from("homework_assignments").select("id,academic_year_id,class_id,section_id,subject_id,teacher_id,title,description,assigned_date,due_date,created_at,updated_at").eq("teacher_id", teacher.id).order("due_date"),
    supabase.from("teacher_assignments").select("id,academic_year_id,class_id,section_id,subject_id,teacher_id").eq("teacher_id", teacher.id),
    supabase.from("academic_years").select("id,name,is_active").order("start_date", { ascending: false }),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,name,class_id").order("name"),
    supabase.from("subjects").select("id,name").order("name"),
  ]);
  const failure = [homeworkResult.error, assignmentResult.error, yearsResult.error, classesResult.error, sectionsResult.error, subjectsResult.error].find(Boolean);
  if (failure) return <main className="p-6"><div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Unable to load homework. Confirm the Phase 9 migration is installed, then refresh. {failure.message}</div></main>;

  const years = yearsResult.data ?? [];
  const classes = classesResult.data ?? [];
  const sections = sectionsResult.data ?? [];
  const subjects = subjectsResult.data ?? [];
  const yearMap = new Map(years.map((item) => [item.id, item.name]));
  const classMap = new Map(classes.map((item) => [item.id, item.name]));
  const sectionMap = new Map(sections.map((item) => [item.id, item.name]));
  const subjectMap = new Map(subjects.map((item) => [item.id, item.name]));
  const homework: HomeworkRow[] = (homeworkResult.data ?? []).map((item) => ({
    ...item,
    teacher_name: "You",
    year_name: yearMap.get(item.academic_year_id) ?? "Unknown year",
    class_name: classMap.get(item.class_id) ?? "Unknown class",
    section_name: sectionMap.get(item.section_id) ?? "Unknown section",
    subject_name: subjectMap.get(item.subject_id) ?? "Unknown subject",
  }));

  return <HomeworkManagementDashboard role="teacher" homework={homework} years={years} classes={classes} sections={sections} subjects={subjects} teachers={[]} assignments={assignmentResult.data ?? []} />;
}
