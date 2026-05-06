// src/lib/notifier.ts
import axios from "axios";
import type { Product } from "@prisma/client";

const CIRCUIT_BREAKER_THRESHOLD = parseInt(process.env.CIRCUIT_BREAKER_THRESHOLD ?? "5");

export async function notifyTargetReached(product: Product, currentPrice: number) {
  const message =
    `🎯 *Preço alvo atingido!*\n\n` +
    `💰 Preço atual: R$ ${currentPrice.toFixed(2)}\n` +
    `🎯 Seu alvo: R$ ${Number(product.targetPrice).toFixed(2)}\n` +
    `🔗 [Ver produto](${product.url})\n\n` +
    `_Price Tracker_`;

  await sendTelegram(product.userId, message);
}

export async function notifyCircuitBreakerTriggered(product: Product, lastError: string) {
  const message =
    `⚡ *Circuit Breaker Ativado!*\n\n` +
    `🌐 Site: \`${product.siteType}\`\n` +
    `🔗 URL: \`${product.url}\`\n` +
    `❌ Erro: \`${lastError}\`\n\n` +
    `O produto foi marcado como \`needs_attention\` após ${CIRCUIT_BREAKER_THRESHOLD} falhas consecutivas.\n` +
    `Acesse o dashboard para investigar e reativar.`;

  // Notifica o admin do sistema
  const adminChatId = process.env.ADMIN_TELEGRAM_CHAT_ID;
  if (adminChatId) {
    await sendTelegram(adminChatId, message);
  }

  // Email para o admin
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    await sendEmail(
      adminEmail,
      "⚡ Circuit Breaker Ativado - Price Tracker",
      message.replace(/[*`]/g, "")
    );
  }
}

async function sendTelegram(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.warn("TELEGRAM_BOT_TOKEN não configurado — notificação ignorada.");
    return;
  }

  try {
    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text,
      parse_mode: "Markdown",
      disable_web_page_preview: false,
    });
  } catch (err: any) {
    console.error("Erro ao enviar Telegram:", err?.response?.data ?? err.message);
  }
}

async function sendEmail(to: string, subject: string, body: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("RESEND_API_KEY não configurado — email ignorado.");
    return;
  }

  try {
    await axios.post(
      "https://api.resend.com/emails",
      { from: "Price Tracker <alerts@yourdomain.com>", to: [to], subject, text: body },
      { headers: { Authorization: `Bearer ${apiKey}` } }
    );
  } catch (err: any) {
    console.error("Erro ao enviar email:", err?.response?.data ?? err.message);
  }
}
