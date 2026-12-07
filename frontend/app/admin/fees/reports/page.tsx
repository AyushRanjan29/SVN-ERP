import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/fees/data";
import FeeReportsView from "./FeeReportsView";

type PaymentStatus = "cancelled" | "discounted" | "overdue" | "paid" | "partially_paid" | "unpaid";
type Balance = { assignment_id: number; enrollment_id: number; student_id: number; admission_number: string; first_name: string; last_name: string | null; class_id: number; section_id: number; academic_year_id: number; class_name: string; section_name: string; academic_year_name: string; fee_name: string; category: string; total_payable: number; total_paid: number; outstanding: number; payment_status: PaymentStatus };
type Payment = { id: number; assignment_id: number; receipt_number: string; payment_date: string; amount: number; payment_method: string; fee_payment_reversals: { id: number; created_at: string }[] };

function validIsoDate(value: string | undefined) {
  return !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
}

export default async function FeeReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; year?: string; class?: string; section?: string }> }) {
  await requireRole(["admin"]); const params = await searchParams;
  const dateError = !validIsoDate(params.from) || !validIsoDate(params.to)
    ? "Enter valid dates using the YYYY-MM-DD format."
    : params.from && params.to && params.from > params.to
      ? "The start date must be on or before the end date."
      : null;
  if (dateError) return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold">Fee reports</h1><p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{dateError} Update the report filters and try again.</p></div></main>;
  const supabase = await createClient();
  const [years, classes, sections] = await Promise.all([
    supabase.from("academic_years").select("id,name").order("start_date", { ascending: false }),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,name,class_id").order("name"),
  ]);
  let balances: Balance[] = []; let payments: Payment[] = []; let discounts: { assignment_id: number; amount: number }[] = []; let dataError = "";
  try {
    [balances, payments, discounts] = await Promise.all([
      fetchAllPages((from, to) => supabase.from("fee_assignment_balances").select("assignment_id,enrollment_id,student_id,admission_number,first_name,last_name,class_id,section_id,academic_year_id,class_name,section_name,academic_year_name,fee_name,category,total_payable,total_paid,outstanding,payment_status").order("assignment_id").range(from, to)),
      fetchAllPages((from, to) => supabase.from("fee_payments").select("id,assignment_id,receipt_number,payment_date,amount,payment_method,fee_payment_reversals(id,created_at)").order("id").range(from, to)),
      fetchAllPages((from, to) => supabase.from("fee_discounts").select("assignment_id,amount").order("id").range(from, to)),
    ]);
  } catch (cause) { dataError = cause instanceof Error ? cause.message : "Unable to load fee data."; }
  const error = years.error ?? classes.error ?? sections.error;
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold">Fee reports</h1>{error || dataError ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Unable to load fee reports: {error?.message ?? dataError}</p> : <FeeReportsView years={years.data ?? []} classes={classes.data ?? []} sections={sections.data ?? []} balances={balances} payments={payments} discounts={discounts} filters={params} />}</div></main>;
}
