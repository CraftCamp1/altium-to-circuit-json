import { beforeAll, expect, test } from "bun:test"
import { parseAltiumSchDoc, serializeAltiumSheetToSvg } from "altiumts"
import type { AnyCircuitElement } from "circuit-json"
import { applyToPoint, compose, scale, translate } from "transformation-matrix"
import {
  AltiumToCircuitJsonConverter,
  convertAltiumSchDocToCircuitJson,
} from "../../lib"
import { cropSchematicSvg } from "../helpers/crop-schematic-svg"
import { readReferenceBytes } from "../helpers/read-reference"
import { renderImportedSchematicToSvg } from "../helpers/render-imported-schematic"
import { stackAltiumAndCircuitJsonSvgs } from "../helpers/stack-svg-comparison"

let circuitJson: AnyCircuitElement[]

beforeAll(async () => {
  const source = await readReferenceBytes("ti-msp-exp430g2et-ezfet-host.SchDoc")
  const document = parseAltiumSchDoc(source)
  const component = document.records[4458]
  expect(component?.getNumber("DISPLAYMODE")).toBe(1)
  expect(document.records[4477]?.getCaseInsensitive("NAME")).toBe("IN+")
  expect(document.records[4477]?.getNumber("OWNERPARTDISPLAYMODE")).toBe(1)
  const converter = new AltiumToCircuitJsonConverter(document, {
    schematic: { documentName: "MCU021_V1.0_ezFET_Host.SchDoc" },
  })
  converter.runUntilFinished()
  circuitJson = converter.getOutput()
  const circuitJsonSvg = renderImportedSchematicToSvg(circuitJson, {
    includeVersion: false,
  })
  expect(/(?:="|,|\s)NaN(?:"|,|\s)/u.test(circuitJsonSvg)).toBe(false)
  const fullComparison = stackAltiumAndCircuitJsonSvgs({
    altiumSvg: serializeAltiumSheetToSvg(document),
    circuitJsonSvg,
    label: "TI LaunchPad ezFET Host — full sheet",
  })
  await expect(fullComparison).toMatchSvgSnapshot(import.meta.path, "full")
  const bounds = { x: 850, y: 255, width: 650, height: 310 }
  const context = converter.context.schematic
  if (!context) throw new Error("Missing schematic conversion context")
  const altiumToCircuitJsonTransform = compose(
    scale(context.scale),
    translate(
      -context.sheetDimensions.width / 2,
      -context.sheetDimensions.height / 2,
    ),
  )
  const lowerLeft = applyToPoint(altiumToCircuitJsonTransform, bounds)
  const upperRight = applyToPoint(altiumToCircuitJsonTransform, {
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height,
  })
  const amplifierComparison = stackAltiumAndCircuitJsonSvgs({
    altiumSvg: serializeAltiumSheetToSvg(document, {
      viewBox: bounds,
      width: 800,
      height: 450,
      showBorder: false,
    }),
    circuitJsonSvg: cropSchematicSvg({
      svg: circuitJsonSvg,
      bounds: {
        ...lowerLeft,
        width: upperRight.x - lowerLeft.x,
        height: upperRight.y - lowerLeft.y,
      },
    }),
    label: "TI LaunchPad U102 — source versus imported active display mode",
  })
  // Keep fixture and snapshot checks outside the expected failure.
  await expect(amplifierComparison).toMatchSvgSnapshot(import.meta.path, "u102")
}, 30_000)

test.failing("TI U102 retains its six active-mode pins and wire connections", () => {
  const component = circuitJson.find(
    (element) =>
      element.type === "schematic_component" &&
      element.source_component_id === "source_component_altium_4458",
  )
  if (component?.type !== "schematic_component") throw new Error("Missing U102")
  const ports = circuitJson
    .filter((element) => element.type === "schematic_port")
    .filter(
      (element) =>
        element.schematic_component_id === component.schematic_component_id,
    )
  expect(ports.map((port) => port.source_port_id).sort()).toEqual(
    [4475, 4477, 4479, 4481, 4483, 4485].map(
      (index) => `source_port_altium_${index}`,
    ),
  )
  expect(ports.every((port) => port.is_connected)).toBe(true)
  for (const port of ports) {
    expect(
      circuitJson.some(
        (element) =>
          element.type === "source_trace" &&
          element.connected_source_port_ids.includes(port.source_port_id ?? ""),
      ),
    ).toBe(true)
    expect(
      circuitJson.some(
        (element) =>
          element.type === "schematic_trace" &&
          element.edges.some(
            (edge) =>
              edge.from_schematic_port_id === port.schematic_port_id ||
              edge.to_schematic_port_id === port.schematic_port_id,
          ),
      ),
    ).toBe(true)
  }
})

test.failing("active modes select graphics and inherited records without losing shared records", () => {
  for (const currentPartId of [1, 2]) {
    for (const currentDisplayMode of [undefined, 0, 1, 2]) {
      const activeMode = currentDisplayMode ?? 0
      const records = [
        "|RECORD=31",
        `|RECORD=1|LibReference=MECH|Designator=H1|CurrentPartId=${currentPartId}${currentDisplayMode === undefined ? "" : `|DisplayMode=${currentDisplayMode}`}|Location.X=50|Location.Y=50`,
        "|RECORD=4|OwnerIndex=1|OwnerPartId=-1|Text=shared|Location.X=50|Location.Y=50",
      ]
      for (const part of [1, 2]) {
        for (const mode of [0, 1, 2]) {
          const scope = `OwnerPartId=${part}${mode === 0 ? "" : `|OwnerPartDisplayMode=${mode}`}`
          records.push(
            `|RECORD=4|OwnerIndex=1|${scope}|Text=part${part}-mode${mode}|Location.X=60|Location.Y=60`,
            `|RECORD=14|OwnerIndex=1|${scope}|Location.X=${mode * 20}|Location.Y=0|Corner.X=${mode * 20 + 10}|Corner.Y=10`,
          )
          const groupIndex = records.length
          records.push(
            `|RECORD=39|OwnerIndex=1|${scope}`,
            `|RECORD=4|OwnerIndex=${groupIndex}|Text=nested-part${part}-mode${mode}|Location.X=70|Location.Y=70`,
          )
        }
      }
      const imported = convertAltiumSchDocToCircuitJson(
        parseAltiumSchDoc(records.join("\n")),
        { schematicUnitScale: 1, centerOnSchematicSheet: false },
      )
      const labels = imported
        .filter((element) => element.type === "schematic_text")
        .map((element) => element.text)
      expect(
        labels.filter((text) => /^(?:nested-)?part/u.test(text)).sort(),
      ).toEqual(
        [
          `part${currentPartId}-mode${activeMode}`,
          `nested-part${currentPartId}-mode${activeMode}`,
        ].sort(),
      )
      expect(labels.filter((text) => text === "shared")).toHaveLength(1)
      expect(
        imported.filter((element) => element.type === "schematic_rect"),
      ).toHaveLength(1)
    }
  }
})
