import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/LoginForm";

export const metadata: Metadata = {
  title: "Sign In",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col px-6 py-24">
      <p className="display-caps text-center text-[0.6rem] text-[#9a8a6a]">
        Valegard
      </p>
      <h1 className="mt-3 text-center font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
        Sign In
      </h1>
      <p className="mt-4 text-center font-serif text-[#b4a382]">
        The city is closed to strangers. Ask your DM for an account.
      </p>

      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
