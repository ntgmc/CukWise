import { useEffect, useState } from "react";
import type { PriceRecord } from "@/lib/domain";
import { validatePrice } from "@/lib/validation";
import { validateLibrary, type Library } from "@/lib/library";

export const apiOrigin = import.meta.env.PUBLIC_API_URL?.replace(/\/$/, "");
if (import.meta.env.PUBLIC_API_URL) {
  const url = new URL(apiOrigin);
  if (
    url.origin !== apiOrigin ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))
  )
    throw new Error("PUBLIC_API_URL 只允许 HTTPS 或本机 HTTP 来源，不含路径、参数和凭据。");
}
type Feed = {
  prices: PriceRecord[];
  library?: Library;
  tag?: string;
  status: "loading" | "failed" | "ready" | "static";
};
async function load(): Promise<Feed> {
  try {
    const response = await fetch(`${apiOrigin}/prices`, {
      headers: { Accept: "application/vnd.wattpick.catalog+json" },
      cache: "no-cache",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(7000),
    });
    const tag = response.headers.get("etag");
    if (!response.ok || !tag) throw new Error();
    const body = await response.json();
    const library = validateLibrary(body.library);
    const prices: PriceRecord[] = body.prices.map(validatePrice);
    const ids = new Set(library.products.map((p) => p.id));
    if (
      new Set(prices.map((p) => p.productId)).size !== prices.length ||
      prices.some((p) => !ids.has(p.productId))
    )
      throw new Error();
    return { status: "ready", tag, prices, library };
  } catch {
    return { status: "failed", prices: [] };
  }
}
// All islands share a single catalog revision, including the price and evidence used by the model.
let snapshot: Promise<Feed> | undefined;
export function usePrices(seed: PriceRecord[] = []) {
  const [feed, setFeed] = useState<Feed>(() =>
    apiOrigin ? { status: "loading", prices: [] } : { status: "static", prices: seed },
  );
  useEffect(() => {
    if (apiOrigin) (snapshot ??= load()).then(setFeed);
  }, []);
  const message =
    feed.status === "failed"
      ? "好价加载失败，暂用内置资料，请刷新重试。预算暂时无法核对。"
      : feed.status === "loading"
        ? "正在加载好价与资料…"
        : "";
  return { ...feed, message };
}
