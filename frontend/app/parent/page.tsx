import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { loadStudentPortalData } from "@/lib/portal/studentData";
import PortalDashboard from "@/app/portal/PortalDashboard";

type Props = { searchParams: Promise<{ studentId?: string }> };

export default async function ParentDashboard({ searchParams }: Props) {
  await requireRole(["parent"]);
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return <PortalError message="Your session has expired. Sign in again." />;
  const { data: links, error: linkError } = await supabase.from("student_account_links").select("student_id")
    .eq("profile_id", user.id).eq("account_type", "parent").order("student_id");
  if (linkError) return <PortalError message="Unable to load linked children. Please try again." />;
  const linkedIds = [...new Set((links ?? []).map((item) => item.student_id))];
  if (!linkedIds.length) return <main className="min-h-screen bg-slate-50 p-6"><div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-white p-6"><h1 className="text-xl font-bold">No children linked</h1><p className="mt-2 text-sm text-slate-600">Ask a school administrator to verify your account and create the parent-student link. A phone number or admission number alone cannot grant portal access.</p></div></main>;

  const [{ data: students, error: studentError }, { data: enrollments, error: enrollmentError }] = await Promise.all([
    supabase.from("students").select("id,admission_number,first_name,last_name").in("id", linkedIds).order("first_name"),
    supabase.from("enrollments").select("id,student_id,class_id,section_id,academic_year_id,enrollment_date,status").in("student_id", linkedIds).eq("status", "active").order("enrollment_date", { ascending: false }),
  ]);
  if (studentError || enrollmentError) return <PortalError message="Unable to load child details. Please try again." />;
  const enrollmentRows = enrollments ?? [];
  const yearsIds = [...new Set(enrollmentRows.map((item) => item.academic_year_id))];
  const classIds = [...new Set(enrollmentRows.map((item) => item.class_id))];
  const sectionIds = [...new Set(enrollmentRows.map((item) => item.section_id))];
  const [yearsResult, classesResult, sectionsResult] = await Promise.all([
    yearsIds.length ? supabase.from("academic_years").select("id,name,is_active").in("id", yearsIds) : Promise.resolve({ data: [], error: null }),
    classIds.length ? supabase.from("classes").select("id,name").in("id", classIds) : Promise.resolve({ data: [], error: null }),
    sectionIds.length ? supabase.from("sections").select("id,name,class_id").in("id", sectionIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const lookupError = yearsResult.error ?? classesResult.error ?? sectionsResult.error;
  if (lookupError) return <PortalError message="Unable to load child enrollment details. Please try again." />;
  const yearMap = new Map((yearsResult.data ?? []).map((item) => [item.id, item]));
  const classMap = new Map((classesResult.data ?? []).map((item) => [item.id, item.name]));
  const sectionMap = new Map((sectionsResult.data ?? []).map((item) => [item.id, item.name]));
  const children = (students ?? []).map((student) => {
    const enrollment = enrollmentRows.find((item) => item.student_id === student.id && yearMap.get(item.academic_year_id)?.is_active) ?? enrollmentRows.find((item) => item.student_id === student.id);
    return {
      id: student.id,
      name: `${student.first_name} ${student.last_name ?? ""}`.trim(),
      admissionNumber: student.admission_number,
      className: enrollment ? classMap.get(enrollment.class_id) ?? "Class" : "No active class",
      sectionName: enrollment ? sectionMap.get(enrollment.section_id) ?? "Section" : "",
      yearName: enrollment ? yearMap.get(enrollment.academic_year_id)?.name ?? "Academic year" : "No active enrollment",
    };
  });
  const selectedParam = params.studentId ? Number(params.studentId) : children[0]?.id;
  const selected = Number.isSafeInteger(selectedParam) ? children.find((item) => item.id === selectedParam) : undefined;
  const selectedChild = selected ?? children[0];
  if (!selectedChild) return <PortalError message="No linked student records are available to this account." />;

  const [result, transportResult, noticesResult] = await Promise.all([
    loadStudentPortalData(supabase, selectedChild.id, { subjectNamesViaParentRpc: true, examMarksViaParentRpc: true }),
    supabase.from("student_transport_assignments").select("transport_routes(route_number,driver_name,driver_phone,transport_fee)").eq("student_id", selectedChild.id).eq("is_active", true).maybeSingle(),
    supabase.from("notices").select("id,title,description,publication_date").eq("is_published", true).in("audience", ["all", "parents"]).order("publication_date", { ascending: false }),
  ]);
  if (result.data === null) return <PortalError message="Unable to load parent dashboard data. Please try again." />;
  type RouteInfo = { route_number: string; driver_name: string; driver_phone: string; transport_fee: number };
  const relation = (transportResult.data as unknown as { transport_routes: RouteInfo | RouteInfo[] | null } | null)?.transport_routes;
  const transport = Array.isArray(relation) ? relation[0] ?? null : relation ?? null;
  const metadataName = user.user_metadata?.full_name;
  const parentName = typeof metadataName === "string" && metadataName.trim() ? metadataName.trim() : user.email ?? "Parent account";
  return <PortalDashboard role="parent" identityLabel={parentName} data={result.data} linkedChildren={children} selectedChildId={selectedChild.id} transport={transport} transportError={transportResult.error?.message} notices={noticesResult.data ?? []} noticeError={noticesResult.error?.message} />;
}

function PortalError({ message }: { message: string }) {
  return <main className="min-h-screen bg-slate-50 p-6"><div role="alert" className="mx-auto max-w-4xl rounded-xl border border-rose-200 bg-white p-5 text-sm text-rose-700">Unable to load the parent portal: {message}</div></main>;
}
