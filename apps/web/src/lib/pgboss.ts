import PgBoss from "pg-boss";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://alphatv:alphatv@localhost:5432/alphatv";

let bossPromise: Promise<PgBoss> | null = null;

export async function getPgboss(): Promise<PgBoss> {
  if (bossPromise) return bossPromise;

  bossPromise = (async () => {
    const boss = new PgBoss(DATABASE_URL);
    boss.on("error", (error) => console.error("pg-boss error:", error));
    await boss.start();
    console.log("pg-boss publisher started");
    return boss;
  })();

  return bossPromise;
}
