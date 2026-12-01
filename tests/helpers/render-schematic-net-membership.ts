import type { AnyCircuitElement } from "circuit-json"
import { renderImportedSchematicToSvg } from "./render-imported-schematic"

/** Diagnostic colors come from imported source_trace membership, not wire names. */
export function renderSchematicNetMembership(
  circuitJson: AnyCircuitElement[],
): string {
  const colors = [
    "#b91c1c",
    "#1d4ed8",
    "#047857",
    "#a16207",
    "#7e22ce",
    "#0e7490",
    "#be185d",
    "#4338ca",
    "#c2410c",
    "#475569",
    "#64748b",
    "#4d7c0f",
    "#0f766e",
    "#86198f",
    "#92400e",
    "#0369a1",
    "#9f1239",
    "#365314",
    "#6b21a8",
    "#701a75",
  ]
  const nets = circuitJson.filter((element) => element.type === "source_net")
  const names = new Map(nets.map((net) => [net.source_net_id, net.name]))
  const traces = circuitJson.filter(
    (element) => element.type === "source_trace",
  )
  if (traces.length > colors.length) {
    throw new Error("Add distinct diagnostic colors for all imported traces")
  }
  const ordered = [...traces].sort((left, right) => {
    const leftName = left.connected_source_net_ids
      .map((id) => names.get(id))
      .sort()
      .join("+")
    const rightName = right.connected_source_net_ids
      .map((id) => names.get(id))
      .sort()
      .join("+")
    if (Boolean(leftName) !== Boolean(rightName)) return leftName ? -1 : 1
    return `${leftName}:${left.source_trace_id}`.localeCompare(
      `${rightName}:${right.source_trace_id}`,
    )
  })
  const traceColors = new Map(
    ordered.map((trace, index) => [
      trace.source_trace_id,
      colors[index % colors.length] ?? "#475569",
    ]),
  )
  const css = circuitJson
    .filter((element) => element.type === "schematic_trace")
    .map((trace) => {
      const color = traceColors.get(trace.source_trace_id ?? "") ?? "#475569"
      const selector = `[data-schematic-trace-id="${trace.schematic_trace_id}"]`
      return `${selector} path { stroke: ${color}; } ${selector} circle { fill: ${color}; }`
    })
    .join("\n")
  const schematic = renderImportedSchematicToSvg(circuitJson, {
    width: 1200,
    height: 760,
    includeVersion: false,
    css,
  })
  const rows = [...nets]
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((net, index) => {
      const trace = traces.find((candidate) =>
        candidate.connected_source_net_ids.includes(net.source_net_id),
      )
      if (!trace) throw new Error(`Missing imported trace for ${net.name}`)
      const color = traceColors.get(trace.source_trace_id) ?? "#475569"
      const y = 835 + index * 25
      return `<rect x="32" y="${y - 12}" width="18" height="14" fill="${color}"/><text x="64" y="${y}">${net.name}</text><text x="230" y="${y}">${trace.source_trace_id}</text><text x="650" y="${y}">${trace.connected_source_port_ids.length} pins</text>`
    })
    .join("")
  const namedTraceIds = new Set(
    traces
      .filter((trace) => trace.connected_source_net_ids.length > 0)
      .map((trace) => trace.source_trace_id),
  )
  const height = 870 + nets.length * 25
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" role="img" aria-label="SimpleFOC Mini imported electrical connectivity"><rect width="1200" height="${height}" fill="white"/>${schematic}<g font-family="sans-serif" font-size="18" fill="#172b3a"><text x="32" y="790" font-weight="bold">Imported connectivity: named nets = ${nets.length}; source traces = ${namedTraceIds.size}</text><text x="32" y="815" font-size="14">Same color means the same imported source_trace. Geometry is the actual schematic renderer output.</text>${rows}</g></svg>`
}
