import { fields, shoppingText } from "./turn";
import { choice, InputError } from "./validation";

export const reasons = {
  有用: ["接法清楚", "价格有帮助", "解释了取舍"],
  无用: ["型号识别错误", "不符合预算", "缺少证据", "没有合适产品"],
};
export function feedback(value: unknown) {
  const v = fields(value, ["id", "kind", "detail"]);
  if (
    typeof v.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v.id)
  )
    throw new InputError("反馈标识无效。");
  const kind = choice(v.kind, ["有用", "无用", "缺设备"] as const, "反馈类型");
  if (kind !== "缺设备") return { id: v.id, kind, detail: choice(v.detail, reasons[kind], "反馈原因") };
  const detail = shoppingText(v.detail).normalize("NFKC").replace(/ +/g, " ").trim();
  if (
    !/^[a-zA-Z\u4e00-\u9fff][a-zA-Z\d\u4e00-\u9fff .+-]{1,47}$/.test(detail) ||
    !/\d/.test(detail) ||
    /\d{6}|\.{2}|私信|账号|地址|电话|手机号码|序列号|住址|编号|IMEI/i.test(detail)
  )
    throw new InputError("只填写含数字的公开型号，例如 Pixel 9。请勿填写账号、序列号或联系方式。");
  return { id: v.id, kind, detail };
}
