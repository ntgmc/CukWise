import type { ReactNode } from "react";
import { ArrowUpRight, BatteryCharging, PlugZap, Cable, Car } from "lucide-react";
import { getProducts, getReadings } from "@/data/catalog";
import { guides } from "@/data/guides";
import { categories } from "@/lib/domain";
import Link from "./link";
import { SectionHeading, ReadingCard, GuideCard } from "./ui";

const departments = { charger: PlugZap, powerbank: BatteryCharging, cable: Cable, car: Car };
export default function Home({ children }: { children: ReactNode }) {
  const products = getProducts();
  const readings = getReadings().filter((r) => r.kind === "review");
  return (
    <>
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
          title="有好价依据的机型"
          description="按具体版本记录建议入手价，点价格查看出处和日期。"
          href="/deals"
          label="全部建议好价"
        />
        {children}
      </section>
      <section className="page-section">
        <SectionHeading title="按用途读指南" href="/insights" label={`全部 ${guides.length} 篇指南`} />
        <div className="reading-grid">
          {guides.slice(0, 4).map((g) => (
            <GuideCard key={g.id} guide={g} />
          ))}
        </div>
      </section>
      <section className="page-section">
        <SectionHeading title="第三方评测" href="/insights#sources" label="评测与拆解" />
        <div className="reading-grid">
          {readings.slice(0, 4).map((r) => (
            <ReadingCard key={r.id} reading={r} />
          ))}
        </div>
      </section>
    </>
  );
}
