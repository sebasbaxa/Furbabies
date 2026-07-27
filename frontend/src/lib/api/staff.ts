import type { Shift, StaffProfile } from "@furbabies/shared";
import { shifts as shiftFixtures, staff as staffFixtures } from "@/lib/mock/fixtures";
import { NotFoundError, respond } from "./_client";

export async function listStaff(): Promise<StaffProfile[]> {
  return respond(staffFixtures);
}

export async function listGroomers(): Promise<StaffProfile[]> {
  return respond(staffFixtures.filter((s) => s.isGroomer && s.active));
}

export async function getStaff(id: string): Promise<StaffProfile> {
  const member = staffFixtures.find((s) => s.id === id);
  if (!member) throw new NotFoundError("Staff", id);
  return respond(member);
}

export async function listShifts(staffId?: string): Promise<Shift[]> {
  return respond(
    staffId ? shiftFixtures.filter((s) => s.staffId === staffId) : shiftFixtures,
  );
}

/**
 * Stand-in for "who is logged in at the front desk". Check-in and check-out
 * stamp this name onto the attendance record.
 */
export const ACTING_STAFF_NAME = "Theo Nakamura";
