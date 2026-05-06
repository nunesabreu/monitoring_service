# ◈ PriceWatch — Node.js + TypeScript + Fastify

Sistema de monitoramento de preços com backend em **Node.js** (Fastify + Prisma + BullMQ) e dashboard em **React**. Circuit Breaker integrado, webhook Stripe com validação de assinatura, e Docker pronto para deploy.

---

## Stack

| Camada       | Tecnologia                                         |
|--------------|----------------------------------------------------|
| Backend      | Node.js 20 · Fastify · TypeScript                  |
| ORM          | Prisma (PostgreSQL)                                |
| Filas        | BullMQ + Redis                                     |
| Scraping     | Axios + Cheerio (CSS selectors)                    |
| Pagamentos   | Stripe (Checkout + Webhooks)                       |
| Notificações | Telegram Bot API · Resend (Email)                  |
| Frontend     | React · Vite · TypeScript · Recharts               |
| Deploy       | Docker Compose (Postgres + Redis + API + Worker + Frontend) |

---

## Subir em desenvolvimento (Docker)

```bash
# 1. Clone e entre no projeto
cd price-tracker

# 2. Configure variáveis de ambiente (só as opcionais são necessárias agora)
cp .env.example .env

# 3. Sobe tudo (banco, redis, migrations, api, worker, frontend)
docker compose up -d --build

# Acesse:
# Frontend → http://localhost:5173
# API      → http://localhost:8080
# Health   → http://localhost:8080/health
```

---

## Desenvolvimento local (sem Docker)

**Pré-requisito:** PostgreSQL e Redis rodando localmente.

```bash
# Backend
cd backend
cp .env.example .env        # edite DATABASE_URL e REDIS_URL
npm install
npm run db:generate         # gera o Prisma Client
npx prisma migrate dev      # cria as tabelas
npm run dev                 # API na porta 8080

# Worker (outro terminal)
cd backend
npm run dev:worker

# Frontend (outro terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

---

## Adicionar um novo site

Abra `backend/src/scraper/index.ts` e:

**1. Crie a classe do scraper:**
```typescript
class ShopeeScraper implements PriceScraper {
  siteName = "shopee";

  async fetchPrice(url: string): Promise<number> {
    const $ = await fetchHtml(url);
    const price = extractPrice($, "._3n5NQx");
    if (!price) throw new Error("Shopee: seletor não encontrado");
    return price;
  }
}
```

**2. Registre no array `SCRAPERS`:**
```typescript
{ pattern: /shopee\.com\.br/, scraper: new ShopeeScraper() },
```

Pronto. O engine do worker vai usar automaticamente.

---

## Circuit Breaker

Quando um scraper falha **N vezes consecutivas** (padrão: 5), o sistema:

1. Marca o produto como `needs_attention` no banco
2. Para de tentar scraping automaticamente
3. Envia alerta via Telegram/Email para o admin

Para reativar após corrigir o seletor:
```bash
POST /products/:id/reactivate
```
Ou clique em **"Reativar monitoramento"** no dashboard.

Ajuste o threshold:
```env
CIRCUIT_BREAKER_THRESHOLD=5
```

---

## Webhook Stripe

| Evento                              | Ação                              |
|-------------------------------------|-----------------------------------|
| `customer.subscription.created/updated` | `subscriptionStatus = "active"` |
| `customer.subscription.deleted`    | `subscriptionStatus = "free"`     |
| `invoice.payment_failed`           | `subscriptionStatus = "past_due"` |
| `invoice.payment_succeeded`        | `subscriptionStatus = "active"`   |

**Impacto no plano:**
- `free` → check a cada 24h
- `active` → check a cada 15min

Para testar localmente com Stripe CLI:
```bash
stripe listen --forward-to localhost:8080/webhooks/stripe
```

---

## Estrutura de arquivos

```
price-tracker/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma        # Modelos do banco (User, Product, PriceHistory)
│   ├── src/
│   │   ├── server.ts            # Entry point API (Fastify)
│   │   ├── api/
│   │   │   ├── products.ts      # CRUD de produtos
│   │   │   └── webhook.ts       # Stripe webhook + validação HMAC
│   │   ├── worker/
│   │   │   └── index.ts         # BullMQ worker + scheduler + Circuit Breaker
│   │   ├── scraper/
│   │   │   └── index.ts         # Trait pattern: AmazonScraper, MLScraper, Generic
│   │   └── lib/
│   │       ├── prisma.ts        # Prisma Client singleton
│   │       ├── redis.ts         # Redis/IORedis singleton
│   │       └── notifier.ts      # Telegram + Email
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.tsx              # Dashboard completo
│   │   ├── main.tsx
│   │   ├── hooks/
│   │   │   └── useProducts.ts   # Hook com polling a cada 30s
│   │   └── lib/
│   │       └── api.ts           # Client REST tipado
│   ├── Dockerfile
│   └── vite.config.ts
├── docker-compose.yml
└── .env.example
```

---

## Deploy em produção

### Railway (mais simples)
1. Crie um projeto no [Railway](https://railway.app)
2. Adicione os serviços: PostgreSQL, Redis
3. Deploy do backend e worker como serviços separados apontando para este repo
4. Configure as variáveis de ambiente no painel

### VPS (DigitalOcean / Hetzner)
```bash
git clone <repo> && cd price-tracker
cp .env.example .env   # preencha as variáveis
docker compose up -d --build
```

---

## Roadmap MVP → v1

- [ ] Auth completa com JWT (login/registro)
- [ ] Suporte a Shopee e Americanas
- [ ] Página de detalhes do produto com gráfico completo
- [ ] Notificação WhatsApp (Twilio)
- [ ] Painel de logs de scraping por produto
- [ ] Testes com Vitest
