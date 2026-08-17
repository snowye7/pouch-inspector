import { Inspector } from "@/components/inspector";

interface PageProps {
  searchParams: Promise<{ address?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const params = await searchParams;

  return <Inspector initialAddress={params.address?.trim() ?? ""} />;
}
