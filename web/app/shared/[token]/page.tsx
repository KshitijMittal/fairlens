import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import Report from "@/components/report/Report";
import type { Analysis } from "@/components/report/types";

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const origin = process.env.API_ORIGIN ?? "http://127.0.0.1:7860";
  const res = await fetch(`${origin}/v1/shared/${encodeURIComponent(token)}`, {
    cache: "no-store",
    headers: { cookie: (await cookies()).toString() },
  });
  if (!res.ok) {
    notFound();
  }
  const result: Analysis = await res.json();
  return <Report result={result} viewer token={token} />;
}
