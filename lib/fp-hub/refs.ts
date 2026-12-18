/**
 * Sequential human references (DOC-00001, EV-00001). Retries when a concurrent
 * insert took the same number (unique constraint on ref).
 */
import { Prisma } from "@prisma/client";

export async function withRef<T>(prefix: string, latest: () => Promise<string | null>, create: (ref: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await latest();
    const n = (last ? Number(last.slice(prefix.length + 1)) || 0 : 0) + 1 + attempt;
    try {
      return await create(`${prefix}-${String(n).padStart(5, "0")}`);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && String(e.meta?.target ?? "").includes("ref")) continue;
      throw e;
    }
  }
  throw new Error("Could not allocate a reference number. Please try again.");
}
