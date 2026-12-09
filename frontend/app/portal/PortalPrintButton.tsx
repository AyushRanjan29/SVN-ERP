"use client";

export default function PortalPrintButton() {
  return <button type="button" onClick={() => window.print()} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 print:hidden">Print report cards</button>;
}
