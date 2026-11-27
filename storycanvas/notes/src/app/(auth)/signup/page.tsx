import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import { authSwitchHref } from "@/lib/paths";

export const metadata = { title: "Create an account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ returnUrl?: string | string[] }> }) {
  const { returnUrl } = await searchParams;
  return (
    <>
      <p className="eyebrow">BIBLIARCH · NOTES</p>
      <h1>Create your account</h1>
      <p>One account for Notes and Books.</p>
      <AuthForm mode="signup" />
      <Link href={authSwitchHref("/login", returnUrl)} className="switch-mode">Already have an account? Log in</Link>
    </>
  );
}
