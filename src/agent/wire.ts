// The model's wire format. OpenAI's strict structured output needs every field required and
// rejects open maps, so the wire uses null for a missing value and a list for the Permission
// map. Fields the model must not touch (id, version, status, template, logo asset) are left
// out and restored from the Design it started from. The contract stays as it is.
import { z } from 'zod';
import {
  CameraSchema,
  CornerSchema,
  DesignSchema,
  KeepOutAreaSchema,
  ModeSchema,
  PermissionSchema,
  RoleSchema,
  SceneSchema,
  SourceSchema,
  TargetSchema,
  type Design,
} from '../contract.ts';

const WireTargetSchema = TargetSchema.extend({ textHeightIn: z.number().nullable() });
const WireSourceSchema = SourceSchema.extend({
  cameraId: z.string().nullable(),
  targetId: z.string().nullable(),
  assetId: z.string().nullable(),
});
const WireModeSchema = ModeSchema.extend({
  permission: z.array(z.object({ roleId: z.string(), level: PermissionSchema })),
});

export const WireDesignSchema = z.object({
  brand: z.object({ name: z.string(), logoCorner: CornerSchema }),
  room: z.object({
    widthFt: z.number(),
    depthFt: z.number(),
    ceilingFt: z.number(),
    targets: z.array(WireTargetSchema),
    keepOut: z.array(KeepOutAreaSchema),
  }),
  cameras: z.array(CameraSchema),
  sources: z.array(WireSourceSchema),
  scenes: z.array(SceneSchema),
  roles: z.array(RoleSchema),
  modes: z.array(WireModeSchema),
  notes: z.array(z.string()),
  assumptions: z.array(z.string()),
});
export type WireDesign = z.infer<typeof WireDesignSchema>;

/** What a draft call returns: questions, or a Design (never both). */
export const DraftOutputSchema = z.object({
  questions: z.array(z.string()),
  message: z.string(),
  design: WireDesignSchema.nullable(),
});
export type DraftOutput = z.infer<typeof DraftOutputSchema>;

/** What an edit call returns. A null design means "unchanged", for answers and refusals, so they stay short. */
export const EditOutputSchema = z.object({ message: z.string(), design: WireDesignSchema.nullable() });
export type EditOutput = z.infer<typeof EditOutputSchema>;

/** What a repair call returns: always the whole Design. */
export const RepairOutputSchema = z.object({ message: z.string(), design: WireDesignSchema });
export type RepairOutput = z.infer<typeof RepairOutputSchema>;

/** JSON Schema for OpenAI's `text.format`, strict mode. */
export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

export function toWire(d: Design): WireDesign {
  return {
    brand: { name: d.brand.name, logoCorner: d.brand.logoCorner },
    room: {
      widthFt: d.room.widthFt,
      depthFt: d.room.depthFt,
      ceilingFt: d.room.ceilingFt,
      targets: d.room.targets.map((t) => ({ ...t, textHeightIn: t.textHeightIn ?? null })),
      keepOut: d.room.keepOut.map((k) => ({ ...k })),
    },
    cameras: structuredClone(d.cameras),
    sources: d.sources.map((s) => ({
      ...s,
      cameraId: s.cameraId ?? null,
      targetId: s.targetId ?? null,
      assetId: s.assetId ?? null,
    })),
    scenes: structuredClone(d.scenes),
    roles: structuredClone(d.roles),
    modes: d.modes.map((m) => ({
      ...m,
      offeredSourceIds: [...m.offeredSourceIds],
      permission: Object.entries(m.permission).map(([roleId, level]) => ({ roleId, level })),
    })),
    notes: [...d.notes],
    assumptions: [...d.assumptions],
  };
}

function dropNulls<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== null) out[k] = v;
  return out as T;
}

/** Wire back to a contract Design. `from` supplies the fields the model never sees. Throws if invalid. */
export function fromWire(w: WireDesign, from: Design): Design {
  const design = {
    id: from.id,
    version: from.version,
    status: from.status,
    template: from.template,
    brand: { name: w.brand.name, logoAssetId: from.brand.logoAssetId, logoCorner: w.brand.logoCorner },
    room: {
      widthFt: w.room.widthFt,
      depthFt: w.room.depthFt,
      ceilingFt: w.room.ceilingFt,
      targets: w.room.targets.map(dropNulls),
      keepOut: w.room.keepOut,
    },
    cameras: w.cameras,
    sources: w.sources.map(dropNulls),
    scenes: w.scenes,
    roles: w.roles,
    modes: w.modes.map((m) => ({
      ...m,
      permission: Object.fromEntries(m.permission.map((p) => [p.roleId, p.level])),
    })),
    notes: w.notes,
    assumptions: w.assumptions,
  };
  return DesignSchema.parse(design);
}
