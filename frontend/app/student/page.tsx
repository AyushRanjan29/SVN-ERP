import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { loadStudentPortalData } from "@/lib/portal/studentData";
import PortalDashboard from "@/app/portal/PortalDashboard";

export default async function StudentDashboard() {
  await requireRole(["student"]);
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return <PortalError message="Your session has expired. Sign in again." />;
  const { data: link, error: linkError } = await supabase.from("student_account_links").select("student_id")
    .eq("profile_id", user.id).eq("account_type", "student").maybeSingle();
  if (linkError) return <PortalError message={`Unable to load your student account link. Confirm the Phase 10 migration has been installed. ${linkError.message}`} />;
  if (!link) return <main className="min-h-screen bg-slate-50 p-6"><div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-white p-6"><h1 className="text-xl font-bold">Student account not linked</h1><p className="mt-2 text-sm text-slate-600">Ask a school administrator to link this login to your student record. Do not share your password or use another student&apos;s admission number.</p></div></main>;
  const result = await loadStudentPortalData(supabase, link.student_id, { attendanceViaStudentRpc: true, subjectNamesViaStudentRpc: true, examMarksViaStudentRpc: true });
  if (result.data === null) return <PortalError message={result.error} />;
  const [transportResult, noticesResult] = await Promise.all([
    supabase.from("student_transport_assignments").select("transport_routes(route_number,driver_name,driver_phone,transport_fee)").eq("student_id", link.student_id).eq("is_active", true).maybeSingle(),
    supabase.from("notices").select("id,title,description,publication_date").eq("is_published", true).in("audience", ["all", "students"]).order("publication_date", { ascending: false }),
  ]);
  type RouteInfo = { route_number: string; driver_name: string; driver_phone: string; transport_fee: number };
  const relation = (transportResult.data as unknown as { transport_routes: RouteInfo | RouteInfo[] | null } | null)?.transport_routes;
  const transport = Array.isArray(relation) ? relation[0] ?? null : relation ?? null;
  return <PortalDashboard role="student" identityLabel={user.email ?? "Student account"} data={result.data} transport={transport} transportError={transportResult.error?.message} notices={noticesResult.data ?? []} noticeError={noticesResult.error?.message} />;
}

function PortalError({ message }: { message: string }) {
  return <main className="min-h-screen bg-slate-50 p-6"><div role="alert" className="mx-auto max-w-4xl rounded-xl border border-rose-200 bg-white p-5 text-sm text-rose-700">Unable to load the student portal: {message}</div></main>;
}
