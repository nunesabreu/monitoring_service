// src/server.ts
import Fastify from "fastify";
import cors from "@fastify/cors";
import { productRoutes } from "./api/products";
import { webhookRoutes } from "./api/webhook";
import { prisma } from "./lib/prisma";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    transport:
      process.env.NODE_ENV === "development"
        ? { target: "pino-pretty" }
        : undefined,
  },
});

// Permite acesso ao body raw para validação do webhook Stripe
app.addContentTypeParser(
  "application/json",
  { parseAs: "buffer" },
  (req, body, done) => {
    try {
      (req as any).rawBody = body;
      done(null, JSON.parse(body.toString()));
    } catch (err: any) {
      done(err, undefined);
    }
  }
);

async function start() {
  // CORS
  await app.register(cors, {
    origin: process.env.FRONTEND_URL ?? "*",
    methods: ["GET", "POST", "DELETE", "PUT", "PATCH", "OPTIONS"],
  });

  // Rotas
  await app.register(productRoutes);
  await app.register(webhookRoutes);

  // Health check
  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  }));

  // Aguarda conexão com o banco antes de escutar
  await prisma.$connect();
  app.log.info("Conectado ao PostgreSQL.");

  const port = parseInt(process.env.PORT ?? "8080");
  await app.listen({ port, host: "0.0.0.0" });
  app.log.info(`API Server rodando em http://0.0.0.0:${port}`);
}

start().catch((err) => {
  console.error("Erro fatal ao iniciar servidor:", err);
  process.exit(1);
});
