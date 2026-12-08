import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // @skycoin/payroll-calc is a workspace package shipped as TypeScript
  // source (no build step). Resolve it directly so Turbopack does not need
  // to traverse the npm workspace symlink.
  transpilePackages: ["@skycoin/payroll-calc"],
  turbopack: {
    root: path.resolve(__dirname, "../.."),
    resolveAlias: {
      "@skycoin/payroll-calc": "../../packages/payroll-calc/src/index.ts",
    },
  },
};

export default nextConfig;
