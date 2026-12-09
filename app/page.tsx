import { redirect } from "next/navigation";

interface HomeProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Home({ searchParams }: HomeProps) {
  const params = await searchParams;
  const pouchQuery = new URLSearchParams();

  // Preserve links to the inspector from before it moved to /pouch.
  for (const key of ["address", "chainId", "environment"]) {
    const value = params[key];
    if (typeof value === "string" && value) pouchQuery.set(key, value);
  }

  if (pouchQuery.size > 0) redirect(`/pouch?${pouchQuery}`);

  return (
    <section className="home-intro" aria-labelledby="home-title">
      <h1 id="home-title">钱包合约功能调试</h1>
      <p>这里用于调试钱包合约功能。</p>
    </section>
  );
}
