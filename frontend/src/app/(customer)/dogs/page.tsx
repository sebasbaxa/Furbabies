"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { DogCard } from "@/components/domain/dog-card";
import { useApi } from "@/hooks/use-api";
import { listDogs } from "@/lib/api/dogs";
import { DEMO_CUSTOMER_ID } from "@/lib/api/customers";

export default function MyDogsPage() {
  const { data: dogs } = useApi(() => listDogs(DEMO_CUSTOMER_ID), []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My dogs"
        description="Profiles, vaccination records and care instructions."
        actions={
          <Button disabled title="Adding dogs arrives with the real API">
            <Plus className="size-4" aria-hidden />
            Add a dog
          </Button>
        }
      />

      {!dogs ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dogs.map((dog) => (
            <DogCard key={dog.id} dog={dog} href={`/dogs/${dog.id}`} />
          ))}
        </div>
      )}
    </div>
  );
}
