import { RecapView } from "@/components/RecapView";

export default async function RecapPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RecapView code={code.toUpperCase()} />;
}
