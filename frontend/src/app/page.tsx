import Link from "next/link";
import { ArrowRight, ClipboardCheck, PawPrint } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/**
 * Dev-only portal switcher, standing in for authentication. Once real sign-in
 * exists (Phase 0 of `docs/PLAN.md`), `/` redirects by role and this goes away.
 */
const PORTALS = [
  {
    href: "/admin/today",
    icon: ClipboardCheck,
    title: "Staff view",
    description:
      "Today's board, check-in and check-out, the grooming calendar, customers, plans and payments.",
    cta: "Open the staff portal",
  },
  {
    href: "/dashboard",
    icon: PawPrint,
    title: "Customer view",
    description:
      "Book daycare and grooming, manage dogs and vaccination records, see credits and invoices.",
    cta: "Open the customer portal",
  },
];

export default function PortalSwitcher() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center justify-between px-4">
        <span className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <PawPrint className="size-4" aria-hidden />
          </span>
          Furbabies
        </span>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-12">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight">
            Daycare &amp; grooming management
          </h1>
          <p className="mt-2 text-muted-foreground">
            Frontend scaffold running on seeded mock data. Pick a portal to explore.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {PORTALS.map(({ href, icon: Icon, title, description, cta }) => (
            <Link key={href} href={href} className="group block">
              <Card className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-accent/40">
                <CardContent className="flex h-full flex-col gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="flex-1">
                    <h2 className="font-semibold">{title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{description}</p>
                  </div>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
                    {cta}
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>

        <p className="mt-8 text-xs text-muted-foreground">
          No authentication yet — this switcher replaces sign-in. Data lives in memory
          and resets on refresh.
        </p>
      </main>
    </div>
  );
}
