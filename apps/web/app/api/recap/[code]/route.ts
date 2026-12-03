import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const media = process.env.MEDIA_HTTP_URL;
  if (!media) return NextResponse.json({ recap: null }, { status: 404 });
  const response = await fetch(`${media.replace(/\/$/, "")}/api/classes/${code}/recap`, { cache: "no-store" });
  const payload = await response.json().catch(() => ({ recap: null }));
  return NextResponse.json(payload, { status: response.status });
}
