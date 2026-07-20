import { Inspector } from "@/components/inspector";
import type { SupportedChainId } from "@/lib/chains";

interface PageProps {
  searchParams: Promise<{ address?: string; chain?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialChain: SupportedChainId = params.chain === "199" ? 199 : 1029;

  return (
    <Inspector
      initialAddress={params.address?.trim() ?? ""}
      initialChain={initialChain}
    />
  );
}
