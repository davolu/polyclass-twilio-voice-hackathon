export async function connectBrowserCall(params: Record<string, string>): Promise<"mock" | "connected" | "failed"> {
  try {
    const response = await fetch("/api/token", { method: "POST" });
    const data = (await response.json()) as { mock?: boolean; token?: string };
    if (data.mock || !data.token) return "mock";
    const { Device } = await import("@twilio/voice-sdk");
    const device = new Device(data.token, { edge: "ashburn" });
    await device.register();
    await device.connect({ params });
    return "connected";
  } catch {
    return "failed";
  }
}
