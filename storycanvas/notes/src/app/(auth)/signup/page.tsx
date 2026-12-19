import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import BoardPreview from "@/components/BoardPreview";
import SignupGate from "@/components/SignupGate";
import { authSwitchHref } from "@/lib/paths";
import "../auth-extras.css";

export const metadata = { title: "Create a free account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ returnUrl?: string | string[] }> }) {
  const { returnUrl } = await searchParams;
  return (
    <>
      <SignupGate />
      <p className="eyebrow">BIBLIARCH · NOTES</p>
      <h1>Create your free account</h1>
      <p>One account for Notes, Books and Activities.</p>
      <BoardPreview />
      <ul className="auth-perks">
        <li>Free, no card needed</li>
        <li>Works on your phone and your computer</li>
        <li>Save work across Notes, Books and Activities</li>
        <li>Plan characters, plots and worlds on boards</li>
      </ul>
      <AuthForm mode="signup" />
      <Link href={authSwitchHref("/login", returnUrl)} className="switch-mode">Already have an account? Log in</Link>
    </>
  );
}
