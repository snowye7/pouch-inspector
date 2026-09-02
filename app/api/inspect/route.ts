import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_SAFE_ENVIRONMENT,
  isChainEnvironmentMatch,
  isSafeEnvironment,
  isSupportedChainId,
  type SafeEnvironment,
} from "@/lib/chains";
import { inspectSafe, InspectionError } from "@/lib/inspect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  const chainId = Number(request.nextUrl.searchParams.get("chainId"));
  const environmentParam = request.nextUrl.searchParams.get("environment");
  if (environmentParam && !isSafeEnvironment(environmentParam)) {
    return NextResponse.json(
      { error: "合约环境只能是 test（测试）或 production（正式）。" },
      { status: 400 },
    );
  }
  const environment: SafeEnvironment = isSafeEnvironment(environmentParam)
    ? environmentParam
    : DEFAULT_SAFE_ENVIRONMENT;

  if (!address) {
    return NextResponse.json({ error: "请输入荷包地址。" }, { status: 400 });
  }

  if (!isSupportedChainId(chainId)) {
    return NextResponse.json(
      { error: "仅支持 BTTC 主网、Pharos Atlantic 测试网和 Pharos 主网。" },
      { status: 400 },
    );
  }

  if (!isChainEnvironmentMatch(chainId, environment)) {
    return NextResponse.json(
      { error: "所选网络与荷包合约环境不匹配。" },
      { status: 400 },
    );
  }

  try {
    const result = await inspectSafe(address, chainId, environment);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const status = error instanceof InspectionError ? error.status : 502;
    const message =
      error instanceof InspectionError
        ? error.message
        : "链上读取失败，请稍后重试或更换 RPC。";

    console.error("Safe inspection failed", error);
    return NextResponse.json({ error: message }, { status });
  }
}
