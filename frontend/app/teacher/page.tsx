import { requireRole } from "@/lib/auth/requireRole";
import LogoutButton from "@/components/LogoutButton";
import PortalNotices from "@/components/PortalNotices";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function TeacherDashboard() {
  await requireRole(["teacher"]);
  const supabase = await createClient();
  const { data: notices, error } = await supabase.from("notices").select("id,title,description,publication_date").eq("is_published", true).in("audience", ["all", "teachers"]).order("publication_date", { ascending: false });

  return <main className="min-h-screen bg-gray-100 px-4 py-10"><div className="mx-auto max-w-5xl space-y-6"><div className="rounded-2xl bg-white p-8 text-center shadow-lg"><h1 className="text-3xl font-bold text-gray-900">Teacher Dashboard</h1><p className="mt-3 text-gray-600">Welcome to the SVN ERP Teacher Dashboard</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Link href="/teacher/attendance" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Take attendance</Link><Link href="/teacher/examinations" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Examinations</Link><Link href="/teacher/timetable" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">My timetable</Link><Link href="/teacher/homework" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Homework</Link><LogoutButton /></div></div><PortalNotices notices={notices ?? []} error={error?.message} /></div></main>;
}
