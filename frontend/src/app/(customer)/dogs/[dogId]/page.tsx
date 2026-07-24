import { DogProfile } from "@/components/domain/dog-profile";

/**
 * Server component purely to unwrap `params`, which is a Promise in Next 16.
 * The interactive view below it is a client component.
 */
export default async function CustomerDogPage({
  params,
}: {
  params: Promise<{ dogId: string }>;
}) {
  const { dogId } = await params;
  return <DogProfile dogId={dogId} backHref="/dogs" backLabel="My dogs" />;
}
