"use client";

import { useRouter } from "next/navigation";

import AuthForm from "@/components/AuthForm";
import AuthShell from "@/components/AuthShell";

export default function LoginPage() {
  const router = useRouter();

  return (
    <AuthShell>
      <h1>Sign in</h1>
      <p className="auth__sub">Use your email and password.</p>
      <AuthForm
        mode="signin"
        onSuccess={() => {
          router.push("/");
          router.refresh();
        }}
        onSwitch={() => router.push("/signup")}
      />
    </AuthShell>
  );
}
