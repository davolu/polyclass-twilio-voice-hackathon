import { buildSmsBody } from "@polyclass/shared";
import type { LanguageCode, SmsReceipt } from "@polyclass/shared";
import twilio from "twilio";
import type { MediaConfig } from "./config.js";

export type SmsRecipient = { phone: string; language: LanguageCode };

export async function sendRecapSms(
  config: MediaConfig,
  recipients: SmsRecipient[],
  summaries: Partial<Record<LanguageCode, string>>,
): Promise<SmsReceipt[]> {
  if (recipients.length === 0) return [];
  if (config.mode !== "live" || !config.twilio.accountSid || !config.twilio.authToken || !config.twilio.number) {
    return recipients.map((recipient) => ({
      to: recipient.phone,
      language: recipient.language,
      status: "mocked",
    }));
  }
  const client = twilio(config.twilio.accountSid, config.twilio.authToken);
  const receipts: SmsReceipt[] = [];
  for (const recipient of recipients) {
    const summary = summaries[recipient.language] ?? summaries.en ?? "Your Polyclass recap is ready.";
    try {
      await client.messages.create({
        to: recipient.phone,
        from: config.twilio.number,
        body: buildSmsBody(recipient.language, summary),
      });
      receipts.push({ to: recipient.phone, language: recipient.language, status: "sent" });
    } catch (error) {
      receipts.push({
        to: recipient.phone,
        language: recipient.language,
        status: "failed",
        error: error instanceof Error ? error.message : "SMS failed",
      });
    }
  }
  return receipts;
}

export async function placeCallMe(
  config: MediaConfig,
  to: string,
): Promise<{ mock: boolean; callSid?: string }> {
  if (config.mode !== "live" || !config.twilio.accountSid || !config.twilio.authToken || !config.twilio.number) {
    return { mock: true };
  }
  const client = twilio(config.twilio.accountSid, config.twilio.authToken);
  const call = await client.calls.create({
    to,
    from: config.twilio.number,
    url: `${config.publicBaseUrl}/twiml/inbound`,
  });
  return { mock: false, callSid: call.sid };
}
