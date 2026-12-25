"use client";

import { useRouter } from "next/navigation";

import AuthForm from "@/components/AuthForm";
import AuthShell from "@/components/AuthShell";

export default function SignupPage() {
  const router = useRouter();

  return (
    <AuthShell>
      <h1>Create an account</h1>
      <p className="auth__sub">Use email and password.</p>
      <AuthForm
        mode="signup"
        onSuccess={() => {
          router.push("/");
          router.refresh();
        }}
        onSwitch={() => router.push("/login")}
      />
    </AuthShell>
  );
}
