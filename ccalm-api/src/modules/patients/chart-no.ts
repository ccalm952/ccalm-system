import dayjs from "dayjs";

/** 病历号：年两位 + 月两位 + 本月第几位，如 261201 */
export function chartNoPrefix(now = dayjs()): string {
  return now.format("YYMM");
}

export function nextChartNo(existing: string[], now = dayjs()): string {
  const prefix = chartNoPrefix(now);
  const re = new RegExp(`^${prefix}(\\d+)$`);
  let max = 0;
  const taken = new Set(existing.map((n) => n.trim()).filter(Boolean));
  for (const no of taken) {
    const m = no.match(re);
    if (!m) continue;
    const seq = Number(m[1]);
    if (Number.isInteger(seq) && seq > max) max = seq;
  }
  let seq = max + 1;
  let chartNo = formatChartNo(prefix, seq);
  while (taken.has(chartNo)) {
    seq += 1;
    chartNo = formatChartNo(prefix, seq);
  }
  return chartNo;
}

function formatChartNo(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(2, "0")}`;
}
