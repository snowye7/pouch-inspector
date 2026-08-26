import { Inspector } from "@/components/inspector";
import { DEFAULT_SAFE_ENVIRONMENT, isSafeEnvironment } from "@/lib/chains";

interface PageProps {
  searchParams: Promise<{ address?: string; environment?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const params = await searchParams;

  return (
    <Inspector
      initialAddress={params.address?.trim() ?? ""}
      initialEnvironment={
        isSafeEnvironment(params.environment)
          ? params.environment
          : DEFAULT_SAFE_ENVIRONMENT
      }
    />
  );
}
