import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import type { Listing } from "@/data/catalog";
import { categories } from "@/lib/domain";
import {
  defaults,
  readFilters,
  writeFilters,
  filterListings,
  powers,
  budgets,
  capacities,
  protocols,
  type Filters,
} from "@/lib/filters";
import { useSelection } from "./selection";
import { ProductCard } from "./product-card";
import { EmptyState } from "./ui";
import Link from "./link";
import { useListings } from "./price-feed";

export function ProductExplorer({ products: seed }: { products: Listing[] }) {
  const { products, message } = useListings(seed);
  const [filters, setFilters] = useState(defaults);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { favorites } = useSelection();
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => setFilters(readFilters(new URLSearchParams(location.search))), []);
  useEffect(() => {
    if (filters !== defaults) document.documentElement.classList.remove("filtered-entry");
  }, [filters]);
  function update(changes: Partial<Filters>) {
    const next = { ...filters, ...changes };
    setFilters(next);
    const url = new URL(location.href);
    writeFilters(url.searchParams, next);
    history.replaceState(null, "", url);
  }
  const search = useDeferredValue(filters.q);
  const filtered = useMemo(
    () => filterListings(products, { ...filters, q: search }, favorites),
    [products, filters, search, favorites],
  );
  const searching = search !== filters.q;
  const {
    category,
    brand,
    q,
    tag,
    editions,
    power,
    capacity,
    protocol,
    budget,
    sort,
    favorites: onlyFavorites,
  } = filters;
  function reset() {
    update({ ...defaults, favorites: onlyFavorites });
    searchField.current?.focus();
  }
  const noFavorites = onlyFavorites && favorites.length === 0;
  const selected = [
    brand,
    tag,
    editions && "包含限定版本",
    power && `单口 PD ≥ ${power} W`,
    protocol,
    capacity && `容量 ≥ ${capacity} mAh`,
    budget && `建议好价 ≤ ¥${Number(budget) / 100}`,
  ].filter(Boolean);
  const active = category !== "all" || q || selected.length > 0 || sort !== "default";
  return (
    <>
      {message && <p role="status">{message}</p>}
      <div className="catalog-toolbar">
        <div className="input-search">
          <Search size={18} />
          <input
            ref={searchField}
            aria-label="搜索产品名称或型号"
            placeholder="搜型号、用途或协议"
            value={q}
            onChange={(e) => update({ q: e.target.value })}
          />
          {q && (
            <button
              className="icon-button"
              onClick={() => {
                update({ q: "" });
                searchField.current?.focus();
              }}
              aria-label="清除搜索"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <label className="sort-field">
          <select aria-label="产品排序" value={sort} onChange={(e) => update({ sort: e.target.value })}>
            <option value="default">默认排序</option>
            <option value="weight">重量从轻到重</option>
            <option value="power">标称输出从高到低</option>
            <option value="pd">单口 PD 从高到低</option>
            <option value="price">建议好价从低到高</option>
          </select>
        </label>
      </div>
      <div className="filter-tabs" role="group" aria-label="产品分类">
        {Object.entries({ all: "全部产品", ...categories }).map(([key, label]) => (
          <button
            key={key}
            className={category === key ? "active" : ""}
            aria-pressed={category === key}
            onClick={() => update({ category: key })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="catalog-filter-layout">
        <div className="catalog-filter-heading">
          <button
            className="text-button catalog-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontal size={16} />
            {filtersOpen ? "收起筛选" : "筛选条件"}
            {selected.length > 0 && `（${selected.length}）`}
            <ChevronDown size={16} />
          </button>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={onlyFavorites}
              onChange={(e) => update({ favorites: e.target.checked })}
            />
            只看收藏
          </label>
          {active && (
            <button className="text-button" onClick={reset}>
              <X size={15} />
              清空筛选
            </button>
          )}
        </div>
        {selected.length > 0 && (
          <p className="catalog-filter-summary" aria-label="已选条件">
            已选：{selected.join(" · ")}
          </p>
        )}
        <div id="catalog-filters" className={`catalog-filter-panel${filtersOpen ? " is-open" : ""}`}>
          <div className="catalog-subfilters">
            <div className="filter-tags">
              <span>偏好</span>
              {["轻便", "自带线", "磁吸", "笔记本", "桌面"].map((value) => (
                <button
                  key={value}
                  aria-pressed={tag === value}
                  className={tag === value ? "active" : ""}
                  onClick={() => update({ tag: tag === value ? "" : value })}
                >
                  {value}
                </button>
              ))}
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={editions}
                onChange={(e) => update({ editions: e.target.checked })}
              />
              包含限定版本
            </label>
          </div>
          <div className="catalog-advanced">
            <label>品牌
              <select value={brand} onChange={e=>update({brand:e.target.value})}>
                <option value="">全部品牌</option>
                {[...new Set(products.map(p=>p.brand))].map(b=><option key={b}>{b}</option>)}
              </select>
            </label>
            <label>
              单口 PD 至少
              <select
                aria-label="单口 PD 最低功率"
                value={power}
                onChange={(e) => update({ power: e.target.value })}
              >
                <option value="">不限</option>
                {powers.map((w) => (
                  <option key={w} value={w}>
                    {w} W
                  </option>
                ))}
              </select>
            </label>
            <label>
              快充协议
              <select
                aria-label="筛选快充协议"
                value={protocol}
                onChange={(e) => update({ protocol: e.target.value })}
              >
                <option value="">不限</option>
                {protocols.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              电池容量至少
              <select value={capacity} onChange={(e) => update({ capacity: e.target.value })}>
                <option value="">不限</option>
                {capacities.map((value) => (
                  <option key={value} value={value}>
                    {value} mAh
                  </option>
                ))}
              </select>
            </label>
            <label>
              建议好价上限
              <select
                aria-label="建议好价预算"
                value={budget}
                onChange={(e) => update({ budget: e.target.value })}
              >
                <option value="">不限</option>
                {budgets.map((value) => (
                  <option key={value} value={value}>
                    ¥{Number(value) / 100}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
      <div className="results-line" aria-busy={searching}>
        <span aria-live="polite">
          {budget && message ? "预算筛选暂不可用" : `找到 ${filtered.length} 款${onlyFavorites ? "收藏 · 收藏保存在当前浏览器" : "产品"}`}
        </span>
        <span>
          {budget || sort === "price"
            ? "仅按建议入手价比较"
            : q.trim() || onlyFavorites
              ? "搜索和收藏含限定版"
              : "最多对比 4 款"}
        </span>
      </div>
      {filtered.length ? (
        <div className="product-grid" inert={searching}>
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} unavailable={!!message} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            budget && message ? "暂时无法核对预算" : noFavorites ? "还没有收藏产品" : onlyFavorites ? "没有符合条件的收藏" : "没有找到符合条件的产品"
          }
          description={
            noFavorites
              ? "点击产品旁的爱心，下次用同一浏览器就能接着挑。"
              : budget
                ? message || "暂无建议好价的型号不参与预算筛选。"
                : "试试减少筛选条件，或换一个名称、型号。"
          }
          href={noFavorites ? "/products" : undefined}
          label="浏览产品库"
        >
          {!noFavorites && budget && (
            <button className="text-link" onClick={() => update({ budget: "" })}>
              只取消预算上限
            </button>
          )}
          {!noFavorites && active && (
            <button className="button" onClick={reset}>
              清空条件，{onlyFavorites ? "查看收藏" : "重新查找"}
            </button>
          )}
        </EmptyState>
      )}
      {!searching && onlyFavorites && filtered.length >= 2 && filtered.length <= 4 && (
        <Link
          className="button button-dark compare-saved"
          href={`/compare?ids=${filtered.map((p) => p.id).join(",")}`}
        >
          对比这 {filtered.length} 款收藏
        </Link>
      )}
    </>
  );
}
