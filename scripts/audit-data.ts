import { getProducts, getPrices, getReadings } from "../src/data/catalog";
import { catalogCoverage } from "../src/lib/coverage";
import { baseSpecs, categories } from "../src/lib/domain";
import { devices } from "../src/data/devices";
import { outputs } from "../src/data/outputs";

const report = catalogCoverage(getProducts(), getPrices(), getReadings());
const labels = new Map<string, string>(baseSpecs);
console.log("# WattPick 瓦选数据维护清单\n\n除限定版列外均按标准款统计。外部资料包含评测、拆解、视频和报道。\n");
console.log("| 品类 | 品牌 | 标准款 | 限定版 | 建议好价 | 外部资料 |\n| --- | ---: | ---: | ---: | ---: | ---: |");
for (const r of report.categories)
  console.log(
    `| ${categories[r.category]} | ${r.brands} | ${r.total} | ${r.editions} | ${r.priced} | ${r.researched} |`,
  );
const rules = Object.values(outputs);
console.log(
  `\n设备与通用需求 ${devices.length} 条。已核对部分单口档位 ${rules.filter((x) => x.single.length).length} 款，有同充分配 ${rules.filter((x) => x.simultaneous?.length).length} 款，其中逐口同充 PD 档齐全 ${rules.filter((x) => x.simultaneous?.some((group) => group.every((p) => p.pd))).length} 款。`,
);
console.log("\n## 待核实参数\n");
for (const { product: p, missing } of report.gaps)
  console.log(
    `- ${p.brand} ${p.model}（${p.id}） ${missing.map((k) => labels.get(k) ?? k).join("、")} ${p.sourceUrl}`,
  );
console.log(`\n## ${report.missingPrices.length} 款充电器与充电宝缺建议好价\n`);
console.log(report.missingPrices.map((p) => `${p.brand} ${p.model}`).join("、"));
