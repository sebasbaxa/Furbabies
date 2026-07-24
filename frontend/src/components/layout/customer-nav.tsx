"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./theme-toggle";
import { Brand, PortalSwitchLink } from "./brand";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Home" },
  { href: "/bookings", label: "Bookings" },
  { href: "/dogs", label: "My dogs" },
  { href: "/billing", label: "Billing" },
];

export function CustomerNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4">
        <Brand href="/dashboard" />

        <nav className="hidden items-center gap-1 sm:flex">
          {NAV.map(({ href, label }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm transition-colors",
                  active
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Button asChild size="sm">
            <Link href="/book">Book a visit</Link>
          </Button>
          <ThemeToggle />
        </div>
      </div>

      {/* Mobile nav row */}
      <div className="flex items-center gap-1 overflow-x-auto border-t px-3 py-1.5 sm:hidden">
        {NAV.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors",
                active
                  ? "bg-accent font-medium text-accent-foreground"
                  : "text-muted-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
        <div className="ml-auto shrink-0">
          <PortalSwitchLink to="admin" />
        </div>
      </div>
    </header>
  );
}

export function CustomerFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 text-xs text-muted-foreground">
        <span>Furbabies Daycare &amp; Grooming</span>
        <div className="hidden sm:block">
          <PortalSwitchLink to="admin" />
        </div>
      </div>
    </footer>
  );
}
