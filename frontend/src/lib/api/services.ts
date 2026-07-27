import type { AddOn, Service, ServiceCategory } from "@furbabies/shared";
import {
  addOns as addOnFixtures,
  businessHours as businessHoursFixture,
  blackouts as blackoutFixtures,
  capacityRules as capacityRuleFixtures,
  services as serviceFixtures,
} from "@/lib/mock/fixtures";
import { NotFoundError, respond } from "./_client";

export async function listServices(category?: ServiceCategory): Promise<Service[]> {
  const all = serviceFixtures.filter((s) => s.isActive);
  return respond(category ? all.filter((s) => s.category === category) : all);
}

export async function getService(id: string): Promise<Service> {
  const service = serviceFixtures.find((s) => s.id === id);
  if (!service) throw new NotFoundError("Service", id);
  return respond(service);
}

export async function listAddOns(): Promise<AddOn[]> {
  return respond(addOnFixtures);
}

export async function getShopConfig() {
  return respond({
    businessHours: businessHoursFixture,
    capacityRules: capacityRuleFixtures,
    blackouts: blackoutFixtures,
  });
}
