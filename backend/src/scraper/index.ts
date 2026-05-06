// src/scraper/index.ts
import axios from "axios";
import * as cheerio from "cheerio";

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface ScrapeResult {
  price: number;
  siteName: string;
}

export interface PriceScraper {
  siteName: string;
  fetchPrice(url: string): Promise<number>;
}

// ─── HTTP Helper ──────────────────────────────────────────────────────────────

const httpClient = axios.create({
  timeout: 30_000,
  headers: {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  },
});

export async function fetchHtml(url: string): Promise<cheerio.CheerioAPI> {
  const { data } = await httpClient.get<string>(url, {
    responseType: "text",
  });
  return cheerio.load(data);
}

// ─── Helpers de preço ─────────────────────────────────────────────────────────

/**
 * Converte "R$ 1.299,90" ou "$1,299.90" → 1299.90
 */
export function parsePriceString(raw: string): number | null {
  const cleaned = raw.replace(/[^\d,.]/g, "");
  if (!cleaned) return null;

  let normalized: string;
  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");

  if (hasComma && hasDot) {
    // Detecta último separador: se vírgula vem depois → formato BR (1.299,90)
    normalized =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (hasComma) {
    normalized = cleaned.replace(",", ".");
  } else {
    normalized = cleaned;
  }

  const value = parseFloat(normalized);
  return isNaN(value) ? null : value;
}

export function extractPrice($: cheerio.CheerioAPI, selector: string): number | null {
  const el = $(selector).first();
  if (!el.length) return null;
  const text = el.text().trim();
  return parsePriceString(text);
}

// ─── Scrapers ─────────────────────────────────────────────────────────────────

class AmazonScraper implements PriceScraper {
  siteName = "amazon";

  async fetchPrice(url: string): Promise<number> {
    const $ = await fetchHtml(url);

    const selectors = [
      ".a-price .a-offscreen",
      "#priceblock_ourprice",
      "#priceblock_dealprice",
      "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen",
      "#apex_desktop .a-price .a-offscreen",
      ".a-price-whole",
    ];

    for (const sel of selectors) {
      const price = extractPrice($, sel);
      if (price && price > 0) return price;
    }

    throw new Error(
      "Amazon: não foi possível extrair o preço. O layout pode ter mudado — verifique os seletores CSS."
    );
  }
}

class MercadoLivreScraper implements PriceScraper {
  siteName = "mercadolivre";

  async fetchPrice(url: string): Promise<number> {
    const $ = await fetchHtml(url);

    // Tenta combinar inteiro + centavos (layout atual do ML)
    const fraction = $(".andes-money-amount__fraction").first().text().trim();
    const cents = $(".andes-money-amount__cents").first().text().trim();

    if (fraction) {
      const priceStr = cents ? `${fraction},${cents}` : fraction;
      const price = parsePriceString(priceStr);
      if (price && price > 0) return price;
    }

    // Fallback
    const fallbacks = [
      ".price-tag-fraction",
      "[class*='price-tag-amount']",
      ".price-tag",
    ];

    for (const sel of fallbacks) {
      const price = extractPrice($, sel);
      if (price && price > 0) return price;
    }

    throw new Error(
      "Mercado Livre: não foi possível extrair o preço. O layout pode ter mudado."
    );
  }
}

class GenericScraper implements PriceScraper {
  siteName = "generic";

  async fetchPrice(url: string): Promise<number> {
    const $ = await fetchHtml(url);

    // 1. Schema.org itemprop="price"
    const itemPropEl = $("[itemprop='price']").first();
    if (itemPropEl.length) {
      const content = itemPropEl.attr("content");
      if (content) {
        const p = parsePriceString(content);
        if (p && p > 0) return p;
      }
      const p = parsePriceString(itemPropEl.text());
      if (p && p > 0) return p;
    }

    // 2. JSON-LD Product schema
    $("script[type='application/ld+json']").each((_, el) => {
      try {
        const json = JSON.parse($(el).html() ?? "{}");
        const price = json?.offers?.price;
        if (typeof price === "number" && price > 0) return price;
        if (typeof price === "string") {
          const p = parsePriceString(price);
          if (p && p > 0) return p;
        }
      } catch {
        // ignora JSON inválido
      }
    });

    // 3. Seletores comuns
    const fallbacks = [
      ".product-price",
      ".sale-price",
      ".current-price",
      "[class*='price']:not([class*='shipping']):not([class*='old'])",
      "[id*='price']",
    ];

    for (const sel of fallbacks) {
      const el = $(sel).first();
      if (!el.length) continue;

      const dataPriceAttr = el.attr("data-price");
      if (dataPriceAttr) {
        const p = parsePriceString(dataPriceAttr);
        if (p && p > 0.01 && p < 1_000_000) return p;
      }

      const p = parsePriceString(el.text());
      if (p && p > 0.01 && p < 1_000_000) return p;
    }

    throw new Error(
      "Scraper genérico: não foi possível extrair o preço. Considere implementar um scraper dedicado para este site."
    );
  }
}

// ─── Registry / Factory ───────────────────────────────────────────────────────

/**
 * Para adicionar um novo site:
 *  1. Crie uma classe implementando PriceScraper
 *  2. Adicione uma entrada aqui com o padrão de URL
 */
const SCRAPERS: Array<{ pattern: RegExp; scraper: PriceScraper }> = [
  { pattern: /amazon\.com(\.br)?/, scraper: new AmazonScraper() },
  { pattern: /mercadolivre\.com\.br|mercadolibre\.com/, scraper: new MercadoLivreScraper() },
];

const GENERIC = new GenericScraper();

export function resolveScraper(url: string): PriceScraper {
  const match = SCRAPERS.find(({ pattern }) => pattern.test(url));
  return match?.scraper ?? GENERIC;
}

export async function scrapePrice(url: string): Promise<ScrapeResult> {
  const scraper = resolveScraper(url);
  const price = await scraper.fetchPrice(url);
  return { price, siteName: scraper.siteName };
}
