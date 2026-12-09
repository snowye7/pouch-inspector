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

export default async function PouchPage({ searchParams }: PageProps) {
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
    <>
      <div className="feature-tabs" role="tablist" aria-label="小荷包页面">
        <button
          className="feature-tab"
          type="button"
          id="pouch-tab"
          role="tab"
          aria-selected="true"
          aria-controls="pouch-panel"
        >
          小荷包功能
        </button>
      </div>
      <section id="pouch-panel" role="tabpanel" aria-labelledby="pouch-tab">
        <Inspector
          initialAddress={params.address?.trim() ?? ""}
          initialChainId={chainId}
          initialEnvironment={environment}
        />
      </section>
    </>
  );
}
