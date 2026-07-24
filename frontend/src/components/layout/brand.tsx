import Link from "next/link";
import { ArrowLeftRight, PawPrint } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({
  href = "/",
  className,
}: {
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}
    >
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <PawPrint className="size-4" aria-hidden />
      </span>
      <span>Furbabies</span>
    </Link>
  );
}

/**
 * Stands in for auth. Until real sign-in exists, jumping between the staff and
 * customer views is the fastest way to review both sides of a change.
 */
export function PortalSwitchLink({ to }: { to: "admin" | "customer" }) {
  const href = to === "admin" ? "/admin/today" : "/dashboard";
  const label = to === "admin" ? "Switch to staff view" : "Switch to customer view";

  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </Link>
  );
}
