// src/worker/index.ts
import { Worker, Queue, QueueScheduler } from "bullmq";
import { prisma } from "../lib/prisma";
import { redis } from "../lib/redis";
import { scrapePrice } from "../scraper";
import { notifyTargetReached, notifyCircuitBreakerTriggered } from "../lib/notifier";

const QUEUE_NAME = "scrape-jobs";
const CIRCUIT_BREAKER_THRESHOLD = parseInt(process.env.CIRCUIT_BREAKER_THRESHOLD ?? "5");

export const scrapeQueue = new Queue(QUEUE_NAME, { connection: redis });

// ─── Scheduler: enfileira jobs periodicamente ─────────────────────────────────

export async function scheduleJobs() {
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      status: "active",
      OR: [
        { lastCheck: null },
        {
          lastCheck: {
            lt: new Date(Date.now() - 0), // calculado abaixo por produto
          },
        },
      ],
    },
  });

  // Filtra produtos cujo intervalo já passou
  const now = new Date();
  const due = products.filter((p) => {
    if (!p.lastCheck) return true;
    const intervalMs = p.checkIntervalMinutes * 60 * 1000;
    return now.getTime() - p.lastCheck.getTime() >= intervalMs;
  });

  for (const product of due) {
    await scrapeQueue.add(
      "scrape",
      { productId: product.id },
      {
        jobId: `scrape-${product.id}`, // evita duplicatas
        removeOnComplete: true,
        removeOnFail: 100,
      }
    );
  }

  if (due.length > 0) {
    console.log(`[scheduler] ${due.length} job(s) enfileirado(s).`);
  }
}

// ─── Worker: processa cada job ────────────────────────────────────────────────

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const { productId } = job.data as { productId: string };

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product || !product.isActive || product.status !== "active") return;

    console.log(`[worker] Scraping ${product.siteType} → ${product.url}`);

    try {
      const { price } = await scrapePrice(product.url);

      // Persiste preço e zera falhas
      await prisma.product.update({
        where: { id: productId },
        data: {
          lastPrice: price,
          lastCheck: new Date(),
          consecutiveFailures: 0,
        },
      });

      // Histórico
      await prisma.priceHistory.create({
        data: { productId, price },
      });

      // Lógica de notificação
      const target = Number(product.targetPrice);
      if (price <= target && !product.notified) {
        console.log(`[worker] 🎯 Preço alvo atingido para ${productId}`);
        await notifyTargetReached(product, price);
        await prisma.product.update({
          where: { id: productId },
          data: { notified: true },
        });
      } else if (price > target && product.notified) {
        // Preço subiu — reseta flag para notificar novamente no futuro
        await prisma.product.update({
          where: { id: productId },
          data: { notified: false },
        });
      }

      console.log(`[worker] ✓ ${product.siteType} preço: R$ ${price.toFixed(2)}`);
    } catch (err: any) {
      const errorMessage = err?.message ?? "Erro desconhecido";
      console.warn(`[worker] ✗ Falha ao scraping ${productId}: ${errorMessage}`);

      // Circuit Breaker: incrementa falhas
      const updated = await prisma.product.update({
        where: { id: productId },
        data: {
          consecutiveFailures: { increment: 1 },
          lastCheck: new Date(),
        },
      });

      if (updated.consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
        // Ativa o circuit breaker
        await prisma.product.update({
          where: { id: productId },
          data: { status: "needs_attention" },
        });

        console.error(
          `[worker] ⚡ CIRCUIT BREAKER ativado para ${productId} após ${CIRCUIT_BREAKER_THRESHOLD} falhas.`
        );

        await notifyCircuitBreakerTriggered(product, errorMessage);
      }
    }
  },
  {
    connection: redis,
    concurrency: 5,
  }
);

worker.on("failed", (job, err) => {
  console.error(`[worker] Job ${job?.id} falhou definitivamente:`, err.message);
});

// ─── Loop do scheduler (a cada 60s) ──────────────────────────────────────────

async function main() {
  console.log("[scheduler] Worker iniciado.");

  // Roda imediatamente e depois a cada 60s
  await scheduleJobs();
  setInterval(scheduleJobs, 60_000);
}

main().catch((err) => {
  console.error("Erro fatal no worker:", err);
  process.exit(1);
});
