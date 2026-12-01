import { beforeAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { getSchematicRecordPoints, parseAltiumSchDoc } from "altiumts"
import type { AnyCircuitElement } from "circuit-json"
import { convertAltiumSchDocToCircuitJson } from "../../lib"
import { isPointOnSegment } from "../../lib/schematic/connectivity/isPointOnSegment"
import { readReferenceBytes } from "../helpers/read-reference"
import { renderSchematicNetMembership } from "../helpers/render-schematic-net-membership"

let circuitJson: AnyCircuitElement[]

beforeAll(async () => {
  const source = await readReferenceBytes("simplefocmini-2024-04-26.SchDoc")
  expect(createHash("sha256").update(source).digest("hex")).toBe(
    "bc2039ef59eabe030fea68eedb87e3924c8e6711fb774e2d80b880cf468100ef",
  )
  const document = parseAltiumSchDoc(source)
  const repeatedVertices = document.wires.flatMap((wire) => {
    const points = getSchematicRecordPoints(wire)
    return points.filter(
      (point, index) =>
        index > 0 &&
        point.x === points[index - 1]?.x &&
        point.y === points[index - 1]?.y,
    )
  })
  expect(repeatedVertices).toEqual([{ x: 608.12, y: 330.9767 }])
  circuitJson = convertAltiumSchDocToCircuitJson(document)
  expect(
    circuitJson.filter((element) => element.type === "source_port"),
  ).toHaveLength(64)
  // A visual failure must not be swallowed by test.failing.
  await expect(renderSchematicNetMembership(circuitJson)).toMatchSvgSnapshot(
    import.meta.path,
  )
}, 30_000)

test.failing("SimpleFOC Mini keeps named nets separate and retains intended pin connections", () => {
  const nets = circuitJson.filter((element) => element.type === "source_net")
  const traces = circuitJson.filter(
    (element) => element.type === "source_trace",
  )
  const traceByName = new Map(
    nets.map((net) => {
      const trace = traces.find((candidate) =>
        candidate.connected_source_net_ids.includes(net.source_net_id),
      )
      if (!trace) throw new Error(`Missing trace for ${net.name}`)
      return [net.name, trace] as const
    }),
  )
  expect([...traceByName.keys()].sort()).toEqual([
    "3.3V",
    "EN",
    "GND",
    "IN1",
    "IN3",
    "VCC",
    "nFlt",
    "nRes",
    "nSlp",
  ])
  expect(
    new Set([...traceByName.values()].map((trace) => trace.source_trace_id))
      .size,
  ).toBe(9)
  const u1 = circuitJson.find(
    (element) => element.type === "source_component" && element.name === "U1",
  )
  if (u1?.type !== "source_component") throw new Error("Missing U1")
  const ports = circuitJson
    .filter((element) => element.type === "source_port")
    .filter((port) => port.source_component_id === u1.source_component_id)
  for (const [name, pins] of [
    ["VCC", [4, 11]],
    ["GND", [6, 7, 10, 14, 20, 28, 29]],
    ["EN", [22, 24, 26]],
    ["IN1", [27]],
    ["IN3", [23]],
  ] as const) {
    const trace = traceByName.get(name)
    if (!trace) throw new Error(`Missing ${name}`)
    for (const pin of pins) {
      const port = ports.find((candidate) => candidate.pin_number === pin)
      if (!port) throw new Error(`Missing U1 pin ${pin}`)
      expect(trace.connected_source_port_ids).toContain(port.source_port_id)
      expect(
        traces.filter((candidate) =>
          candidate.connected_source_port_ids.includes(port.source_port_id),
        ),
      ).toHaveLength(1)
    }
  }
})

test.failing("zero-length segments match only their coincident point within tolerance", () => {
  for (const start of [
    { x: 0, y: 0 },
    { x: 608.12, y: 330.9767 },
  ]) {
    const end = { ...start }
    expect(isPointOnSegment({ start, end, point: start })).toBe(true)
    expect(
      isPointOnSegment({
        start,
        end,
        point: { x: start.x + 0.25e-6, y: start.y - 0.25e-6 },
      }),
    ).toBe(true)
    for (const [dx, dy] of [
      [1, 0],
      [0, -1],
      [100, 100],
      [2e-6, 0],
    ] as const) {
      expect(
        isPointOnSegment({
          start,
          end,
          point: { x: start.x + dx, y: start.y + dy },
        }),
      ).toBe(false)
    }
  }
  for (const [start, end, point, expected] of [
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, true],
    [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 5 }, true],
    [{ x: 10, y: 10 }, { x: 0, y: 0 }, { x: 5, y: 5 }, true],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 11, y: 0 }, false],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 1 }, false],
    [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 5, y: 6 }, false],
  ] as const) {
    expect(isPointOnSegment({ start, end, point })).toBe(expected)
  }
})
