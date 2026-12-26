import Link from "./link";
import { withBase, withoutBase } from "@/lib/paths";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, ArrowUpRight, Menu, Heart, ChevronRight } from "lucide-react";
import { usePrices } from "./feed";
import { searchEntry, searchProducts, type SearchEntry } from "@/lib/search";

const navigation = [
  ["/", "选购首页"],
  ["/products", "产品库"],
  ["/compare", "参数对比"],
  ["/deals", "建议好价"],
  ["/recommend", "帮我选"],
  ["/insights", "选购指南"],
] as const;
export function Brand() {
  return (
    <span className="brand">
      <img className="brand-mark" src={`${import.meta.env.BASE_URL}icon.svg`} width="30" height="30" alt="" />
      <span>
        Watt<span className="brand-light">Pick</span> <small>瓦选</small>
      </span>
    </span>
  );
}
export function Header({ products: seed, path }: { products: SearchEntry[]; path: string }) {
  const { library } = usePrices();
  const products = useMemo(() => library?.products.map(searchEntry) ?? seed, [library, seed]);
  const pathname = withoutBase(path).replace(/\/$/, "") || "/";
  const modal = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const currentSection = pathname.startsWith("/products/")
    ? "/products"
    : pathname.startsWith("/guides/")
      ? "/insights"
      : pathname;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const matches = useMemo(() => searchProducts(products, query), [products, query]);
  const results = matches.slice(0, 8);
  const open = () => {
    modal.current?.showModal();
    field.current?.focus();
  };
  const close = () => modal.current?.close();
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (modal.current?.open) modal.current.close();
        else open();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
    close();
  }, [pathname]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const element = menu.current;
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) {
        const restoreFocus = element.contains(document.activeElement);
        element.open = false;
        if (restoreFocus) element.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  useEffect(() => {
    if (modal.current?.open)
      modal.current.querySelector(".search-result.selected")?.scrollIntoView({ block: "nearest" });
  }, [active, query]);
  return (
    <>
      <a className="skip-link" href="#main">
        跳到内容
      </a>
      <header className="site-header">
        <div className="container header-layout">
          <div className="header-main">
            <Link href="/" aria-label="WattPick 瓦选首页">
              <Brand />
            </Link>
            <button className="search-trigger" aria-label="搜索产品" onClick={open}>
              <Search size={17} />
              <span>搜型号或用途</span>
              <kbd>Ctrl K</kbd>
            </button>
            <div className="header-actions">
              <Link href="/products?favorites=1" className="icon-button" aria-label="我的收藏">
                <Heart size={19} />
              </Link>
              <details
                className="mobile-menu"
                ref={menu}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && event.currentTarget.open) {
                    event.preventDefault();
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector("summary")?.focus();
                  }
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                }}
              >
                <summary className="icon-button" aria-label="网站导航">
                  <Menu size={22} />
                </summary>
                <nav aria-label="手机导航">
                  {navigation.map(([href, label]) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={
                        currentSection === href ? (pathname === href ? "page" : "location") : undefined
                      }
                    >
                      {label}
                      <ChevronRight size={15} />
                    </Link>
                  ))}
                </nav>
              </details>
            </div>
          </div>
          <div className="nav-line">
            <div className="nav-inner">
              <nav aria-label="主导航">
                {navigation.map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className={currentSection === href ? "active" : ""}
                    aria-current={
                      currentSection === href ? (pathname === href ? "page" : "location") : undefined
                    }
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </div>
      </header>
      <dialog
        className="search-dialog"
        ref={modal}
        aria-labelledby="search-title"
        onClick={(event) => {
          if (event.target === modal.current) close();
        }}
      >
        <div className="dialog-heading">
          <h2 id="search-title">找一款产品</h2>
          <button className="icon-button" onClick={close} aria-label="关闭搜索">
            <X size={20} />
          </button>
        </div>
        <div className="search-field">
          <Search size={20} />
          <input
            ref={field}
            aria-label="搜索产品"
            value={query}
            placeholder="试试 15号、磁吸、PB200U"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((v) => Math.max(0, Math.min(v + 1, results.length - 1)));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((v) => Math.max(v - 1, 0));
              }
              if (e.key === "Enter" && results[active]) {
                close();
                location.assign(withBase(`/products/${results[active].id}`));
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `search-${results[active].id}` : undefined}
          />
        </div>
        <p className="muted search-caption" aria-live="polite">
          {query
            ? `找到 ${matches.length} 款产品${matches.length > 8 ? " · 先显示前 8 款" : ""}`
            : "可以按产品名称、型号或使用场景查找"}
        </p>
        <div id="search-results" className="search-results" role="listbox" aria-label="产品结果">
          {results.map((p, index) => (
            <Link
              id={`search-${p.id}`}
              role="option"
              aria-selected={index === active}
              className={`search-result ${index === active ? "selected" : ""}`}
              key={p.id}
              href={`/products/${p.id}`}
              onClick={close}
              onMouseMove={() => setActive(index)}
            >
              <span>
                {p.name}
                <small>
                  {p.brand} · {p.model || p.series}
                  {p.alias && ` · 目录 ${p.alias.toUpperCase()}`}
                </small>
              </span>
              <ArrowUpRight size={18} />
            </Link>
          ))}
          {results.length === 0 && <p className="empty-small">没有找到这款产品，换个名称或型号试试。</p>}
        </div>
        {matches.length > 8 && (
          <Link
            className="text-link"
            href={`/products?q=${encodeURIComponent(query.trim())}`}
            onClick={close}
          >
            查看全部 {matches.length} 款结果
            <ArrowUpRight size={16} />
          </Link>
        )}
      </dialog>
    </>
  );
}
