import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { to?: string };
  const to = (body.to ?? "").replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(to)) {
    return NextResponse.json({ error: "Use E.164, for example +14155552671." }, { status: 400 });
  }
  const live = process.env.POLYCLASS_MODE === "live" || process.env.NEXT_PUBLIC_POLYCLASS_MODE === "live";
  const media = process.env.MEDIA_HTTP_URL;
  if (live && media) {
    const response = await fetch(`${media.replace(/\/$/, "")}/api/call-me`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to }),
    });
    const payload = await response.json().catch(() => ({ error: "Media server did not answer." }));
    return NextResponse.json(payload, { status: response.status });
  }
  return NextResponse.json({
    ok: true,
    mock: true,
    to,
  });
}
