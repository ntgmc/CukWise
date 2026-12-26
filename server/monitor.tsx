import type { AdminState } from "./store";

export function Monitor({ report, refresh }: { report: AdminState["report"]; refresh: () => void }) {
  return (
    <>
      <div className="toolbar">
        <p>最近 7 个 UTC 日期 · 统计截至上次刷新</p>
        <button onClick={refresh}>刷新统计</button>
      </div>
      <h2>服务与模型</h2>
      <p>
        接口统计 HTTP
        成功响应，模型分阶段统计通过校验的调用。仅按提供方返回的用量和调用时保存的单价估算，不含缓存优惠、阶梯价等调整。
      </p>
      <div className="meters">
        {report.totals.map((row) => (
          <section key={row.stage + row.currency}>
            <h3>
              {row.stage}
              {row.currency && ` · ${row.currency}`}
            </h3>
            <p>
              {row.calls} 次 · 成功 {((100 * row.ok) / row.calls).toFixed(1)}% · 平均{" "}
              {Math.round(row.elapsed / row.calls)} ms
            </p>
            {row.currency && (
              <>
                <p>
                  输入 {row.missingInput === row.calls ? "未知" : row.prompt} / 输出{" "}
                  {row.missingOutput === row.calls ? "未知" : row.completion} token
                </p>
                {!!(row.missingInput || row.missingOutput) && (
                  <p>
                    仅列已知量，输入缺 {row.missingInput} 次，输出缺 {row.missingOutput} 次
                  </p>
                )}
                <p>
                  费用估算{" "}
                  {row.unknown
                    ? `未知（${row.unknown} 次缺用量或单价）`
                    : row.cost.toLocaleString("zh-CN", { maximumFractionDigits: 10 }) + ` ${row.currency}`}
                </p>
              </>
            )}
          </section>
        ))}
      </div>
      {!report.totals.length && <p>暂无请求记录。</p>}
      <h2>选购反馈与未收录设备</h2>
      <p>自愿提交，按原因或型号合并，展示最多 100 组。型号尚未核实。</p>
      <section>
        {report.votes.map((row) => (
          <div className="item" key={row.kind + row.detail}>
            <span>
              {row.kind} · {row.detail}
            </span>
            <span>{row.count} 次</span>
          </div>
        ))}
        {!report.votes.length && <p className="empty">暂无反馈。</p>}
      </section>
    </>
  );
}
