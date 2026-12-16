export async function processGradingDelivery(
  isPending: () => Promise<boolean>,
  grade: () => Promise<void>,
  aggregate: () => Promise<void>,
): Promise<void> {
  if (await isPending()) await grade();
  await aggregate();
}
