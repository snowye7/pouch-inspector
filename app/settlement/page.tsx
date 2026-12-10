import type { Metadata } from "next";
import { SettlementInspector } from "@/components/settlement-inspector";

export const metadata: Metadata = { title: "结算合约 · Pouch Inspector" };

export default function SettlementPage() {
  return <SettlementInspector />;
}
