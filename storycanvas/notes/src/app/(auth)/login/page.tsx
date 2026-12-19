import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import ForgotPassword from "@/components/ForgotPassword";
import { authSwitchHref } from "@/lib/paths";
import "../auth-extras.css";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ returnUrl?: string | string[] }> }) {
  // An invite link's returnUrl must survive "New here?", or a newcomer loses the invite.
  const { returnUrl } = await searchParams;
  return (
    <>
      <p className="eyebrow">BIBLIARCH · NOTES</p>
      <h1>Welcome back</h1>
      <p>One account for Notes, Books and Activities.</p>
      <AuthForm mode="login" />
      <ForgotPassword />
      <Link href={authSwitchHref("/signup", returnUrl)} className="switch-mode">New here? Create a free account</Link>
    </>
  );
}
