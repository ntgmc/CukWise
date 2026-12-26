import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "./link";
import { usePrices } from "./feed";
import { withBase } from "@/lib/paths";
import { Check, ChevronUp, Plus, Heart, ArrowRight, X, Scale } from "lucide-react";
import type { Product } from "@/lib/domain";
type TrayProduct = Pick<Product, "id" | "name" | "model" | "series">;

const empty = { ids: [] as string[], favorites: [] as string[], temporary: false };
let state = empty;
const listeners = new Set<() => void>();
const validIds = new Set(import.meta.env.SSR ? [] : document.body.dataset.productIds?.split(","));
function read(key: string, limit: number): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value)
      ? [...new Set(value.filter((id): id is string => typeof id === "string" && validIds.has(id)))].slice(
          0,
          limit,
        )
      : [];
  } catch {
    return [];
  }
}
function restore(event?: Event) {
  if (event instanceof StorageEvent && event.key && !event.key.startsWith("cukwise:")) return;
  if (event instanceof PageTransitionEvent && !event.persisted) return;
  const next = {
    ids: read("cukwise:compare", 4),
    favorites: read("cukwise:favorites", validIds.size),
    temporary: false,
  };
  if (JSON.stringify(next) !== JSON.stringify(state)) {
    state = next;
    listeners.forEach((listener) => listener());
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    restore();
    window.addEventListener("storage", restore);
    window.addEventListener("pageshow", restore);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("storage", restore);
      window.removeEventListener("pageshow", restore);
    }
  };
}
function save(next: typeof state) {
  try {
    if (next.ids !== state.ids) localStorage.setItem("cukwise:compare", JSON.stringify(next.ids));
    if (next.favorites !== state.favorites)
      localStorage.setItem("cukwise:favorites", JSON.stringify(next.favorites));
    state = next;
  } catch {
    state = { ...next, temporary: true };
  }
  listeners.forEach((listener) => listener());
}
export function useSelection() {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => empty,
  );
  return {
    ...current,
    toggle(id: string) {
      if (validIds.has(id))
        save({
          ...state,
          ids: state.ids.includes(id)
            ? state.ids.filter((v) => v !== id)
            : state.ids.length < 4
              ? [...state.ids, id]
              : state.ids,
        });
    },
    favorite(id: string) {
      if (validIds.has(id))
        save({
          ...state,
          favorites: state.favorites.includes(id)
            ? state.favorites.filter((v) => v !== id)
            : [...state.favorites, id],
        });
    },
    replace(ids: string[]) {
      save({ ...state, ids: [...new Set(ids)].filter((id) => validIds.has(id)).slice(0, 4) });
    },
    clear() {
      save({ ...state, ids: [] });
    },
  };
}
export function useLiveSelection(seed?: Parameters<typeof usePrices>[0]) {
  const feed = usePrices(seed);
  const { library } = feed;
  useEffect(() => {
    if (library && library.products.some((p) => !validIds.has(p.id))) {
      for (const p of library.products) validIds.add(p.id);
      restore();
    }
  }, [library]);
  return feed;
}
export function SelectionTray({ products: seed }: { products: TrayProduct[] }) {
  const products = useLiveSelection().library?.products ?? seed;
  const { ids, toggle, clear, temporary } = useSelection();
  const comparing = !import.meta.env.SSR && location.pathname === withBase("/compare");
  const modal = useRef<HTMLDialogElement>(null);
  const tray = useRef<HTMLElement>(null);
  const chosen = ids.map((id) => products.find((p) => p.id === id)).filter((p): p is TrayProduct => !!p);
  const compareAction = comparing ? (
    <a className="button button-dark" href="#parameters" onClick={() => modal.current?.close()}>
      回到参数表
    </a>
  ) : (
    <Link className="button button-dark" href={`/compare?ids=${ids.join(",")}`}>
      开始对比 <ArrowRight size={16} />
    </Link>
  );
  useEffect(() => {
    if (!tray.current) return;
    const observer = new ResizeObserver((entries) =>
      document.documentElement.style.setProperty(
        "--compare-tray-height",
        `${entries[0].target.getBoundingClientRect().height}px`,
      ),
    );
    observer.observe(tray.current);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--compare-tray-height");
    };
  }, [ids.length > 0]);
  useEffect(() => {
    if (!ids.length && modal.current?.open) {
      modal.current.close();
      document.getElementById("main")?.focus();
    }
  }, [ids]);
  function remove(id: string, container: HTMLElement | null) {
    const buttons = Array.from(
      container?.querySelectorAll<HTMLButtonElement>(".selection-remove, .tray-chip") ?? [],
    );
    const index = ids.indexOf(id);
    (buttons[index + 1] ?? buttons[index - 1] ?? document.getElementById("main"))?.focus();
    toggle(id);
  }
  return (
    <>
      {temporary && (
        <p className="storage-warning" role="status">
          浏览器无法保存，改动仅在本页有效。
        </p>
      )}
      {ids.length > 0 && (
        <aside ref={tray} className="compare-tray" aria-label="已选对比产品">
          <div className="compare-tray-inner">
            <button
              className="tray-title"
              aria-label="管理已选对比产品"
              aria-haspopup="dialog"
              onClick={() => modal.current?.showModal()}
            >
              <Scale size={18} />
              <b>{ids.length}</b> 款待对比
              <ChevronUp size={14} />
            </button>
            <div className="tray-products">
              {chosen.map((p) => (
                <button
                  key={p.id}
                  className="tray-chip"
                  onClick={() => remove(p.id, tray.current)}
                  aria-label={`移除${p.name}`}
                >
                  {p.name}
                  <X size={13} />
                </button>
              ))}
            </div>
            <button
              className="text-button"
              onClick={() => {
                clear();
                document.getElementById("main")?.focus();
              }}
            >
              清空
            </button>
            {compareAction}
          </div>
        </aside>
      )}
      <dialog
        className="selection-dialog"
        ref={modal}
        aria-labelledby="selection-title"
        onClick={(event) => {
          if (event.target === modal.current) modal.current.close();
        }}
      >
        <div className="dialog-heading">
          <h2 id="selection-title">已选对比产品</h2>
          <button className="icon-button" aria-label="关闭已选产品" onClick={() => modal.current?.close()}>
            <X size={20} />
          </button>
        </div>
        <p className="muted">已选 {chosen.length} / 4 款，移除后可继续添加。</p>
        <ul className="selection-list">
          {chosen.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name}</strong>
                <small>{p.model || p.series}</small>
              </span>
              <button
                className="icon-button selection-remove"
                aria-label={`移除${p.name}`}
                onClick={() => remove(p.id, modal.current)}
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
        <div className="selection-actions">
          <button className="button" onClick={() => modal.current?.close()}>
            继续挑选
          </button>
          {ids.length > 0 && compareAction}
        </div>
      </dialog>
    </>
  );
}
export function CompareButton({
  product,
  compact = false,
}: {
  product: Pick<Product, "id">;
  compact?: boolean;
}) {
  const { ids, toggle } = useSelection();
  const selected = ids.includes(product.id);
  const full = ids.length >= 4 && !selected;
  return (
    <button
      className={`button ${compact ? "button-small" : ""} ${selected ? "button-selected" : ""}`}
      aria-pressed={selected}
      disabled={full}
      onClick={() => toggle(product.id)}
      title={full ? "已选 4 款，可先移除一款" : undefined}
    >
      {selected ? <Check size={16} /> : <Plus size={16} />}{" "}
      {selected ? "已加入" : full ? "对比已满" : "加入对比"}
    </button>
  );
}
export function FavoriteButton({ id }: { id: string }) {
  const { favorites, favorite } = useSelection();
  const selected = favorites.includes(id);
  return (
    <button
      className={`icon-button ${selected ? "is-favorite" : ""}`}
      onClick={() => favorite(id)}
      aria-label={selected ? "取消收藏" : "收藏产品"}
      aria-pressed={selected}
    >
      <Heart size={18} fill={selected ? "currentColor" : "none"} />
    </button>
  );
}
