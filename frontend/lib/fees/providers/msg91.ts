import "server-only";
import type { FeeSmsPayload, FeeSmsResult } from "../sms";

const MSG91_SEND_URL = "https://control.msg91.com/api/v5/flow";
const MSG91_LOGS_URL = "https://control.msg91.com/api/v5/report/logs/p/sms";

export class Msg91SubmissionUnknownError extends Error {
  constructor(message = "MSG91 submission outcome is unknown. Check provider logs before any retry.") {
    super(message);
    this.name = "Msg91SubmissionUnknownError";
  }
}

function requiredEnvironment() {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_FEE_TEMPLATE_ID;
  const paymentInstructions = process.env.SMS_PAYMENT_INSTRUCTIONS;
  if (!authKey || !templateId || !paymentInstructions) throw new Error("Configure MSG91 auth key, approved fee template ID, and approved payment instructions on the server.");
  return { authKey, templateId, paymentInstructions };
}

function templateVariables(variables: Record<string, string>, paymentInstructions: string) {
  const required = ["school_name", "student_name", "class_section", "academic_year", "fee_period", "outstanding_amount"];
  if (required.some((key) => !variables[key])) throw new Error("MSG91 reminder variables are incomplete.");
  return {
    VAR1: variables.school_name,
    VAR2: variables.student_name,
    VAR3: variables.class_section,
    VAR4: variables.academic_year,
    VAR5: variables.fee_period,
    VAR6: variables.outstanding_amount,
    VAR7: paymentInstructions,
  };
}

export async function sendMsg91Sms(payload: FeeSmsPayload): Promise<FeeSmsResult> {
  const config = requiredEnvironment();
  const nationalNumber = payload.to.replace(/^\+/, "");
  if (!/^91[6-9]\d{9}$/.test(nationalNumber)) throw new Error("MSG91 requires an Indian mobile number with country code 91.");
  const timeoutMs = Math.min(20_000, Math.max(1_000, Number(process.env.MSG91_TIMEOUT_MS) || 10_000));
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetch(MSG91_SEND_URL, {
        method: "POST",
        headers: { accept: "application/json", authkey: config.authKey, "content-type": "application/json" },
        body: JSON.stringify({
          template_id: config.templateId,
          realTimeResponse: "1",
          recipients: [{ mobiles: nationalNumber, ...templateVariables(payload.variables, config.paymentInstructions) }],
        }),
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw new Msg91SubmissionUnknownError("MSG91 request timed out; verify its status before retrying.");
      throw new Msg91SubmissionUnknownError("MSG91 connection failed after submission began; verify provider logs before retrying.");
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok && response.status < 500) {
      throw new Error(`MSG91 did not accept the SMS request (HTTP ${response.status}).`);
    }
    if (!response.ok || !body || typeof body !== "object" || !("type" in body) || !("message" in body) || typeof body.message !== "string" || !body.message.trim()) {
      throw new Msg91SubmissionUnknownError("MSG91 response did not confirm acceptance; check provider logs before retrying.");
    }
    if (body.type !== "success") throw new Error("MSG91 rejected the SMS request.");
    return { messageId: body.message.trim(), status: "submitted", provider: "msg91" };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("MSG91 request timed out; delivery status is unknown.");
    throw error instanceof Error ? error : new Error("MSG91 request failed.");
  } finally {
    clearTimeout(timeout);
  }
}

export type Msg91DeliveryStatus = { requestId: string; status: "submitted" | "delivered" | "failed"; failureReason: string | null };

/** Fetch recent status rows in one request; MSG91 limits this endpoint to a three-day window. */
export async function getMsg91DeliveryStatuses(startDate: string, endDate: string): Promise<Msg91DeliveryStatus[]> {
  const { authKey } = requiredEnvironment();
  const url = new URL(MSG91_LOGS_URL);
  url.searchParams.set("startDate", startDate); url.searchParams.set("endDate", endDate);
  const requestedLimit = Number(process.env.MSG91_STATUS_LOG_LIMIT ?? "10000");
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 10_000) : 10_000;
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("fields", "status,requestId,failureReason");
  const response = await fetch(url, { method: "POST", headers: { accept: "application/json", authkey: authKey }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object" || !("data" in body) || !Array.isArray(body.data)) throw new Error(`Unable to read MSG91 SMS delivery logs (HTTP ${response.status}).`);
  const statuses: Msg91DeliveryStatus[] = [];
  for (const row of body.data) {
    if (!row || typeof row !== "object") continue;
    const requestId = "requestId" in row && typeof row.requestId === "string" ? row.requestId.trim() : "";
    const rawStatus = "status" in row && typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
    const failureReason = "failureReason" in row && typeof row.failureReason === "string" ? row.failureReason.slice(0, 500) : null;
    if (!requestId) continue;
    if (["delivered", "delivery success"].includes(rawStatus)) statuses.push({ requestId, status: "delivered", failureReason: null });
    else if (["failed", "undelivered", "rejected", "blocked", "expired"].includes(rawStatus)) statuses.push({ requestId, status: "failed", failureReason: failureReason ?? `MSG91 status: ${rawStatus}` });
    else if (["sent", "submitted", "queued", "processing", "accepted", "pending"].includes(rawStatus)) statuses.push({ requestId, status: "submitted", failureReason: null });
  }
  return statuses;
}
