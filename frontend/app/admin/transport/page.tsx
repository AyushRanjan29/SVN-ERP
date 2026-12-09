import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import TransportManager from "./TransportManager";

export default async function AdminTransportPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [routes, students, assignments] = await Promise.all([
    supabase.from("transport_routes").select("id,route_number,driver_name,driver_phone,transport_fee,is_active").order("route_number"),
    supabase.from("students").select("id,admission_number,first_name,last_name").order("first_name").limit(1000),
    supabase.from("student_transport_assignments").select("id,student_id,route_id,fee_assignment_id").eq("is_active", true).order("student_id"),
  ]);
  const failure = routes.error ?? students.error ?? assignments.error;
  if (failure) return <main className="min-h-screen bg-gray-50 p-6"><p role="alert" className="mx-auto max-w-4xl rounded-xl bg-white p-5 text-sm text-rose-700">Unable to load transport management: {failure.message}</p></main>;
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin" className="text-sm text-indigo-700 hover:underline">Back to Admin dashboard</Link><header className="my-5"><h1 className="text-3xl font-bold">Transport Management</h1><p className="mt-2 text-sm text-slate-600">Manage routes and student assignments. Transport fees are added only when an administrator explicitly assigns them through the Fees workflow.</p></header><TransportManager routes={routes.data ?? []} students={(students.data ?? []).map((student) => ({ ...student, name: `${student.first_name} ${student.last_name ?? ""}`.trim() }))} assignments={assignments.data ?? []} /></div></main>;
}
