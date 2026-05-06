// src/api/webhook.ts
import type { FastifyInstance } from "fastify";
import Stripe from "stripe";
import { prisma } from "../lib/prisma";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "", {
  apiVersion: "2024-06-20",
});

export async function webhookRoutes(app: FastifyInstance) {
  // Stripe exige o body raw (Buffer) para validar a assinatura
  app.post(
    "/webhooks/stripe",
    {
      config: { rawBody: true }, // requer o plugin fastify-raw-body ou addContentTypeParser
    },
    async (request, reply) => {
      const sig = request.headers["stripe-signature"];

      if (!sig || !process.env.STRIPE_WEBHOOK_SECRET) {
        return reply.status(400).send({ error: "Missing signature or secret" });
      }

      let event: Stripe.Event;

      try {
        // Valida assinatura HMAC-SHA256 do Stripe
        event = stripe.webhooks.constructEvent(
          (request as any).rawBody ?? Buffer.from(JSON.stringify(request.body)),
          sig,
          process.env.STRIPE_WEBHOOK_SECRET
        );
      } catch (err: any) {
        console.warn("[webhook] Assinatura inválida:", err.message);
        return reply.status(401).send({ error: "Invalid signature" });
      }

      console.log(`[webhook] Evento Stripe: ${event.type}`);

      switch (event.type) {
        case "customer.subscription.created":
        case "customer.subscription.updated": {
          const sub = event.data.object as Stripe.Subscription;
          await updateSubscription(sub.customer as string, "active");
          break;
        }

        case "customer.subscription.deleted": {
          const sub = event.data.object as Stripe.Subscription;
          await updateSubscription(sub.customer as string, "free");
          break;
        }

        case "invoice.payment_failed": {
          const inv = event.data.object as Stripe.Invoice;
          await updateSubscription(inv.customer as string, "past_due");
          break;
        }

        case "invoice.payment_succeeded": {
          const inv = event.data.object as Stripe.Invoice;
          await updateSubscription(inv.customer as string, "active");
          break;
        }

        default:
          console.log(`[webhook] Evento não processado: ${event.type}`);
      }

      // Stripe espera HTTP 200 para confirmar recebimento
      return reply.status(200).send({ received: true });
    }
  );
}

async function updateSubscription(stripeCustomerId: string, status: string) {
  if (!stripeCustomerId) return;

  await prisma.user.updateMany({
    where: { stripeCustomerId },
    data: { subscriptionStatus: status },
  });

  console.log(`[webhook] Customer ${stripeCustomerId} → ${status}`);
}
