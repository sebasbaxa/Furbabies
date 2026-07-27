import type { Dog } from "@furbabies/shared";
import { store } from "@/lib/mock/store";
import { NotFoundError, respond, respondFast } from "./_client";

export async function listDogs(customerId?: string): Promise<Dog[]> {
  const dogs = store.data.dogs.filter(
    (d) => d.isActive && (!customerId || d.customerId === customerId),
  );
  return respond(dogs.sort((a, b) => a.name.localeCompare(b.name)));
}

/** Includes inactive dogs — admin rosters need to see retired records. */
export async function listAllDogs(): Promise<Dog[]> {
  return respond([...store.data.dogs].sort((a, b) => a.name.localeCompare(b.name)));
}

export async function getDog(id: string): Promise<Dog> {
  const dog = store.data.dogs.find((d) => d.id === id);
  if (!dog) throw new NotFoundError("Dog", id);
  return respond(dog);
}

export async function updateDog(id: string, patch: Partial<Dog>): Promise<Dog> {
  return respondFast(store.updateDog(id, patch));
}
