// src/api/products.ts
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { resolveScraper } from "../scraper";

const CreateProductSchema = z.object({
  url: z.string().url("URL inválida"),
  targetPrice: z.number().positive("Preço alvo deve ser positivo"),
});

// Helper: extrai userId do header (em produção: validar JWT)
function getUserId(request: any): string | null {
  return request.headers["x-user-id"] ?? null;
}

export async function productRoutes(app: FastifyInstance) {
  // POST /products
  app.post("/products", async (request, reply) => {
    const userId = getUserId(request);
    if (!userId) return reply.status(401).send({ error: "Unauthorized" });

    const result = CreateProductSchema.safeParse(request.body);
    if (!result.success) {
      return reply.status(400).send({ error: result.error.flatten() });
    }

    const { url, targetPrice } = result.data;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return reply.status(401).send({ error: "Usuário não encontrado" });

    const scraper = resolveScraper(url);
    const checkIntervalMinutes = user.subscriptionStatus === "active" ? 15 : 1440;

    const product = await prisma.product.create({
      data: {
        userId,
        url,
        siteType: scraper.siteName,
        targetPrice,
        checkIntervalMinutes,
        status: "active",
      },
    });

    return reply.status(201).send(product);
  });

  // GET /products
  app.get("/products", async (request, reply) => {
    const userId = getUserId(request);
    if (!userId) return reply.status(401).send({ error: "Unauthorized" });

    const products = await prisma.product.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        priceHistory: {
          orderBy: { timestamp: "desc" },
          take: 30,
        },
      },
    });

    return reply.send(products);
  });

  // GET /products/:id
  app.get<{ Params: { id: string } }>("/products/:id", async (request, reply) => {
    const userId = getUserId(request);
    if (!userId) return reply.status(401).send({ error: "Unauthorized" });

    const product = await prisma.product.findFirst({
      where: { id: request.params.id, userId },
      include: {
        priceHistory: {
          orderBy: { timestamp: "desc" },
          take: 90,
        },
      },
    });

    if (!product) return reply.status(404).send({ error: "Produto não encontrado" });
    return reply.send(product);
  });

  // DELETE /products/:id
  app.delete<{ Params: { id: string } }>("/products/:id", async (request, reply) => {
    const userId = getUserId(request);
    if (!userId) return reply.status(401).send({ error: "Unauthorized" });

    const product = await prisma.product.findFirst({
      where: { id: request.params.id, userId },
    });

    if (!product) return reply.status(404).send({ error: "Produto não encontrado" });

    await prisma.product.delete({ where: { id: request.params.id } });
    return reply.status(204).send();
  });

  // POST /products/:id/reactivate — reseta o circuit breaker
  app.post<{ Params: { id: string } }>("/products/:id/reactivate", async (request, reply) => {
    const userId = getUserId(request);
    if (!userId) return reply.status(401).send({ error: "Unauthorized" });

    const product = await prisma.product.findFirst({
      where: { id: request.params.id, userId },
    });

    if (!product) return reply.status(404).send({ error: "Produto não encontrado" });

    const updated = await prisma.product.update({
      where: { id: request.params.id },
      data: { status: "active", consecutiveFailures: 0 },
    });

    return reply.send({ message: "Produto reativado com sucesso", product: updated });
  });
}
