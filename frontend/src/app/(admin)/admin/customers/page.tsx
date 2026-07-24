"use client";

import Link from "next/link";
import { useState } from "react";
import { Search, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { EmptyState } from "@/components/domain/empty-state";
import { VaccinationBadge } from "@/components/domain/vaccination-badge";
import { useApi } from "@/hooks/use-api";
import { listCustomers } from "@/lib/api/customers";
import { listAllDogs } from "@/lib/api/dogs";
import { dogsNeedingBoosters } from "@/lib/domain/vaccinations";
import { SIZE_LABELS } from "@/lib/domain/pricing";

export default function AdminCustomersPage() {
  const [query, setQuery] = useState("");

  const { data: customers } = useApi(() => listCustomers(), []);
  const { data: dogs } = useApi(() => listAllDogs(), []);

  if (!customers || !dogs) return <Skeleton className="h-96" />;

  const needle = query.trim().toLowerCase();
  const filtered = customers.filter((customer) => {
    if (!needle) return true;
    const theirDogs = dogs.filter((d) => d.customerId === customer.id);
    return (
      customer.name.toLowerCase().includes(needle) ||
      customer.email.toLowerCase().includes(needle) ||
      theirDogs.some((d) => d.name.toLowerCase().includes(needle))
    );
  });

  const lapsing = dogsNeedingBoosters(dogs);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers & dogs"
        description={`${customers.length} customers · ${dogs.filter((d) => d.isActive).length} dogs`}
      />

      {lapsing.length > 0 && (
        <Card className="border-warning/40 bg-warning/8">
          <CardContent className="flex flex-wrap items-center gap-3">
            <ShieldAlert
              className="size-4 text-warning-foreground dark:text-warning"
              aria-hidden
            />
            <p className="text-sm">
              <span className="font-medium">{lapsing.length} dogs</span> have vaccinations
              lapsing within 30 days:{" "}
              <span className="text-muted-foreground">
                {lapsing
                  .slice(0, 5)
                  .map((d) => d.name)
                  .join(", ")}
                {lapsing.length > 5 && ` and ${lapsing.length - 5} more`}
              </span>
            </p>
          </CardContent>
        </Card>
      )}

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by owner, email or dog"
          className="pl-9"
          aria-label="Search customers"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matches"
          description="Try a different name or email."
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Dogs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((customer) => {
                  const theirDogs = dogs.filter(
                    (d) => d.customerId === customer.id && d.isActive,
                  );
                  return (
                    <TableRow key={customer.id}>
                      <TableCell>
                        <Link
                          href={`/admin/customers/${customer.id}`}
                          className="font-medium hover:underline"
                        >
                          {customer.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <span className="block">{customer.email}</span>
                        <span className="block tabular-nums">{customer.phone}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          {theirDogs.map((dog) => (
                            <Link
                              key={dog.id}
                              href={`/admin/dogs/${dog.id}`}
                              className="flex items-center gap-2 rounded-lg border px-2 py-1 transition-colors hover:border-primary/50 hover:bg-accent/40"
                            >
                              <DogAvatar dog={dog} size="sm" />
                              <span className="text-sm">
                                <span className="font-medium">{dog.name}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {SIZE_LABELS[dog.sizeGroup]}
                                </span>
                              </span>
                              <VaccinationBadge dog={dog} showIcon={false} />
                            </Link>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
