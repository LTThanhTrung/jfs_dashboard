/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // WalletConnect pulls optional Node-only deps that aren't needed in the browser
  webpack: (config) => {
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, net: false, tls: false };
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    // optional x402 payment deps pulled in by wagmi's Base Account connector (unused here)
    config.resolve.alias = { ...config.resolve.alias, '@x402/core': false, '@x402/evm': false, '@x402/svm': false };
    return config;
  },
};
export default nextConfig;
