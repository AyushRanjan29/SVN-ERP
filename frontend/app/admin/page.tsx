import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/fees/data";

const money = (value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function schoolDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
}

export default async function AdminDashboard() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [{ data: { user } }, yearResult, studentCount, teacherCount, classCount] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("academic_years").select("id,name").eq("is_active", true).order("start_date", { ascending: false }).limit(1),
    supabase.from("students").select("id", { count: "exact", head: true }),
    supabase.from("teachers").select("id", { count: "exact", head: true }),
    supabase.from("classes").select("id", { count: "exact", head: true }),
  ]);
  const year = yearResult.data?.[0] ?? null;
  const today = schoolDate();
  const displayDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  const [enrollmentResult, feeRowsResult, examResult, publishedExamResult, noticeResult] = await Promise.all([
    year ? supabase.from("enrollments").select("id,student_id").eq("academic_year_id", year.id).eq("status", "active") : Promise.resolve({ data: [], error: null }),
    year ? fetchAllPages((from, to) => supabase.from("fee_assignment_balances").select("total_payable,total_paid,outstanding").eq("academic_year_id", year.id).order("assignment_id").range(from, to)).then((data) => ({ data, error: null })).catch((error: unknown) => ({ data: null, error: { message: error instanceof Error ? error.message : "Unable to load fee totals." } })) : Promise.resolve({ data: [], error: null }),
    supabase.from("examinations").select("id,name,start_date,end_date,status,results_published_at").gte("end_date", today).order("start_date").limit(5),
    supabase.from("examinations").select("id", { count: "exact", head: true }).not("results_published_at", "is", null),
    supabase.from("notices").select("id,title,description,publication_date").eq("is_published", true).in("audience", ["all", "parents", "students", "teachers"]).lte("publication_date", today).order("publication_date", { ascending: false }).limit(4),
  ]);

  const enrollments = enrollmentResult.data ?? [];
  const attendanceRows: { status: string }[] = [];
  let attendanceLoadFailed = Boolean(enrollmentResult.error);
  if (enrollments.length) {
    for (let i = 0; i < enrollments.length; i += 100) {
      const { data, error } = await supabase.from("attendance_records").select("status").eq("attendance_date", today).in("enrollment_id", enrollments.slice(i, i + 100).map((row) => row.id));
      attendanceLoadFailed ||= Boolean(error);
      attendanceRows.push(...(data ?? []));
    }
  }
  const attendance = attendanceRows.reduce((totals, row) => {
    totals[row.status] = (totals[row.status] ?? 0) + 1;
    return totals;
  }, {} as Record<string, number>);
  const present = attendance.present ?? 0;
  const late = attendance.late ?? 0;
  const absent = attendance.absent ?? 0;
  const marked = attendanceRows.length;
  const rate = marked ? Math.round(((present + late) / marked) * 100) : 0;
  const feeRows = feeRowsResult.data ?? [];
  const feeTotals = feeRows.reduce((totals, row) => ({
    assigned: totals.assigned + Number(row.total_payable ?? 0),
    collected: totals.collected + Number(row.total_paid ?? 0),
    outstanding: totals.outstanding + Number(row.outstanding ?? 0),
  }), { assigned: 0, collected: 0, outstanding: 0 });
  const exams = examResult.data ?? [];
  const metadataName = user?.user_metadata?.full_name ?? user?.user_metadata?.name;
  const welcome = typeof metadataName === "string" && metadataName.trim() ? metadataName.trim() : "Administrator";

  return <main className="min-h-screen bg-gray-50 px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Administrator overview</p><h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">Welcome, {welcome}</h1><p className="mt-1 text-sm text-slate-600">A snapshot of school operations for today.</p></div>
      <div className="text-left sm:text-right"><p className="text-sm font-semibold text-slate-800">{displayDate}</p><p className="mt-1 text-xs text-slate-500">Academic year · {year?.name ?? "Not configured"}</p></div>
    </header>

    <section aria-label="School statistics" className="grid grid-cols-2 gap-3 xl:grid-cols-5">
      <Stat label="Total students" value={studentCount.count?.toLocaleString("en-IN") ?? "—"} detail="Student records" accent="navy" />
      <Stat label="Total teachers" value={teacherCount.count?.toLocaleString("en-IN") ?? "—"} detail="Teacher records" accent="amber" />
      <Stat label="Total classes" value={classCount.count?.toLocaleString("en-IN") ?? "—"} detail="Configured classes" accent="blue" />
      <Stat label="Today's attendance" value={attendanceLoadFailed ? "—" : marked ? `${rate}%` : "—"} detail={attendanceLoadFailed ? "Summary unavailable" : marked ? `${marked} records · ${Math.max(0, enrollments.length - marked)} unmarked` : "No records yet"} accent="green" />
      <Stat label="Pending fees" value={feeRowsResult.error ? "—" : money(feeTotals.outstanding)} detail={feeRowsResult.error ? "Summary unavailable" : `${money(feeTotals.collected)} collected this year`} accent="rose" />
    </section>

    <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="attendance-overview">
        <SectionHeading eyebrow="TODAY" title="Attendance overview" aside={attendanceLoadFailed ? "Unavailable" : marked ? `${rate}% present / late` : "Awaiting register"} id="attendance-overview" />
        <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100" aria-label={attendanceLoadFailed ? "Attendance summary unavailable" : `Attendance status: ${present} present, ${absent} absent, ${late} late`}>
          {marked > 0 && <><span className="bg-emerald-500" style={{ width: `${(present / marked) * 100}%` }} /><span className="bg-rose-400" style={{ width: `${(absent / marked) * 100}%` }} /><span className="bg-amber-400" style={{ width: `${(late / marked) * 100}%` }} /></>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><MiniStat label="Present" value={attendanceLoadFailed ? "—" : present} tone="green" /><MiniStat label="Absent" value={attendanceLoadFailed ? "—" : absent} tone="rose" /><MiniStat label="Late" value={attendanceLoadFailed ? "—" : late} tone="amber" /><MiniStat label="Unmarked" value={attendanceLoadFailed ? "—" : Math.max(0, enrollments.length - marked)} tone="slate" /></div>
        <p className="mt-4 text-xs text-slate-500">Active enrollments: {enrollments.length.toLocaleString("en-IN")} · Attendance rate uses present and late records.</p>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="fee-overview">
        <SectionHeading eyebrow="ACTIVE ACADEMIC YEAR" title="Fee collection" aside={feeRowsResult.error ? "Unavailable" : `${feeRows.length.toLocaleString("en-IN")} fee assignments`} id="fee-overview" />
        <div className="mt-5 grid grid-cols-3 gap-3"><MoneyStat label="Assigned" value={feeRowsResult.error ? "—" : money(feeTotals.assigned)} /><MoneyStat label="Collected" value={feeRowsResult.error ? "—" : money(feeTotals.collected)} /><MoneyStat label="Outstanding" value={feeRowsResult.error ? "—" : money(feeTotals.outstanding)} /></div>
        {!feeRowsResult.error && <><div className="mt-5 flex items-center justify-between text-xs text-slate-500"><span>Collection progress</span><span>{feeTotals.assigned ? Math.round((feeTotals.collected / feeTotals.assigned) * 100) : 0}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${feeTotals.assigned ? Math.min(100, (feeTotals.collected / feeTotals.assigned) * 100) : 0}%` }} /></div></>}
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="examination-overview"><SectionHeading eyebrow="ACADEMICS" title="Upcoming examinations" aside={`${exams.length} upcoming · ${publishedExamResult.count ?? "—"} results released`} id="examination-overview" />
        {examResult.error ? <p className="mt-4 text-sm text-rose-700">Examination summary is unavailable.</p> : exams.length ? <ul className="mt-3 divide-y divide-slate-100">{exams.map((exam) => <li key={exam.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold text-slate-800">{exam.name}</p><p className="mt-1 text-xs text-slate-500">{exam.start_date} – {exam.end_date}</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold capitalize text-blue-800">{exam.status}</span></li>)}</ul> : <EmptyState text="No upcoming examinations are scheduled." />}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="notice-overview"><SectionHeading eyebrow="SCHOOL UPDATES" title="Recently published notices" aside={`${noticeResult.data?.length ?? 0} recent`} id="notice-overview" />
        {noticeResult.error ? <p className="mt-4 text-sm text-rose-700">Notice summary is unavailable.</p> : noticeResult.data?.length ? <ul className="mt-3 divide-y divide-slate-100">{noticeResult.data.map((notice) => <li key={notice.id} className="py-3"><div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold text-slate-800">{notice.title}</p><time className="shrink-0 text-xs text-slate-500">{notice.publication_date}</time></div><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{notice.description}</p></li>)}</ul> : <EmptyState text="There are no published notices yet." />}
      </section>
    </div>
    <p className="text-xs text-slate-500">Counts reflect records currently available to the administrator account. Summary date: {today}.</p>
  </div></main>;
}

function Stat({ label, value, detail, accent }: { label: string; value: string; detail: string; accent: "navy" | "amber" | "blue" | "green" | "rose" }) {
  const colors = { navy: "border-l-[#13294B]", amber: "border-l-amber-500", blue: "border-l-blue-500", green: "border-l-emerald-500", rose: "border-l-rose-500" };
  return <article className={`min-w-0 rounded-lg border border-slate-200 border-l-[3px] ${colors[accent]} bg-white p-4 shadow-sm`}><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 truncate font-mono text-xl font-semibold text-slate-900 sm:text-2xl">{value}</p><p className="mt-1 truncate text-[11px] text-slate-500">{detail}</p></article>;
}

function SectionHeading({ eyebrow, title, aside, id }: { eyebrow: string; title: string; aside: string; id: string }) {
  return <header className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold tracking-[.13em] text-amber-700">{eyebrow}</p><h2 id={id} className="mt-1 text-lg font-bold text-slate-900">{title}</h2></div><span className="text-xs text-slate-500">{aside}</span></header>;
}

function MiniStat({ label, value, tone }: { label: string; value: number | string; tone: "green" | "rose" | "amber" | "slate" }) {
  const colors = { green: "text-emerald-700", rose: "text-rose-700", amber: "text-amber-700", slate: "text-slate-700" };
  return <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className={`mt-1 text-lg font-semibold ${colors[tone]}`}>{typeof value === "number" ? value.toLocaleString("en-IN") : value}</p></div>;
}

function MoneyStat({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 truncate text-sm font-semibold text-slate-900 sm:text-base">{value}</p></div>;
}

function EmptyState({ text }: { text: string }) {
  return <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">{text}</p>;
}
