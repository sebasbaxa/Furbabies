import { buildServer } from "./server.js";
import { env } from "./env.js";
import { prisma } from "./db.js";

const app = await buildServer();

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Furbabies API listening on http://localhost:${env.PORT}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

/** Drain in-flight requests and close the pool before exiting. */
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
