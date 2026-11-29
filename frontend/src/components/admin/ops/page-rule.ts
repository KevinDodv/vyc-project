/** Luật @page cho khổ giấy không ghi sẵn được trong CSS. `null`: dùng luật tĩnh ở print.css. */
export function pageRule(data: {
  paper?: string;
  labelWidth?: string;
  labelHeight?: string;
}): string | null {
  if (data.paper === "THERMAL_80") return "@page { margin: 0; }";
  const width = Number(data.labelWidth);
  const height = Number(data.labelHeight);
  if (data.paper !== "LABEL" || !(width > 0) || !(height > 0)) return null;
  return `@page { size: ${width}mm ${height}mm; margin: 0; }`;
}
