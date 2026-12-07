import "server-only";
import { sendMsg91Sms } from "./providers/msg91";
import { sendMockSms } from "./providers/mock";

export type FeeSmsPayload = {
  to: string;
  variables: Record<string, string>;
};

export type FeeReminderStatus = "pending" | "submitted" | "delivered" | "failed";
export type FeeSmsResult = { messageId: string; status: "submitted"; provider: "msg91" | "mock" };

/** Provider-neutral application service; the selected provider adapter stays server-only. */
export async function sendFeeSms(payload: FeeSmsPayload): Promise<FeeSmsResult> {
  const provider = process.env.FEE_SMS_PROVIDER;
  if (provider === "mock") {
    if (process.env.NODE_ENV === "production") throw new Error("The mock SMS provider is disabled in production.");
    return sendMockSms(payload);
  }
  if (provider === "msg91") return sendMsg91Sms(payload);
  throw new Error("Set FEE_SMS_PROVIDER to mock (development only) or msg91 after configuring an approved MSG91 DLT template.");
}

export function normalizeIndianMobile(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  const national = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

export function indiaDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return { year: parts.find((part) => part.type === "year")!.value, month: parts.find((part) => part.type === "month")!.value, day: parts.find((part) => part.type === "day")!.value };
}

export function nextFeeReminderDate(date = new Date()) {
  const { year, month, day } = indiaDateParts(date);
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  if ((day === "01" || day === "10") && clock < "00:05") return `${year}-${month}-${day}`;
  if (day < "10") return `${year}-${month}-10`;
  const next = new Date(Date.UTC(Number(year), Number(month), 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function feePeriodFor(dueDate: string | null, reminderDate: string) {
  const period = dueDate?.slice(0, 7) ?? reminderDate.slice(0, 7);
  return `${period}-01`;
}
