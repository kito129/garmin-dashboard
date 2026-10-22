import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authEnabled, safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : "/");
  if (!authEnabled()) redirect(next);

  return (
    <main className="bg-brand-ink flex min-h-svh items-center justify-center p-4">
      <div className="bg-card w-full max-w-sm overflow-hidden rounded-xl border shadow-xl">
        <Image src="/brand/rrc-logo.jpg" alt="Risotto Racing Club" width={1536} height={1024} priority className="h-auto w-full" />
        {/* A plain form post: signing in works even before JavaScript loads. */}
        <form action="/api/login" method="post" className="flex flex-col gap-4 p-6">
          <div>
            <h1 className="text-lg font-semibold">{APP_NAME}</h1>
            <p className="text-muted-foreground text-sm">Enter the dashboard password to continue.</p>
          </div>
          <input type="hidden" name="next" value={next} />
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
            {params.error && <p className="text-destructive text-sm">Wrong password, try again.</p>}
          </div>
          <Button type="submit">Sign in</Button>
        </form>
      </div>
    </main>
  );
}
