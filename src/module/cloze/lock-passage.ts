import { Prisma } from '@prisma/client';

// Starting an attempt and editing its passage must agree on the same version.
export async function lockClozePassage(
  tx: Prisma.TransactionClient,
  idClozePassage: string,
) {
  await tx.$queryRaw`
    SELECT "idClozePassage" FROM "ClozePassage"
    WHERE "idClozePassage" = ${idClozePassage}
    FOR UPDATE
  `;
}
