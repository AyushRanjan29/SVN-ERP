import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import FeeCollectionManager from "./FeeCollectionManager";

export default async function FeeCollectionPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireRole(["admin"]);
  const params = await searchParams; const page = Math.max(1, Number(params.page) || 1); const size = 30; const q = String(params.q ?? "").trim().replace(/[^\p{L}\p{N}\s-]/gu, "").slice(0, 50);
  const supabase = await createClient();
  let query = supabase.from("fee_assignment_balances").select("assignment_id,enrollment_id,admission_number,first_name,last_name,roll_number,class_name,section_name,academic_year_name,fee_name,category,total_payable,total_paid,outstanding,due_date,payment_status", { count: "exact" }).gt("outstanding", 0).order("due_date", { ascending: true, nullsFirst: false });
  if (q) query = query.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,admission_number.ilike.%${q}%`);
  const { data, error, count } = await query.range((page - 1) * size, page * size - 1);
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold">Fee collection</h1>{error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Unable to load fee balances: {error.message}</p> : <FeeCollectionManager rows={data ?? []} search={params.q ?? ""} page={page} pageCount={Math.max(1, Math.ceil((count ?? 0) / size))} />}</div></main>;
}
