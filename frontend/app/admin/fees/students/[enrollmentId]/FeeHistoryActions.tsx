"use client";

import { useState } from "react";
import { cancelFeeAssignment, reverseFeePayment } from "../../actions";

export default function FeeHistoryActions({ paymentId }: { paymentId: number }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  return <form className="mt-2 flex gap-2" onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; if (!window.confirm("Reverse this payment? The original receipt and payment record remain in history.")) return; const data = new FormData(form); data.set("payment_id", String(paymentId)); setBusy(true); setError(""); try { await reverseFeePayment(data); location.reload(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to reverse payment."); } finally { setBusy(false); } }}><input required minLength={3} maxLength={500} name="reason" placeholder="Reason to reverse payment" className="min-w-0 flex-1 rounded border px-2 py-1 text-xs"/><button disabled={busy} className="text-xs font-semibold text-rose-700 disabled:opacity-50">{busy ? "Reversing…" : "Reverse payment"}</button>{error && <span role="alert" className="text-xs text-rose-700">{error}</span>}</form>;
}

export function CancelFeeAssignment({ assignmentId, status }: { assignmentId: number; status: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  if (status !== "active") return <span className="text-xs font-medium text-rose-700">Fee assignment cancelled</span>;
  return <form className="mt-3 flex flex-wrap gap-2 border-t pt-3" onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; if (!window.confirm("Cancel this fee assignment? Any active payments must be reversed first.")) return; const data = new FormData(form); data.set("assignment_id", String(assignmentId)); setBusy(true); setError(""); try { await cancelFeeAssignment(data); location.reload(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to cancel fee assignment."); } finally { setBusy(false); } }}><input name="reason" required minLength={3} maxLength={500} placeholder="Cancellation reason" className="min-w-0 flex-1 rounded border px-2 py-1 text-xs"/><button disabled={busy} className="text-xs font-semibold text-rose-700 disabled:opacity-50">{busy ? "Cancelling…" : "Cancel fee"}</button>{error && <span role="alert" className="basis-full text-xs text-rose-700">{error}</span>}</form>;
}
