import { Inspector } from "@/components/inspector";
import {
  DEFAULT_CHAIN_ID,
  DEFAULT_SAFE_ENVIRONMENT,
  isChainEnvironmentMatch,
  isSafeEnvironment,
  isSupportedChainId,
} from "@/lib/chains";

interface PageProps {
  searchParams: Promise<{ address?: string; chainId?: string; environment?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const params = await searchParams;
  const parsedChainId = Number(params.chainId);
  const environment = isSafeEnvironment(params.environment)
    ? params.environment
    : DEFAULT_SAFE_ENVIRONMENT;
  const chainId = isSupportedChainId(parsedChainId) &&
    isChainEnvironmentMatch(parsedChainId, environment)
    ? parsedChainId
    : DEFAULT_CHAIN_ID;

  return (
    <Inspector
      initialAddress={params.address?.trim() ?? ""}
      initialChainId={chainId}
      initialEnvironment={environment}
    />
  );
}
