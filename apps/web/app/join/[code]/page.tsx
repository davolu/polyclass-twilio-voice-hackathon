import { JoinRoom } from "@/components/JoinRoom";

export default async function JoinCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinRoom code={code.toUpperCase()} />;
}
