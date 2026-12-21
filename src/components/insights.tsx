import { useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { categories, readingKinds, type Reading } from "@/lib/domain";
import { matchesQuery } from "@/lib/search";
import { SectionHeading, ReadingCard, EmptyState } from "./ui";

type IndexedReading = Reading & { categories: string[]; models: string };
export default function Insights({ readings }: { readings: IndexedReading[] }) {
  const searchField = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("all");
  const [kind, setKind] = useState("all");
  const [query, setQuery] = useState("");
  const filtered = readings.filter(
    (r) =>
      (kind === "all" || r.kind === kind) &&
      (category === "all" || r.categories.includes(category)) &&
      (!query || matchesQuery(`${r.title} ${r.description} ${r.author} ${r.models}`, query)),
  );
  function reset() {
    setQuery("");
    setCategory("all");
    setKind("all");
    searchField.current?.focus();
  }
  return (
    <section className="page-section" id="sources">
      <SectionHeading title="评测与外部资料" description="选择标题可打开原文或视频。" />
      <div className="catalog-toolbar">
        <div className="input-search">
          <Search size={18} />
          <input
            ref={searchField}
            aria-label="搜索选购资料"
            placeholder="搜索型号、用途或作者"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              className="icon-button"
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                searchField.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <label className="sort-field">
          品类
          <select aria-label="资料品类" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">全部品类</option>
            {Object.entries(categories).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="filter-tabs" role="group" aria-label="资料类型">
        {[["all", "全部资料"], ...Object.entries(readingKinds)].map(([id, label]) => (
          <button
            key={id}
            className={kind === id ? "active" : ""}
            aria-pressed={kind === id}
            onClick={() => setKind(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="results-line" aria-live="polite">
        找到 {filtered.length} 篇资料
      </p>
      {filtered.length ? (
        <div className="reading-grid">
          {filtered.map((r) => (
            <ReadingCard key={r.id} reading={r} />
          ))}
        </div>
      ) : (
        <EmptyState title="没有找到这类资料" description="试试产品型号，或清空搜索、品类和资料类型。">
          <button className="button" onClick={reset}>
            清空条件，重新查找
          </button>
        </EmptyState>
      )}
    </section>
  );
}
