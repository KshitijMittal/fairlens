import { NextRequest, NextResponse } from "next/server";

// Forward the visitor IP to the API behind a secret the backend can verify.
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  const secret = process.env.TRUSTED_PROXY_SECRET;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (secret && ip) {
    headers.set("x-fairlens-client-ip", ip);
    headers.set("x-fairlens-proxy-secret", secret);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/api/:path*" };
