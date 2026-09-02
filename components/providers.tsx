"use client";

import {
  PrivyProvider,
  usePrivy,
  useWallets,
  type EIP1193Provider,
} from "@privy-io/react-auth";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { getAddress, type Address } from "viem";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  bttcMainnet,
  pharosMainnet,
  pharosTestnet,
  type SupportedChainId,
} from "@/lib/chains";

interface WalletConnection {
  address: Address;
  provider: EIP1193Provider;
}

interface WalletContextValue {
  configured: boolean;
  ready: boolean;
  authenticated: boolean;
  address?: Address;
  login: () => void;
  logout: () => Promise<void>;
  getConnection: (chainId: SupportedChainId) => Promise<WalletConnection>;
}

const missingConfiguration = async () => {
  throw new Error("请先配置 NEXT_PUBLIC_PRIVY_APP_ID 后再连接钱包。");
};

const fallbackWalletContext: WalletContextValue = {
  configured: false,
  ready: true,
  authenticated: false,
  login: () => undefined,
  logout: async () => undefined,
  getConnection: missingConfiguration,
};

const WalletContext = createContext<WalletContextValue>(fallbackWalletContext);

function PrivyWalletBridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, login, logout } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const activeWallet = wallets.find((wallet) => wallet.linked) ?? wallets[0];

  const getConnection = useCallback(async (chainId: SupportedChainId) => {
    const wallet = wallets.find((item) => item.linked) ?? wallets[0];
    if (!wallet) throw new Error("没有可用的钱包，请重新登录 Privy。");

    const currentChainId = Number(wallet.chainId.split(":").at(-1));
    if (currentChainId !== chainId) await wallet.switchChain(chainId);
    return {
      address: getAddress(wallet.address),
      provider: await wallet.getEthereumProvider(),
    };
  }, [wallets]);

  const value = useMemo<WalletContextValue>(() => ({
    configured: true,
    ready: ready && walletsReady,
    authenticated,
    address: activeWallet ? getAddress(activeWallet.address) : undefined,
    login: () => login({ loginMethods: ["wallet"] }),
    logout,
    getConnection,
  }), [activeWallet, authenticated, getConnection, login, logout, ready, walletsReady]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim() ?? 'cmrue50i6012p0cjobyxz9e0m';
  return (
    <TooltipProvider>
      <Toaster
        position="top-center"
        closeButton={false}
        duration={5_000}
        icons={{
          success: <CircleCheckIcon className="toast-icon toast-icon-success" size={16} />,
          info: <InfoIcon className="toast-icon" size={16} />,
          warning: <TriangleAlertIcon className="toast-icon" size={16} />,
          error: <OctagonXIcon className="toast-icon toast-icon-error" size={16} />,
          loading: <Loader2Icon className="toast-icon spin" size={16} />,
        }}
        toastOptions={{
          classNames: {
            success: "app-toast app-toast-success",
            error: "app-toast app-toast-error",
          },
        }}
      />
      {appId ? (
        <PrivyProvider
          appId={appId}
          config={{
            loginMethods: ["wallet"],
            supportedChains: [bttcMainnet, pharosTestnet, pharosMainnet],
            defaultChain: bttcMainnet,
            appearance: {
              theme: "light",
              accentColor: "#111111",
              showWalletLoginFirst: true,
            },
          }}
        >
          <PrivyWalletBridge>{children}</PrivyWalletBridge>
        </PrivyProvider>
      ) : (
        <WalletContext.Provider value={fallbackWalletContext}>{children}</WalletContext.Provider>
      )}
    </TooltipProvider>
  );
}

export function useWalletConnection() {
  return useContext(WalletContext);
}
