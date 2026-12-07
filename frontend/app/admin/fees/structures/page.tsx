import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import FeeStructureManager from "./FeeStructureManager";

export default async function FeeStructuresPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [structureResult, yearResult, classResult, sectionResult] = await Promise.all([
    supabase.from("fee_structures").select("id, academic_year_id, class_id, section_id, name, category, amount, due_date, description, is_active").order("academic_year_id", { ascending: false }).order("name"),
    supabase.from("academic_years").select("id, name, is_active").order("start_date", { ascending: false }),
    supabase.from("classes").select("id, name").order("name"),
    supabase.from("sections").select("id, class_id, name").order("name"),
  ]);
  const error = structureResult.error ?? yearResult.error ?? classResult.error ?? sectionResult.error;
  if (error) return <main className="p-6 text-sm text-rose-700">Unable to load fee structures: {error.message}</main>;
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold text-slate-950">Fee structures</h1><FeeStructureManager structures={structureResult.data ?? []} years={yearResult.data ?? []} classes={classResult.data ?? []} sections={sectionResult.data ?? []} /></div></main>;
}
