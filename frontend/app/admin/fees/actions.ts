"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

function positiveId(value: FormDataEntryValue | null) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Choose a valid record.");
  return id;
}

function money(value: FormDataEntryValue | null, label: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-7) throw new Error(`${label} must be a positive amount with at most two decimal places.`);
  return amount;
}

function dateOrNull(value: FormDataEntryValue | null) {
  const date = String(value ?? "").trim();
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error("Enter a valid date.");
  return date;
}

export async function saveFeeStructure(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  const payload = {
    academic_year_id: positiveId(formData.get("academic_year_id")),
    class_id: positiveId(formData.get("class_id")),
    section_id: formData.get("section_id") ? positiveId(formData.get("section_id")) : null,
    name: String(formData.get("name") ?? "").trim(),
    category: String(formData.get("category") ?? ""),
    amount: money(formData.get("amount"), "Fee amount"),
    due_date: dateOrNull(formData.get("due_date")),
    description: String(formData.get("description") ?? "").trim() || null,
  };
  if (!payload.name || payload.name.length > 120) throw new Error("Fee name must contain 1 to 120 characters.");
  const categories = ["Admission Fee", "Tuition Fee", "Examination Fee", "Library Fee", "Laboratory Fee", "Sports Fee", "Transport Fee", "Development Fee", "Other Charges"];
  if (!categories.includes(payload.category)) throw new Error("Choose a supported fee category.");
  if (payload.section_id) {
    const { data: section, error } = await supabase.from("sections").select("id").eq("id", payload.section_id).eq("class_id", payload.class_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!section) throw new Error("The selected section does not belong to the selected class.");
  }
  const { error } = await supabase.rpc("save_fee_structure", {
    p_id: id ? positiveId(id) : null,
    p_academic_year_id: payload.academic_year_id,
    p_class_id: payload.class_id,
    p_section_id: payload.section_id,
    p_name: payload.name,
    p_category: payload.category,
    p_amount: payload.amount,
    p_due_date: payload.due_date,
    p_description: payload.description,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees");
  revalidatePath("/admin/fees/structures");
}

export async function setFeeStructureActive(idValue: number, active: boolean) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("fee_structures").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", positiveId(String(idValue)));
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees/structures");
  revalidatePath("/admin/fees/assignments");
}

export async function assignFees(enrollmentIds: number[], structureIds: number[]) {
  await requireRole(["admin"]);
  const uniqueEnrollments = [...new Set(enrollmentIds.map((id) => positiveId(String(id))))];
  const uniqueStructures = [...new Set(structureIds.map((id) => positiveId(String(id))))];
  if (!uniqueEnrollments.length || !uniqueStructures.length) throw new Error("Select students and fee structures.");
  if (uniqueEnrollments.length * uniqueStructures.length > 1000) throw new Error("Assign at most 1,000 student-fee combinations at a time.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_student_fees", { p_enrollment_ids: uniqueEnrollments, p_fee_structure_ids: uniqueStructures });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees"); revalidatePath("/admin/fees/assignments"); revalidatePath("/admin/fees/pending");
}

export async function recordFeePayment(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const amount = money(formData.get("amount"), "Payment amount");
  const receiptNumber = String(formData.get("receipt_number") ?? "").trim();
  if (!/^[A-Za-z0-9-]{4,40}$/.test(receiptNumber)) throw new Error("Receipt number must be 4 to 40 letters, digits, or hyphens.");
  const paymentMethod = String(formData.get("payment_method") ?? "");
  if (!["Cash", "UPI", "Bank Transfer", "Cheque", "Other"].includes(paymentMethod)) throw new Error("Choose a supported payment method.");
  const { error } = await supabase.rpc("record_fee_payment", {
    p_assignment_id: positiveId(formData.get("assignment_id")),
    p_receipt_number: receiptNumber,
    p_payment_date: dateOrNull(formData.get("payment_date")) ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()),
    p_amount: amount,
    p_payment_method: paymentMethod,
    p_reference_number: String(formData.get("reference_number") ?? "").trim() || null,
    p_remarks: String(formData.get("remarks") ?? "").trim() || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees"); revalidatePath("/admin/fees/pending"); revalidatePath("/admin/fees/collect"); revalidatePath("/admin/fees/reports");
}

export async function applyFeeDiscount(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const discountType = String(formData.get("discount_type") ?? "");
  if (discountType !== "fixed" && discountType !== "percentage") throw new Error("Choose a fixed or percentage discount.");
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3 || reason.length > 500) throw new Error("Provide a discount reason (3 to 500 characters).");
  const { error } = await supabase.rpc("add_fee_discount", {
    p_assignment_id: positiveId(formData.get("assignment_id")),
    p_discount_type: discountType,
    p_entered_value: money(formData.get("value"), "Discount"),
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees"); revalidatePath("/admin/fees/pending"); revalidatePath("/admin/fees/collect"); revalidatePath("/admin/fees/reports");
}

export async function reverseFeePayment(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3 || reason.length > 500) throw new Error("Provide a reversal reason (3 to 500 characters).");
  const { error } = await supabase.rpc("reverse_fee_payment", { p_payment_id: positiveId(formData.get("payment_id")), p_reason: reason });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees"); revalidatePath("/admin/fees/pending"); revalidatePath("/admin/fees/collect"); revalidatePath("/admin/fees/reports");
}

export async function cancelFeeAssignment(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3 || reason.length > 500) throw new Error("Provide a cancellation reason (3 to 500 characters).");
  const { error } = await supabase.rpc("cancel_fee_assignment", { p_assignment_id: positiveId(formData.get("assignment_id")), p_reason: reason });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees"); revalidatePath("/admin/fees/pending"); revalidatePath("/admin/fees/collect"); revalidatePath("/admin/fees/reports");
}

export async function saveFeeSmsConsent(formData: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const studentId = positiveId(formData.get("student_id"));
  const phoneDigits = String(formData.get("guardian_phone") ?? "").replace(/[^\d]/g, "");
  if (!/^[6-9]\d{9}$/.test(phoneDigits)) throw new Error("Enter a valid 10-digit Indian mobile number.");
  const consented = formData.get("consented") === "on";
  const { error } = await supabase.rpc("save_fee_sms_consent", { p_student_id: studentId, p_guardian_phone: `+91${phoneDigits}`, p_consented: consented });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/fees/reminders");
}
