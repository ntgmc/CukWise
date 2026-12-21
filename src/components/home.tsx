import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, BatteryCharging, PlugZap, Cable, Car } from "lucide-react";
import { getProducts, getPrices, getReadings, getProduct } from "@/data/catalog";
import { guides } from "@/data/guides";
import { categories, currentPrice, dateLabel, money, specValue } from "@/lib/domain";
import Link from "./link";
import { ProductArt } from "./product-art";
import { SectionHeading, ReadingCard, GuideCard } from "./ui";

const departments = { powerbank: BatteryCharging, charger: PlugZap, cable: Cable, car: Car };

export default function Home({ children }: { children: ReactNode }) {
  const products = getProducts();
  const prices = getPrices();
  const readings = getReadings()
    .filter((r) => r.kind === "review")
    .slice(0, 2);
  const pair = [getProduct("10-mini"), getProduct("10-power")].filter((p) => !!p);
  const offers = products
    .flatMap((product) => {
      const price = currentPrice(prices, product.id);
      return price ? [{ product, price }] : [];
    })
    .sort((a, b) => b.price.recordedAt.localeCompare(a.price.recordedAt))
    .slice(0, 4);

  return (
    <>
      <section className="home-hero">
        <div className="hero-copy">
          <Link className="intro-label" href="/about">
            独立选购指南 · 收录 {products.length} 款产品 <ArrowUpRight size={14} />
          </Link>
          <h1>
            酷态科充电装备
            <br />
            怎么选？
          </h1>
          <p>从手机或笔记本出发，核对充电功率、重量和预算。</p>
          <div className="hero-actions">
            <Link className="button button-dark" href="/recommend">
              按设备帮我选 <ArrowRight size={17} />
            </Link>
            <Link className="text-link" href="/products">
              浏览产品库 <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        {pair.length === 2 && (
          <section className="decision-preview hero-product">
            <h2>同为 10 号，差在哪？</h2>
            <div className="preview-products hero-product-spec">
              {pair.map((p) => (
                <div key={p.id}>
                  <Link href={`/products/${p.id}`}>
                    <ProductArt product={p} priority />
                    <strong>{p.name}</strong>
                  </Link>
                  <span>
                    单口 PD <b>{specValue(p, "pdOutputW")}</b> · {specValue(p, "weightG")}
                  </span>
                </div>
              ))}
            </div>
            <Link href={`/compare?ids=${pair.map((p) => p.id).join(",")}`} className="preview-link">
              比较这两款 <ArrowRight size={16} />
            </Link>
          </section>
        )}
      </section>
      <nav className="category-rail" aria-label="按品类查看">
        {Object.entries(departments).map(([id, Icon]) => (
          <Link href={`/products?category=${id}`} key={id}>
            <Icon size={24} />
            <span>
              {categories[id as keyof typeof departments]}
              <small>{products.filter((p) => p.category === id && !p.baseProductId).length} 款标准产品</small>
            </span>
            <ArrowUpRight size={16} />
          </Link>
        ))}
      </nav>
      <section className="page-section">
        <SectionHeading
          title="随身充电"
          description="从轻便应急到笔记本供电，先看单口功率和重量。"
          href="/products?category=powerbank"
          label="全部移动电源"
        />
        <div className="product-grid">{children}</div>
      </section>
      <section className="page-section">
        <SectionHeading
          title="普通用户好价记录"
          description="按收录日展示。活动及优惠券可能已失效，点开查看用券条件和来源。"
          href="/deals"
          label="查找优惠"
        />
        <div className="price-list">
          {offers.length === 0 && <p className="inline-note">暂未收录普通用户好价，可查看其他价格记录。</p>}
          {offers.map(({ product, price }) => (
            <Link href={`/products/${product.id}#prices`} className="price-list-row" key={price.id}>
              <div className="price-thumb">
                <ProductArt product={product} />
              </div>
              <div className="price-list-main">
                <h3>{product.name}</h3>
                <span>
                  {price.platform} · {price.store}
                </span>
              </div>
              <div className="price-list-value">
                <strong>¥{money(price.amountCents)}</strong>
                <span>{dateLabel(price.recordedAt)}</span>
              </div>
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </div>
      </section>
      <section className="page-section">
        <SectionHeading title="按用途读指南" href="/insights" label={`全部 ${guides.length} 篇指南`} />
        <div className="reading-grid">
          {guides.slice(0, 4).map((guide) => (
            <GuideCard key={guide.id} guide={guide} />
          ))}
        </div>
      </section>
      <section className="page-section">
        <SectionHeading title="第三方评测" href="/insights#sources" label="评测与拆解" />
        <div className="reading-grid">
          {readings.map((reading) => (
            <ReadingCard key={reading.id} reading={reading} />
          ))}
        </div>
      </section>
    </>
  );
}
