import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/fees/data";

const sections = [
  ["/admin/fees/structures", "Fee structures", "Create and manage year, class, and section fee configurations."],
  ["/admin/fees/assignments", "Assign fees", "Assign active fee structures to enrolled students."],
  ["/admin/fees/collect", "Collect fees", "Record payments, discounts, reversals, and view receipts."],
  ["/admin/fees/pending", "Pending fees", "Search balances and review overdue accounts."],
  ["/admin/fees/reports", "Reports", "Review collection, class, method, and pending summaries."],
  ["/admin/fees/reminders", "SMS reminders", "Review delivery history, consent, and scheduled reminder status."],
];

export default async function FeesDashboard() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const capture = async <T,>(request: PromiseLike<T>) => { try { return { data: await request, error: null as { message: string } | null }; } catch (cause) { return { data: null, error: { message: cause instanceof Error ? cause.message : "Unable to load fee data." } }; } };
  const [balanceResult, paymentResult, discountResult, structureResult] = await Promise.all([
    capture(fetchAllPages((from, to) => supabase.from("fee_assignment_balances").select("enrollment_id,total_payable,total_paid,outstanding,payment_status").order("assignment_id").range(from, to))),
    capture(fetchAllPages((from, to) => supabase.from("fee_payments").select("amount,fee_payment_reversals(id)").order("id").range(from, to))),
    capture(fetchAllPages((from, to) => supabase.from("fee_discounts").select("amount").order("id").range(from, to))),
    capture(supabase.from("fee_structures").select("id", { count: "exact", head: true }).eq("is_active", true).then(({ count, error }) => { if (error) throw new Error(error.message); return count ?? 0; })),
  ]);
  const error = balanceResult.error ?? paymentResult.error ?? discountResult.error ?? structureResult.error;
  const balances = balanceResult.data ?? [];
  const collected = (paymentResult.data ?? []).reduce((sum, row) => sum + (row.fee_payment_reversals?.length ? 0 : Number(row.amount)), 0);
  const totals = balances.reduce((sum, row) => ({ payable: sum.payable + Number(row.total_payable), paid: sum.paid + Number(row.total_paid), outstanding: sum.outstanding + Number(row.outstanding) }), { payable: 0, paid: 0, outstanding: 0 });
  const pendingStudents = new Set(balances.filter((row) => Number(row.outstanding) > 0).map((row) => row.enrollment_id)).size;
  const discounts = (discountResult.data ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  const cards = [["Fees assigned", totals.payable], ["Collected", collected], ["Outstanding", totals.outstanding], ["Discounts", discounts]] as const;
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><h1 className="text-3xl font-bold text-slate-950">Fee management</h1><p className="mt-2 text-sm text-slate-600">Manage fee schedules, student balances, collections, and receipts.</p>{error ? <p role="alert" className="mt-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Unable to load fee summary: {error.message}. Apply the reviewed Phase 6 migration before using fee records.</p> : <><div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label, value]) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-950">₹{value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></article>)}<article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Students with pending fees</p><p className="mt-2 text-2xl font-bold text-slate-950">{pendingStudents}</p></article></div><div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{sections.map(([href, title, description]) => <Link key={href} href={href} className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm hover:border-indigo-300"><h2 className="font-semibold text-slate-900">{title}</h2><p className="mt-2 text-sm text-slate-600">{description}</p><span className="mt-4 inline-block text-sm font-medium text-indigo-700">Open →</span></Link>)}</div></>}</div></main>;
}
