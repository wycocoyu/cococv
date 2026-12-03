import * as path from "node:path";
import type { NextConfig } from "next";

const appRoot =
  typeof __dirname === "string" ? path.resolve(__dirname) : process.cwd();

const nextConfig: NextConfig = {
  // 仅在显式 Docker 构建（DOCKER_BUILD=1）时产出 .next/standalone/server.js；
  // 非 Docker 的 `next start` / Vercel 构建保持默认输出，避免 standalone 与多锁文件告警
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  outputFileTracingRoot: appRoot,
  turbopack: {
    root: appRoot,
  },
};

export default nextConfig;
