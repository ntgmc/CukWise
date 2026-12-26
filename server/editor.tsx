import { useState, type ReactNode } from "react";
import type { AdminState } from "./store";
import { categories } from "../src/lib/domain";
import type { Output, Port } from "../src/data/outputs";
import { InputError } from "../src/lib/validation";
import { matchesQuery } from "../src/lib/search";
import type { RecordEdit } from "../src/lib/library";

function formatPort(p: Port) {
  return [
    p.name,
    p.limit,
    p.pd
      ? Object.entries(p.pd)
          .map(([v, a]) => `${v}:${a}`)
          .join(",")
      : "",
    p.pps?.join(","),
    p.privateMode?.join(","),
  ]
    .join("|")
    .replace(/\|+$/, "");
}
function parsePort(line: string) {
  const [name, limit, pd, pps, mode, ...rest] = line
    .trim()
    .split("|")
    .map((s) => s.trim());
  if (rest.length) throw new InputError("端口行最多五栏，请检查分隔符。");
  const port: Port = { name, limit: Number(limit) };
  if (pd) {
    port.pd = {};
    for (const item of pd.split(",")) {
      const [v, a, ...extra] = item.split(":");
      if (extra.length || !v || !a || port.pd[+v] !== undefined)
        throw new InputError("固定档请按 9:3,20:3.25 填写，不重复电压。");
      port.pd[+v] = Number(a);
    }
  }
  if (pps) port.pps = pps.split(",").map(Number) as Port["pps"];
  if (mode) {
    const [label, ...nums] = mode.split(",");
    port.privateMode = [label, ...nums.map(Number)] as Port["privateMode"];
  }
  return port;
}
function lines(s: string) {
  return s
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
}
export function editFromForm(form: FormData, original?: RecordEdit) {
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const list = (k: string) =>
    get(k)
      .split(/[，,、]/)
      .map((s) => s.trim())
      .filter(Boolean);
  function num(k: string) {
    const raw = get(k);
    if (!raw) return undefined;
    if (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw)))
      throw new InputError("数值栏请只填数字和小数点，未知留空，不要填写单位。");
    return Number(raw);
  }
  const id = get("id"),
    name = get("name");
  if (get("kind") === "device")
    return {
      kind: "device",
      device: {
        id,
        name,
        aliases: list("aliases"),
        watts: num("watts"),
        protocol: get("protocol"),
        volts: num("volts"),
        minVolts: num("minVolts"),
        amps: num("amps"),
        cable: get("cable"),
        note: get("note"),
        source: get("source"),
      },
    };
  const old = original?.kind === "product" ? original.product : undefined;
  const specs: Record<string, string> = Object.create(null);
  for (const line of lines(get("specs"))) {
    const at = line.indexOf("："),
      key = line.slice(0, at).trim();
    if (at < 1 || key in specs) throw new InputError("参数请逐行填写‘名称：内容’，不要重复名称。");
    specs[key] = line.slice(at + 1).replaceAll("\\n", "\n");
  }
  const product = {
    id,
    name,
    brand: get("brand"),
    model: get("model"),
    series: get("series"),
    category: get("category"),
    baseProductId: get("baseProductId") || null,
    status: "published",
    tags: list("tags"),
    protocols: list("protocols"),
    summary: get("summary"),
    ports: get("ports"),
    weightG: num("weightG") ?? null,
    pdOutputW: num("pdOutputW") ?? null,
    maxOutputW: num("maxOutputW") ?? null,
    capacityMah: num("capacityMah") ?? null,
    inputW: num("inputW") ?? null,
    sourceUrl: get("sourceUrl"),
    sourceLabel: get("sourceLabel"),
    updatedAt: get("updatedAt"),
    specs,
    image: old?.image ?? "",
    specImages: old?.specImages ?? [],
  };
  const output: Output = {
    single: lines(get("single")).map(parsePort),
    minInput: num("minInput"),
    sharedLimit: num("sharedLimit"),
    lowMax: num("lowMax"),
  };
  if (original?.kind === "product" && original.output?.readings)
    output.readings = original.output.readings.filter((r) =>
      output.single.some((port) => port.name === r.port && port.pd?.[r.volts] === r.amps),
    );
  for (const k of ["simultaneous", "lowPairs"] as const)
    if (get(k))
      output[k] = get(k) === "未知" ? [] : lines(get(k)).map((line) => line.split("+").map(parsePort));
  if (get("low"))
    output.low =
      get("low") === "不支持" ? false : get("low") === "未知" ? [] : lines(get("low")).map(parsePort);
  if (
    Object.values(output).some((value) => value !== undefined && value !== output.single) ||
    output.single.length ||
    get("portSource") ||
    get("portNote")
  )
    return {
      kind: "product",
      product,
      output: { ...output, source: get("portSource") || undefined, note: get("portNote") || undefined },
    };
  return { kind: "product", product, output: null };
}
export function RecordFields({ kind, original }: { kind: RecordEdit["kind"]; original?: RecordEdit }) {
  const device = original?.kind === "device" ? original.device : undefined;
  const p = original?.kind === "product" ? original.product : undefined;
  const o = original?.kind === "product" ? original.output : null;
  const row = device ?? p;
  const field = (
    k: string,
    label: string,
    value?: string | number | null,
    required = false,
    locked = false,
  ) => (
    <label>
      {label}
      <input name={k} defaultValue={value ?? ""} required={required} readOnly={locked} />
    </label>
  );
  const area = (k: string, label: string, value?: string, rows = 2) => (
    <label>
      {label}
      <textarea name={k} defaultValue={value} rows={rows} />
    </label>
  );
  const pairs = (v?: Port[][]) =>
    v?.length === 0 ? "未知" : v?.map((plan) => plan.map(formatPort).join(" + ")).join("\n");
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <div className="pair">
        {field("id", "稳定标识", row?.id, true, !!row)}
        {field("name", kind === "device" ? "设备名称" : "版本名称", row?.name, true)}
      </div>
      {kind === "device" ? (
        <>
          {field("aliases", "设备别名（逗号分隔）", device?.aliases.join(", "))}
          <div className="pair">
            <label>
              目标协议
              <select name="protocol" defaultValue={device?.protocol}>
                {["PD", "PPS", "小米澎湃秒充", "华为超级快充", "SUPERVOOC", "vivo闪充"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {field("watts", "目标功率 W", device?.watts, true)}
            {field("volts", "目标电压 V", device?.volts)}
            {field("amps", "PPS 或私有电流 A", device?.amps)}
            {field("minVolts", "PPS 最低电压 V", device?.minVolts)}
            {field("cable", "适用线材", device?.cable, true)}
          </div>
          {field("note", "地区、筛选依据与限制", device?.note, true)}
          {field("source", "设备来源 HTTPS", device?.source, true)}
        </>
      ) : (
        <>
          <div className="pair">
            {field("brand", "品牌", p?.brand, true, !!p)}
            {field("model", "确切型号", p?.model, true, !!p)}
            {field("series", "系列", p?.series, true)}
            <label>
              品类
              <select name="category" defaultValue={p?.category ?? "charger"}>
                {Object.entries(categories)
                  .filter(([id]) => !p || p.category === id)
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            {field("baseProductId", "标准款标识（限定版填）", p?.baseProductId, false, !!p)}
            {field("tags", "标签（逗号分隔）", p?.tags.join(", "))}
          </div>
          {area("summary", "版本简介", p?.summary)}
          <div className="pair">
            {field("ports", "接口配置", p?.ports)}
            {field("protocols", "协议（逗号分隔）", p?.protocols.join(", "))}
            {field("maxOutputW", "整机最大输出 W", p?.maxOutputW)}
            {field("pdOutputW", "单口固定 PD 上限 W", p?.pdOutputW)}
            {field("capacityMah", "标称容量 mAh", p?.capacityMah)}
            {field("weightG", "重量 g", p?.weightG)}
            {field("inputW", "最大输入 W", p?.inputW)}
            {field(
              "updatedAt",
              "核对日期（YYYY-MM-DD）",
              p?.updatedAt ?? new Date().toISOString().slice(0, 10),
              true,
            )}
          </div>
          {area(
            "specs",
            "详细参数（每行 名称：内容，段内换行写 \\n）",
            Object.entries(p?.specs ?? {})
              .map(([k, v]) => `${k}：${v.replaceAll("\n", "\\n")}`)
              .join("\n"),
            5,
          )}
          {field("sourceLabel", "产品来源名称", p?.sourceLabel, true)}
          {field("sourceUrl", "产品来源 HTTPS", p?.sourceUrl, true)}
          <details open={!!o}>
            <summary>端口证据与同充分配</summary>
            <p>
              每行一种接法。格式为 口名|上限 W|固定 V:A|PPS 最低 V,最高
              V,A|私有协议,V,A。未知栏留空，只有上限请写 C1|45。不同端口同充用 + 连接。
            </p>
            <p>格式示例　C1|65|9:3,20:3.25|3.3,11,5</p>
            {area("single", "单口", o?.single.map(formatPort).join("\n"))}
            {area("simultaneous", "同充", pairs(o?.simultaneous))}
            <div className="pair">
              {field("sharedLimit", "共享上限 W", o?.sharedLimit)}
              {field("minInput", "最低交流输入 V", o?.minInput)}
              {field("lowMax", "低压最高输入 V", o?.lowMax)}
            </div>
            <p>低压留空沿用常规档位，尚无资料填“未知”。确认不支持低压时在低压单口填“不支持”。</p>
            {area(
              "low",
              "低压单口",
              o?.low === false
                ? "不支持"
                : o?.low?.length === 0
                  ? "未知"
                  : o?.low?.map(formatPort).join("\n"),
            )}
            {area("lowPairs", "低压同充", pairs(o?.lowPairs))}
            {field("portSource", "端口证据 HTTPS", o?.source)}
            {field("portNote", "证据位置、输入与测试条件", o?.note)}
          </details>
        </>
      )}
      <label className="check">
        <input name="confirmed" type="checkbox" required />
        已核对准确版本、来源和适用条件，同意公开这些资料
      </label>
    </>
  );
}
export type PanelProps = {
  state: AdminState;
  busy: boolean;
  status: ReactNode;
  change: () => void;
  leave: () => boolean;
  request: (path: string, data: unknown, success: string) => Promise<void>;
};
export function LibraryPanel({ state, busy, status, change, leave, request }: PanelProps) {
  const [kind, setKind] = useState<RecordEdit["kind"]>("product");
  const [key, setKey] = useState<string>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const data = state.library;
  const rows = kind === "product" ? data.products : data.devices;
  const device = data.devices.find((d) => d.id === key),
    p = data.products.find((p) => p.id === key);
  const original: RecordEdit | undefined =
    kind === "device"
      ? device
        ? { kind, device }
        : undefined
      : p
        ? { kind, product: p, output: data.outputs[p.id] ?? null }
        : undefined;
  return key === undefined ? (
    <>
      <div className="toolbar">
        <div className="actions">
          {(["product", "device"] as const).map((k) => (
            <button
              key={k}
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k);
                setQuery("");
              }}
            >
              {k === "product" ? "产品版本与端口" : "设备与别名"}
            </button>
          ))}
        </div>
        <button className="primary" onClick={() => setKey("")}>
          {kind === "product" ? "新增版本" : "新增设备"}
        </button>
      </div>
      <input
        aria-label="查找资料"
        placeholder="搜索型号、名称、别名或标识"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {status}
      <section>
        {rows
          .filter((r) =>
            matchesQuery(
              `${r.name} ${r.id} ${"model" in r ? r.brand + " " + r.model : r.aliases.join(" ")}`,
              query,
            ),
          )
          .map((r) => (
            <button key={r.id} className="item" onClick={() => setKey(r.id)}>
              <span>
                {r.name}
                <small>{"model" in r ? `${r.brand} · ${r.model}` : r.aliases.join("、")}</small>
              </span>
              <span>{r.id}</span>
            </button>
          ))}
      </section>
    </>
  ) : (
    <form
      onChange={change}
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        try {
          const form = new FormData(e.currentTarget);
          void request(
            "library",
            {
              revision: state.revision,
              existingId: key || null,
              confirmed: form.has("confirmed"),
              record: editFromForm(form, original),
            },
            "资料已保存，刷新公开页面即可查看。",
          );
        } catch (err) {
          setError(err instanceof InputError ? err.message : "请检查端口及参数格式。");
        }
      }}
    >
      <fieldset disabled={busy}>
        <button
          type="button"
          onClick={() => {
            if (leave()) setKey(undefined);
          }}
        >
          ← 返回资料列表
        </button>
        <h2>
          {key ? "编辑" : "新增"}
          {kind === "product" ? "产品版本" : "设备"}
        </h2>
        <p>稳定标识请使用小写字母、数字和短横线。未知数值留空，已有型号请勿挪作其他版本。</p>
        <RecordFields kind={kind} original={original} />
        {error && <p role="alert">{error}</p>}
        {status}
        <button className="primary">核实并保存资料</button>
      </fieldset>
    </form>
  );
}
