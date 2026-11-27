import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { browserHasAccount, signedOutEntry } from "./entry";

/** Server-side "you're not signed in": /signup for new browsers, /login for returning ones. */
export async function redirectSignedOut(returnPath?: string): Promise<never> {
  const jar = await cookies();
  redirect(signedOutEntry(browserHasAccount(jar.getAll()), returnPath));
}
