import { NextResponse } from "next/server";
import twilio from "twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const live = process.env.POLYCLASS_MODE === "live" || process.env.NEXT_PUBLIC_POLYCLASS_MODE === "live";
  const accountSid = process.env.TWILIO_ACCOUNT_SID ?? "";
  const apiKey = process.env.TWILIO_API_KEY ?? "";
  const apiSecret = process.env.TWILIO_API_SECRET ?? "";
  const appSid = process.env.TWIML_APP_SID ?? "";
  if (!live || !accountSid || !apiKey || !apiSecret || !appSid) {
    return NextResponse.json({ mock: true });
  }
  const token = new twilio.jwt.AccessToken(accountSid, apiKey, apiSecret, {
    identity: `polyclass-${Math.random().toString(36).slice(2, 10)}`,
    ttl: 3600,
  });
  token.addGrant(
    new twilio.jwt.AccessToken.VoiceGrant({
      outgoingApplicationSid: appSid,
      incomingAllow: false,
    }),
  );
  return NextResponse.json({ mock: false, token: token.toJwt() });
}
