"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { markAnalyseFocus, scrollTopAndBlink } from "@/lib/analyseFocus";

export default function AnalyseLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Link
      href="/#analyse"
      className={className}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        if (pathname === "/") {
          scrollTopAndBlink();
          return;
        }
        markAnalyseFocus();
        router.push("/");
      }}
    >
      {children}
    </Link>
  );
}
