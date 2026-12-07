"use client";

type Year = { id: number; name: string };
type Named = { id: number; name: string };
type PaymentStatus = "cancelled" | "discounted" | "overdue" | "paid" | "partially_paid" | "unpaid";
type Balance = { assignment_id: number; enrollment_id: number; student_id: number; admission_number: string; first_name: string; last_name: string | null; class_id: number; section_id: number; academic_year_id: number; class_name: string; section_name: string; academic_year_name: string; fee_name: string; category: string; total_payable: number; total_paid: number; outstanding: number; payment_status: PaymentStatus };
type Payment = { id: number; assignment_id: number; receipt_number: string; payment_date: string; amount: number; payment_method: string; fee_payment_reversals: { id: number; created_at: string }[] };
type CollectionEvent = { payment: Payment; date: string; amount: number; kind: "Payment" | "Reversal" };

function indiaDate(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default function FeeReportsView({ years, classes, sections, balances, payments, discounts, filters }: { years: Year[]; classes: Named[]; sections: (Named & { class_id: number })[]; balances: Balance[]; payments: Payment[]; discounts: { assignment_id: number; amount: number }[]; filters: { from?: string; to?: string; year?: string; class?: string; section?: string } }) {
  let filtered = balances;
  if (filters.year) filtered = filtered.filter((row) => row.academic_year_id === Number(filters.year));
  if (filters.class) filtered = filtered.filter((row) => row.class_id === Number(filters.class));
  if (filters.section) filtered = filtered.filter((row) => row.section_id === Number(filters.section));
  const assignmentIds = new Set(filtered.map((row) => row.assignment_id));
  const events: CollectionEvent[] = payments.filter((payment) => assignmentIds.has(payment.assignment_id)).flatMap((payment) => [
    { payment, date: payment.payment_date, amount: Number(payment.amount), kind: "Payment" as const },
    ...(payment.fee_payment_reversals ?? []).map((reversal) => ({ payment, date: indiaDate(reversal.created_at), amount: -Number(payment.amount), kind: "Reversal" as const })),
  ]).filter((event) => (!filters.from || event.date >= filters.from) && (!filters.to || event.date <= filters.to));
  const collected = events.reduce((sum, event) => sum + event.amount, 0);
  const scopedDiscounts = discounts.filter((row) => assignmentIds.has(row.assignment_id)).reduce((sum, row) => sum + Number(row.amount), 0);
  const outstanding = filtered.reduce((sum, row) => sum + Number(row.outstanding), 0);
  const assignmentMap = new Map(filtered.map((row) => [row.assignment_id, row]));
  const byMethod = new Map<string, number>(); const byClass = new Map<string, number>(); const bySection = new Map<string, number>(); const byAcademicYear = new Map<string, number>();
  const daily = new Map<string, number>(); const monthly = new Map<string, number>();
  for (const event of events) {
    const amount = event.amount; const row = assignmentMap.get(event.payment.assignment_id);
    byMethod.set(event.payment.payment_method, (byMethod.get(event.payment.payment_method) ?? 0) + amount);
    if (row) {
      byClass.set(row.class_name, (byClass.get(row.class_name) ?? 0) + amount);
      bySection.set(`${row.class_name} · ${row.section_name}`, (bySection.get(`${row.class_name} · ${row.section_name}`) ?? 0) + amount);
      byAcademicYear.set(row.academic_year_name, (byAcademicYear.get(row.academic_year_name) ?? 0) + amount);
    }
    daily.set(event.date, (daily.get(event.date) ?? 0) + amount);
    const month = event.date.slice(0, 7); monthly.set(month, (monthly.get(month) ?? 0) + amount);
  }
  const download = () => {
    const rows = [["Type", "Receipt", "Date", "Amount", "Method", "Class", "Section", "Fee"], ...events.map((event) => {
      const row = assignmentMap.get(event.payment.assignment_id)!;
      return [event.kind, event.payment.receipt_number, event.date, event.amount.toFixed(2), event.payment.payment_method, row.class_name, row.section_name, row.fee_name];
    })];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "svn-fee-collection-report.csv"; anchor.click(); URL.revokeObjectURL(url);
  };
  const renderMap = (title: string, values: Map<string, number>) => <section className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">{title}</h2><div className="mt-3 divide-y">{[...values].sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2 text-sm"><span>{label}</span><span className="font-medium">₹{value.toFixed(2)}</span></div>)}{!values.size && <p className="py-4 text-sm text-slate-500">No collection records.</p>}</div></section>;
  return <><form className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"><label className="text-xs text-slate-500">From<input name="from" type="date" defaultValue={filters.from} className="mt-1 w-full rounded border p-2 text-sm" /></label><label className="text-xs text-slate-500">To<input name="to" type="date" defaultValue={filters.to} className="mt-1 w-full rounded border p-2 text-sm" /></label><select name="year" defaultValue={filters.year ?? ""} className="self-end rounded border p-2 text-sm"><option value="">All academic years</option>{years.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select><select name="class" defaultValue={filters.class ?? ""} className="self-end rounded border p-2 text-sm"><option value="">All classes</option>{classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select><select name="section" defaultValue={filters.section ?? ""} className="self-end rounded border p-2 text-sm"><option value="">All sections</option>{sections.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select><button className="self-end rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Apply</button></form><div className="mt-5 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border bg-white p-5"><p className="text-sm text-slate-500">Net collected in date range</p><p className="mt-2 text-2xl font-bold">₹{collected.toFixed(2)}</p></div><div className="rounded-2xl border bg-white p-5"><p className="text-sm text-slate-500">Outstanding for selected scope</p><p className="mt-2 text-2xl font-bold">₹{outstanding.toFixed(2)}</p></div><div className="rounded-2xl border bg-white p-5"><p className="text-sm text-slate-500">Discounts applied</p><p className="mt-2 text-2xl font-bold">₹{scopedDiscounts.toFixed(2)}</p></div></div><div className="my-4 flex gap-3 print:hidden"><button onClick={download} className="rounded-lg border bg-white px-4 py-2 text-sm">Export collection CSV</button><button onClick={() => window.print()} className="rounded-lg border bg-white px-4 py-2 text-sm">Print report</button></div><div className="grid gap-4 lg:grid-cols-2">{renderMap("Daily collection", daily)}{renderMap("Monthly collection", monthly)}{renderMap("Class-wise collection", byClass)}{renderMap("Section-wise collection", bySection)}{renderMap("Payment method report", byMethod)}{renderMap("Academic-year report", new Map([...new Set(filtered.map((row) => row.academic_year_name))].map((name) => [name, filtered.filter((row) => row.academic_year_name === name).reduce((sum, row) => sum + Number(row.total_paid), 0)])))}</div><section className="mt-4 overflow-x-auto rounded-2xl border bg-white p-5"><h2 className="font-semibold">Student-wise fee balances</h2><table className="mt-3 w-full min-w-[950px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-2">Student</th><th className="p-2">Class/section</th><th className="p-2">Fee</th><th className="p-2">Payable</th><th className="p-2">Paid</th><th className="p-2">Outstanding</th><th className="p-2">Status</th></tr></thead><tbody className="divide-y">{filtered.map((row) => <tr key={row.assignment_id}><td className="p-2">{row.first_name} {row.last_name}<span className="block text-xs text-slate-500">{row.admission_number}</span></td><td className="p-2">{row.class_name} · {row.section_name}</td><td className="p-2">{row.fee_name}</td><td className="p-2">₹{Number(row.total_payable).toFixed(2)}</td><td className="p-2">₹{Number(row.total_paid).toFixed(2)}</td><td className="p-2">₹{Number(row.outstanding).toFixed(2)}</td><td className="p-2 capitalize">{String(row.payment_status).replaceAll("_", " ")}</td></tr>)}</tbody></table></section></>;
}
