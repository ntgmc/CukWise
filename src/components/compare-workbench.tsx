import { useEffect, useRef, useState } from "react";
import { useLiveSelection, useSelection } from "./selection";
import { ProductArt } from "./product-art";
import { compareRows, dateLabel, money, type PriceRecord, type Product } from "@/lib/domain";
import { ArrowLeft, ArrowRight, Link2, SlidersHorizontal, X } from "lucide-react";
import Link from "./link";
import { withBase } from "@/lib/paths";
import { EmptyState } from "./ui";

function PriceLink({ prices, id }: { prices: PriceRecord[]; id: string }) {
  const quote = prices.find((p) => p.productId === id);
  return quote ? (
    <Link className="compare-quote" href={`/products/${id}#prices`}>
      建议好价 ¥{money(quote.amountCents)}
      <small>{dateLabel(quote.recordedAt)} 收录</small>
    </Link>
  ) : (
    <span className="compare-quote">暂无建议好价</span>
  );
}

export function CompareWorkbench({
  products: builtin,
  prices: seed,
}: {
  products: Product[];
  prices: PriceRecord[];
}) {
  const { prices, message, library, status } = useLiveSelection(seed);
  const products = library?.products ?? builtin;
  const selection = useSelection();
  const ids = selection.ids;
  const [differences, setDifferences] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [copied, setCopied] = useState("");
  const initialized = useRef(false);
  const table = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const focusAfterUpdate = useRef<HTMLElement | null>(null);
  useEffect(() => {
    focusAfterUpdate.current?.focus();
    focusAfterUpdate.current = null;
  }, [ids]);
  useEffect(() => {
    if (status === "loading") return;
    if (!initialized.current) {
      initialized.current = true;
      const params = new URLSearchParams(location.search);
      const shared = params
        .get("ids")
        ?.split(",")
        .filter((id) => products.some((p) => p.id === id));
      if (shared?.length) {
        selection.replace(shared);
        return;
      }
    }
    setCopied("");
    const url = new URL(location.href);
    if (ids.length) url.searchParams.set("ids", ids.join(","));
    else url.searchParams.delete("ids");
    history.replaceState(null, "", url);
  }, [products, ids, status]);
  const chosen = ids.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p);
  const rows = compareRows(chosen);
  const highlights = rows.filter(
    (row) =>
      ["pdOutputW", "capacityMah", "weightG", "extra:线材长度", "extra:数据传输"].includes(row.key) &&
      !hidden.includes(row.key) &&
      new Set(row.values).size > 1,
  );
  const shown = rows.filter(
    (r) => !hidden.includes(r.key) && (!differences || chosen.length < 2 || new Set(r.values).size > 1),
  );
  const groups = [...new Set(shown.map((row) => row.group))];
  function update(next: string[]) {
    selection.replace(next);
    setCopied("");
  }
  function remove(index: number) {
    const buttons = Array.from(table.current?.querySelectorAll<HTMLButtonElement>(".remove-compare") ?? []);
    (buttons[index + 1] ?? buttons[index - 1])?.focus();
    if (ids.length === 1) focusAfterUpdate.current = picker.current;
    update(ids.filter((_, i) => i !== index));
  }
  async function share() {
    try {
      const url = new URL(withBase("/compare"), location.origin);
      url.searchParams.set("ids", ids.join(","));
      await navigator.clipboard.writeText(url.href);
      setCopied("链接已复制");
    } catch {
      setCopied("复制失败，可复制浏览器地址");
    }
  }
  function move(index: number, delta: number, button: HTMLButtonElement) {
    const next = [...ids];
    const destination = index + delta;
    [next[index], next[destination]] = [next[destination], next[index]];
    focusAfterUpdate.current =
      destination === 0 || destination === ids.length - 1
        ? (button.parentElement?.querySelector<HTMLButtonElement>(
            delta > 0 ? "button:first-child" : "button:last-child",
          ) ?? null)
        : button;
    update(next);
  }
  return (
    <>
      {message && <p role="status">{message}</p>}
      <div className="comparison-picker">
        <label>
          添加产品
          <select
            ref={picker}
            aria-label="添加对比产品"
            value=""
            disabled={ids.length >= 4}
            onChange={(e) => {
              if (e.target.value) update([...ids, e.target.value]);
            }}
          >
            <option value="">{ids.length >= 4 ? "已选 4 款产品" : "选择一款产品加入对比"}</option>
            {products
              .filter((p) => !ids.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} {p.name}
                  {p.model ? ` · ${p.model}` : ""}
                </option>
              ))}
          </select>
        </label>
        <span>已选 {chosen.length} / 4 款</span>
        <button className="button" onClick={share} disabled={!chosen.length}>
          <Link2 size={16} />
          {copied || "复制对比链接"}
        </button>
      </div>
      {chosen.length > 0 ? (
        <>
          <div className="comparison-controls">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={differences}
                disabled={chosen.length < 2}
                onChange={(e) => setDifferences(e.target.checked)}
              />
              只看不同项
            </label>
            <details
              className="field-picker"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary className="text-link">
                <SlidersHorizontal size={16} />
                自定义参数
              </summary>
              <div>
                <button className="text-button" disabled={!hidden.length} onClick={() => setHidden([])}>
                  恢复全部参数
                </button>
                {rows.map((row) => (
                  <label className="checkbox-label" key={row.key}>
                    <input
                      type="checkbox"
                      checked={!hidden.includes(row.key)}
                      onChange={() =>
                        setHidden((old) =>
                          old.includes(row.key) ? old.filter((k) => k !== row.key) : [...old, row.key],
                        )
                      }
                    />
                    {row.label}
                  </label>
                ))}
              </div>
            </details>
            <button
              className="text-button"
              onClick={() => {
                focusAfterUpdate.current = picker.current;
                update([]);
              }}
            >
              清空对比
            </button>
          </div>
          {highlights.length > 0 && (
            <div className="compare-summary" aria-label="关键差异">
              {highlights.map((row) => (
                <div key={row.key}>
                  <strong>{row.label}</strong>
                  {row.values.map((value, i) => (
                    <span key={chosen[i].id}>
                      {chosen[i].name} · {value}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
          <p className="comparison-note">按接口编号对齐，自带线单列。“—”表示资料未单列该项。</p>
          <div
            id="parameters"
            ref={table}
            className="compare-scroll"
            tabIndex={0}
            aria-label="产品参数对比表，可横向滚动"
          >
            <table className="comparison-table">
              <caption className="sr-only">{chosen.map((p) => p.name).join("与")}参数对比</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="muted">
                      逐项比较
                      <br />
                      {shown.length} 项参数
                    </span>
                  </th>
                  {chosen.map((p, index) => (
                    <th scope="col" key={p.id}>
                      <div className="compare-product-head">
                        <button
                          className="icon-button remove-compare"
                          aria-label={`移除${p.name}`}
                          onClick={() => remove(index)}
                        >
                          <X size={16} />
                        </button>
                        <ProductArt product={p} />
                        <Link href={`/products/${p.id}`}>
                          <h2>{p.name}</h2>
                        </Link>
                        <span className="muted">
                          {p.brand} · {p.model || p.series}
                        </span>
                        {!message && <PriceLink id={p.id} prices={prices} />}
                        <div className="reorder-buttons">
                          <button
                            className="icon-button"
                            disabled={index === 0}
                            aria-label={`${p.name}向左移动`}
                            onClick={(e) => move(index, -1, e.currentTarget)}
                          >
                            <ArrowLeft size={15} />
                          </button>
                          <button
                            className="icon-button"
                            disabled={index === ids.length - 1}
                            aria-label={`${p.name}向右移动`}
                            onClick={(e) => move(index, 1, e.currentTarget)}
                          >
                            <ArrowRight size={15} />
                          </button>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group} aria-label={group}>
                  <tr className="comparison-group">
                    <th colSpan={chosen.length + 1} scope="rowgroup">
                      <span>{group}</span>
                    </th>
                  </tr>
                  {shown
                    .filter((row) => row.group === group)
                    .map((row) => (
                      <tr key={row.key} className={new Set(row.values).size > 1 ? "different-row" : ""}>
                        <th scope="row">{row.label}</th>
                        {row.values.map((value, index) => (
                          <td key={chosen[index].id}>{value}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </div>
          {shown.length === 0 && (
            <div className="comparison-empty">
              <p>当前条件下没有可展示的参数。</p>
              <button
                className="button"
                onClick={() => {
                  setHidden([]);
                  setDifferences(false);
                  table.current?.focus();
                }}
              >
                显示全部参数
              </button>
            </div>
          )}
          {chosen.length === 1 && <p className="inline-note">再加入一款，就能看到型号之间的差别。</p>}
        </>
      ) : (
        <EmptyState
          title="还没有选择对比产品"
          description="从上方选择产品，或者逛产品库时点“加入对比”。"
          href="/products"
          label="浏览产品库"
        />
      )}
    </>
  );
}
