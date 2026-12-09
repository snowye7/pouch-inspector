"use client";

import { LoaderCircle, LogOut, Wallet } from "lucide-react";
import Link from "next/link";
import { useWalletConnection } from "@/components/providers";
import { shortAddress } from "@/lib/format-address";

function WalletButton() {
  const wallet = useWalletConnection();

  if (!wallet.configured) {
    return (
      <span className="wallet-config-warning" title="缺少 NEXT_PUBLIC_PRIVY_APP_ID">
        钱包未配置
      </span>
    );
  }

  if (!wallet.ready) {
    return <button className="wallet-button" type="button" disabled><LoaderCircle className="spin" size={15} />初始化</button>;
  }

  return wallet.authenticated && wallet.address ? (
    <div className="wallet-session">
      <span className="mono">{shortAddress(wallet.address, 6, 4)}</span>
      <button type="button" onClick={() => void wallet.logout()} aria-label="退出">
        <LogOut size={15} />
      </button>
    </div>
  ) : (
    <button className="wallet-button" type="button" onClick={wallet.login}>
      <Wallet size={16} /> 钱包登录
    </button>
  );
}

export function AppHeader() {
  return (
    <header className="topbar">
      <div className="nav-inner">
        <Link className="brand" href="/" aria-label="Pouch Inspector 首页">
          <span className="brand-symbol"><span /></span>
          <span>Pouch Inspector</span>
        </Link>
        <WalletButton />
      </div>
    </header>
  );
}
