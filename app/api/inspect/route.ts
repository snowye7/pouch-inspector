import { NextRequest, NextResponse } from "next/server";
import { isSupportedChainId } from "@/lib/chains";
import { inspectSafe, InspectionError } from "@/lib/inspect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  const chainId = Number(request.nextUrl.searchParams.get("chainId"));

  if (!address) {
    return NextResponse.json({ error: "请输入荷包地址。" }, { status: 400 });
  }

  if (!isSupportedChainId(chainId)) {
    return NextResponse.json(
      { error: "仅支持 BTTC 1029 测试链和 199 主链。" },
      { status: 400 },
    );
  }

  try {
    const result = await inspectSafe(address, chainId);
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
