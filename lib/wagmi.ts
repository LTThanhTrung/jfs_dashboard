import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { http } from 'wagmi';
import { ronin } from 'wagmi/chains';
import { getReadRpcUrl } from './client';
import { WALLETCONNECT_PROJECT_ID, WAYPOINT_CLIENT_ID } from './config';

/**
 * Tanto (Sky Mavis) wallet config: Ronin Wallet extension, Ronin Wallet mobile via WalletConnect,
 * other EIP-6963 injected wallets, and Waypoint when a client id is configured.
 */
export const wagmiConfig = getDefaultConfig({
  chains: [ronin],
  transports: { [ronin.id]: http(getReadRpcUrl(), { batch: false }) },
  appMetadata: {
    appName: 'Jin Fortune Spin Admin',
    appDescription: 'Manage items, prices and funds of the Jin Fortune Spin machine',
    appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
  },
  walletConnectConfig: WALLETCONNECT_PROJECT_ID ? { projectId: WALLETCONNECT_PROJECT_ID } : {},
  keylessWalletConfig: WAYPOINT_CLIENT_ID ? { clientId: WAYPOINT_CLIENT_ID, chainId: ronin.id } : { enable: false },
  multiInjectedProviderDiscovery: true,
});

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig;
  }
}
