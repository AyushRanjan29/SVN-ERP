import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

function schoolDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
}

export default async function TeacherDashboard() {
  await requireRole(["teacher"]);
  const supabase = await createClient();
  const [{ data: { user } }, { data: years }, { data: notices, error: noticeError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("academic_years").select("id,name").eq("is_active", true).order("start_date", { ascending: false }).limit(1),
    supabase.from("notices").select("id,title,description,publication_date").eq("is_published", true).in("audience", ["all", "teachers"]).order("publication_date", { ascending: false }).limit(4),
  ]);
  if (!user) return <main className="p-6"><p role="alert" className="rounded-lg border border-rose-200 bg-white p-4 text-sm text-rose-700">Your session has expired. Sign in again.</p></main>;

  const { data: teacher, error: teacherError } = await supabase.from("teachers").select("id,first_name,last_name").eq("user_id", user.id).maybeSingle();
  if (teacherError || !teacher) return <main className="p-6"><p role="alert" className="rounded-lg border border-rose-200 bg-white p-4 text-sm text-rose-700">{teacherError?.message ?? "No teacher profile is linked to this account."}</p></main>;

  const year = years?.[0] ?? null;
  const today = schoolDate();
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }).format(new Date());
  const dayNumber = ({ Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 } as Record<string, number>)[weekday];
  const displayDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const [{ data: assignments, error: assignmentError }, { data: timetable, error: timetableError }, { data: homework, error: homeworkError }, { data: exams, error: examError }] = await Promise.all([
    supabase.from("teacher_assignments").select("class_id,section_id,subject_id,academic_year_id").eq("teacher_id", teacher.id),
    supabase.from("timetable_entries").select("id,academic_year_id,class_id,section_id,day_of_week,period_id,subject_id").eq("teacher_id", teacher.id).order("period_id"),
    supabase.from("homework_assignments").select("id,title,due_date,class_id,section_id,subject_id").eq("teacher_id", teacher.id).gte("due_date", today).order("due_date").limit(5),
    supabase.from("examinations").select("id,name,start_date,end_date,class_id,academic_year_id,status").gte("end_date", today).order("start_date").limit(30),
  ]);
  const assignmentRows = assignments ?? [];
  const relevantAssignments = assignmentRows.filter((item) => !year || item.academic_year_id === year.id);
  const allTimetable = timetable ?? [];
  const currentTimetable = allTimetable.filter((item) => item.day_of_week === dayNumber && (!year || item.academic_year_id === year.id));
  const assignmentClassIds = [...new Set(relevantAssignments.map((item) => item.class_id))];
  const assignmentSectionIds = [...new Set(relevantAssignments.map((item) => item.section_id))];
  const assignmentSubjectIds = [...new Set(relevantAssignments.map((item) => item.subject_id))];
  const todayPeriodIds = [...new Set(currentTimetable.map((item) => item.period_id))];
  const [classResult, sectionResult, subjectResult, periodResult, enrollmentResult] = await Promise.all([
    assignmentClassIds.length ? supabase.from("classes").select("id,name").in("id", [...new Set([...assignmentClassIds, ...currentTimetable.map((item) => item.class_id)])]) : Promise.resolve({ data: [], error: null }),
    assignmentSectionIds.length ? supabase.from("sections").select("id,name").in("id", [...new Set([...assignmentSectionIds, ...currentTimetable.map((item) => item.section_id)])]) : Promise.resolve({ data: [], error: null }),
    assignmentSubjectIds.length ? supabase.from("subjects").select("id,name").in("id", [...new Set([...assignmentSubjectIds, ...currentTimetable.map((item) => item.subject_id)])]) : Promise.resolve({ data: [], error: null }),
    todayPeriodIds.length ? supabase.from("timetable_periods").select("id,period_number,name,start_time,end_time").in("id", todayPeriodIds) : Promise.resolve({ data: [], error: null }),
    year && assignmentClassIds.length && assignmentSectionIds.length ? supabase.from("enrollments").select("id,class_id,section_id").eq("academic_year_id", year.id).eq("status", "active").in("class_id", assignmentClassIds).in("section_id", assignmentSectionIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const classMap = new Map((classResult.data ?? []).map((item) => [item.id, item.name]));
  const sectionMap = new Map((sectionResult.data ?? []).map((item) => [item.id, item.name]));
  const subjectMap = new Map((subjectResult.data ?? []).map((item) => [item.id, item.name]));
  const periodMap = new Map((periodResult.data ?? []).map((item) => [item.id, item]));
  const examRows = (exams ?? []).filter((exam) => relevantAssignments.some((assignment) => assignment.class_id === exam.class_id && assignment.academic_year_id === exam.academic_year_id));
  const homeworkRows = homework ?? [];

  const exactAssignmentKeys = new Set(relevantAssignments.map((item) => `${item.class_id}:${item.section_id}`));
  const enrollmentRows = (enrollmentResult.data ?? []).filter((item) => exactAssignmentKeys.has(`${item.class_id}:${item.section_id}`));
  const enrollmentKeys = new Map(enrollmentRows.map((item) => [item.id, `${item.class_id}:${item.section_id}`]));
  const attendanceRows: { enrollment_id: number; status: string }[] = [];
  let attendanceLoadFailed = Boolean(enrollmentResult.error);
  if (enrollmentRows.length) {
    for (let i = 0; i < enrollmentRows.length; i += 100) {
      const { data, error } = await supabase.from("attendance_records").select("enrollment_id,status").eq("attendance_date", today).in("enrollment_id", enrollmentRows.slice(i, i + 100).map((item) => item.id));
      attendanceLoadFailed ||= Boolean(error);
      attendanceRows.push(...(data ?? []));
    }
  }
  const markedClasses = new Set(attendanceRows.map((row) => enrollmentKeys.get(row.enrollment_id)).filter(Boolean));
  const teacherSections = [...new Map(relevantAssignments.map((item) => [`${item.class_id}:${item.section_id}`, item])).values()];
  const examsByDate = examRows.filter((exam) => exam.start_date >= today).slice(0, 5);
  const fullName = `${teacher.first_name} ${teacher.last_name ?? ""}`.trim();

  return <main className="min-h-screen bg-gray-50 px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Teacher workspace</p><h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">Good day, {fullName}</h1><p className="mt-1 text-sm text-slate-600">Your teaching schedule and items needing attention.</p></div><div className="text-left sm:text-right"><p className="text-sm font-semibold text-slate-800">{displayDate}</p><p className="mt-1 text-xs text-slate-500">Academic year · {year?.name ?? "Not configured"}</p></div></header>

    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Teaching summary"><TeacherStat label="Assigned sections" value={assignmentError ? "—" : String(teacherSections.length)} detail="Current academic year" /><TeacherStat label="Today's periods" value={timetableError ? "—" : String(currentTimetable.length)} detail="On your timetable" /><TeacherStat label="Attendance marked" value={enrollmentResult.error ? "—" : `${markedClasses.size}/${teacherSections.length}`} detail="Assigned sections today" /><TeacherStat label="Upcoming homework" value={homeworkError ? "—" : String(homeworkRows.length)} detail="With future due dates" /></section>

    <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-timetable"><TeacherHeading id="teacher-timetable" eyebrow="TODAY'S SCHEDULE" title="Teaching periods" aside={`${currentTimetable.length} periods`} />
        {timetableError || periodResult.error ? <p className="mt-4 text-sm text-rose-700">Unable to load today&apos;s timetable.</p> : currentTimetable.length ? <ol className="mt-4 divide-y divide-slate-100">{currentTimetable.map((item) => { const period = periodMap.get(item.period_id); return <li key={item.id} className="flex gap-4 py-3"><div className="w-24 shrink-0"><p className="text-sm font-semibold text-slate-800">{period ? `${period.start_time.slice(0, 5)}–${period.end_time.slice(0, 5)}` : "Period"}</p><p className="mt-1 text-xs text-slate-500">{period?.period_number ? `Period ${period.period_number}` : period?.name ?? "Schedule"}</p></div><div className="min-w-0 border-l-2 border-amber-400 pl-4"><p className="truncate text-sm font-semibold text-slate-900">{subjectMap.get(item.subject_id) ?? "Subject"}</p><p className="mt-1 text-xs text-slate-500">{classMap.get(item.class_id) ?? "Class"} · {sectionMap.get(item.section_id) ?? "Section"}</p></div></li>; })}</ol> : <EmptyTeacher text="No teaching periods are scheduled for today." />}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-attendance"><TeacherHeading id="teacher-attendance" eyebrow="CLASS REGISTER" title="Attendance check-in" aside="Today" />
        {assignmentError || attendanceLoadFailed ? <p className="mt-4 text-sm text-rose-700">Attendance summary is unavailable.</p> : teacherSections.length ? <ul className="mt-4 space-y-2">{teacherSections.map((item) => { const key = `${item.class_id}:${item.section_id}`; const completed = markedClasses.has(key); return <li key={key} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5"><span className="text-sm font-medium text-slate-800">{classMap.get(item.class_id) ?? "Class"} · {sectionMap.get(item.section_id) ?? "Section"}</span><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${completed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{completed ? "Recorded" : "Pending"}</span></li>; })}</ul> : <EmptyTeacher text="No current year class assignments are available." />}
        <p className="mt-4 text-xs text-slate-500">A section is recorded when at least one attendance record exists for its active enrollment today.</p>
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-homework"><TeacherHeading id="teacher-homework" eyebrow="PLANNING" title="Upcoming homework due dates" aside="Next five" />
        {homeworkError ? <p className="mt-4 text-sm text-rose-700">Homework summary is unavailable.</p> : homeworkRows.length ? <ul className="mt-3 divide-y divide-slate-100">{homeworkRows.map((item) => <li key={item.id} className="flex items-start justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-800">{item.title}</p><p className="mt-1 text-xs text-slate-500">{classMap.get(item.class_id) ?? "Class"} · {sectionMap.get(item.section_id) ?? "Section"} · {subjectMap.get(item.subject_id) ?? "Subject"}</p></div><time className="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">Due {item.due_date}</time></li>)}</ul> : <EmptyTeacher text="No upcoming homework due dates." />}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-exams"><TeacherHeading id="teacher-exams" eyebrow="ASSESSMENT" title="Upcoming examinations" aside="Assigned classes" />
        {examError ? <p className="mt-4 text-sm text-rose-700">Examination summary is unavailable.</p> : examsByDate.length ? <ul className="mt-3 divide-y divide-slate-100">{examsByDate.map((exam) => <li key={exam.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-800">{exam.name}</p><p className="mt-1 text-xs text-slate-500">{classMap.get(exam.class_id) ?? "Class"} · {exam.status}</p></div><time className="shrink-0 text-xs font-medium text-slate-600">{exam.start_date}</time></li>)}</ul> : <EmptyTeacher text="No upcoming examinations for your assigned classes." />}
      </section>
    </div>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-assignments"><TeacherHeading id="teacher-assignments" eyebrow="TEACHING LOAD" title="Assigned classes and subjects" aside={`${relevantAssignments.length} subject assignments`} />
      {assignmentError || classResult.error || sectionResult.error || subjectResult.error ? <p className="mt-4 text-sm text-rose-700">Assignment summary is unavailable.</p> : relevantAssignments.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[550px] text-left text-sm"><thead><tr><th className="px-3 py-2">Class</th><th className="px-3 py-2">Section</th><th className="px-3 py-2">Subject</th></tr></thead><tbody className="divide-y divide-slate-100">{relevantAssignments.map((item, index) => <tr key={`${item.class_id}-${item.section_id}-${item.subject_id}-${index}`}><td className="px-3 py-2.5">{classMap.get(item.class_id) ?? "Class"}</td><td className="px-3 py-2.5">{sectionMap.get(item.section_id) ?? "Section"}</td><td className="px-3 py-2.5 font-medium">{subjectMap.get(item.subject_id) ?? "Subject"}</td></tr>)}</tbody></table></div> : <EmptyTeacher text="No teaching assignments found for the current academic year." />}
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="teacher-notices"><TeacherHeading id="teacher-notices" eyebrow="SCHOOL UPDATES" title="Notices for teachers" aside="Recently published" />
      {noticeError ? <p className="mt-4 text-sm text-rose-700">Teacher notices are unavailable.</p> : notices?.length ? <div className="mt-3 grid gap-3 md:grid-cols-2">{notices.map((notice) => <article key={notice.id} className="rounded-lg bg-slate-50 p-4"><div className="flex items-start justify-between gap-3"><h3 className="text-sm font-semibold text-slate-800">{notice.title}</h3><time className="shrink-0 text-xs text-slate-500">{notice.publication_date}</time></div><p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-600">{notice.description}</p></article>)}</div> : <EmptyTeacher text="No published notices for teachers." />}
    </section>
    <p className="text-xs text-slate-500">Schedule and task summaries are scoped to your linked teacher profile and current academic year. Summary date: {today}.</p>
  </div></main>;
}

function TeacherStat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="rounded-lg border border-slate-200 border-l-[3px] border-l-[#D97707] bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 font-mono text-2xl font-semibold text-slate-900">{value}</p><p className="mt-1 text-[11px] text-slate-500">{detail}</p></article>;
}

function TeacherHeading({ id, eyebrow, title, aside }: { id: string; eyebrow: string; title: string; aside: string }) {
  return <header className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold tracking-[.13em] text-amber-700">{eyebrow}</p><h2 id={id} className="mt-1 text-lg font-bold text-slate-900">{title}</h2></div><span className="text-xs text-slate-500">{aside}</span></header>;
}

function EmptyTeacher({ text }: { text: string }) {
  return <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">{text}</p>;
}
