import "server-only";
import { randomUUID } from "node:crypto";
import type { FeeSmsPayload, FeeSmsResult } from "../sms";

/** Local development adapter. It validates the same basic request shape but never performs network I/O. */
export async function sendMockSms(payload: FeeSmsPayload): Promise<FeeSmsResult> {
  if (!/^\+?91[6-9]\d{9}$/.test(payload.to)) throw new Error("Mock SMS requires a valid Indian mobile number.");
  const required = ["school_name", "student_name", "class_section", "academic_year", "fee_period", "outstanding_amount"];
  if (required.some((key) => !payload.variables[key]?.trim())) throw new Error("Mock fee reminder variables are incomplete.");
  return {
    messageId: `MOCK-SMS-${randomUUID()}`,
    status: "submitted",
    provider: "mock",
  };
}
