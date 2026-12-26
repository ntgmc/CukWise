import type { Product } from "./domain";
import { InputError } from "./validation";

// A transcript is never submitted. Only an explicitly selected reading leaves the admin browser.
export function extractReadings(raw: string, product: Product) {
  const readings = new Map<string, { port: string; volts: number; amps: number }>();
  const model = product.model.normalize("NFKC").toUpperCase();
  for (const line of raw
    .normalize("NFKC")
    .toUpperCase()
    .split(/[\n。]/)) {
    const index = line.indexOf(model);
    if (
      index < 0 ||
      /[A-Z0-9-]/.test(line[index - 1] ?? "") ||
      /[A-Z0-9-]/.test(line[index + model.length] ?? "")
    )
      continue;
    if (
      !/固定|PDO/.test(line) ||
      !/PD/.test(line) ||
      /PPS|多口|同充|双口|低压|私有|并联|不支持|没有|未测|无法|\+/.test(line)
    )
      continue;
    const suffix = line.slice(index + model.length);
    const ports = [...suffix.matchAll(/(?:USB[- ]?)?(C\d+|OUT\d+|自带线)(?![A-Z0-9])/g)];
    if (ports.length !== 1) continue;
    const port = ports[0][1];
    for (const pair of suffix.matchAll(
      /(\d+(?:\.\d+)?)\s*(?:V|伏)\s*(?:\/|⎓|、|,|和)?\s*(\d+(?:\.\d+)?)\s*(?:A|安)/g,
    )) {
      const volts = Number(pair[1]),
        amps = Number(pair[2]);
      readings.set(`${port}:${volts}:${amps}`, { port, volts, amps });
    }
  }
  if (!readings.size)
    throw new InputError("未找到含确切型号、单口编号、固定 PD 和电压电流的同句记录。请核对版本和原文。");
  return [...readings.values()];
}
