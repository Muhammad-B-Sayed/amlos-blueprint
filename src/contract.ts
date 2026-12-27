// The contract every task codes against. Shapes follow spec.md, section Contract.
// The lead owns this file. Any change to a shape gets a one-line note in spec.md.
import { z } from 'zod';

export const TemplateSchema = z.enum(['hands-on-training', 'classroom', 'design-review']);
export const CornerSchema = z.enum(['tl', 'tr', 'bl', 'br']);
export const PermissionSchema = z.enum(['locked', 'choose', 'arrange']);

export const TargetSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['hand', 'board', 'room', 'person', 'object']),
  xFt: z.number(),
  yFt: z.number(),
  zFt: z.number(),
  widthIn: z.number(),
  heightIn: z.number(),
  textHeightIn: z.number().optional(),
});

export const KeepOutAreaSchema = z.object({
  id: z.string(),
  label: z.string(),
  xFt: z.number(),
  yFt: z.number(),
  widthFt: z.number(),
  depthFt: z.number(),
  heightFt: z.number(),
});

export const FramingSchema = z.object({
  sceneId: z.string(),
  targetIds: z.array(z.string()),
  zoom: z.number(),
});

export const CameraSchema = z.object({
  id: z.string(),
  label: z.string(),
  model: z.literal('CR-N300'),
  xFt: z.number(),
  yFt: z.number(),
  zFt: z.number(),
  framings: z.array(FramingSchema), // one framing per Scene
});

// Which drawing a simulated tile shows. Added at the F0 gate so fixtures and SimTile agree.
export const ArtKeySchema = z.enum([
  'probe-hand',
  'scan',
  'room',
  'whiteboard',
  'slides',
  'trainer',
  'lecturer',
  'blackboard',
  'bench',
  'bench-hands',
  'instrument',
  'mockup',
  'model-3d',
  'chart',
]);

/** A crop frames its target plus this much margin on each axis. Checks, plan and fixes share it. */
export const CROP_MARGIN = 0.1;

export const SourceSchema = z.object({
  id: z.string(),
  label: z.string(),
  block: z.enum(['camera', 'hub']),
  kind: z.enum(['crop', 'board', 'device', 'media']),
  cameraId: z.string().optional(),
  targetId: z.string().optional(),
  assetId: z.string().optional(),
  art: ArtKeySchema, // the simulated picture for this Source
});

export const TileSchema = z.object({ sourceId: z.string(), pinned: z.boolean() });

export const SceneSchema = z.object({
  id: z.string(),
  tiles: z.array(TileSchema), // at most 4 tiles; the references Check enforces it
});

export const RoleSchema = z.object({
  id: z.string(),
  label: z.string(),
  app: z.enum(['room-control', 'viewer']),
});

export const ModeSchema = z.object({
  id: z.string(),
  label: z.string(),
  sceneId: z.string(),
  offeredSourceIds: z.array(z.string()),
  permission: z.record(z.string(), PermissionSchema), // keyed by Role id
});

export const RoomSchema = z.object({
  widthFt: z.number(),
  depthFt: z.number(),
  ceilingFt: z.number(),
  targets: z.array(TargetSchema),
  keepOut: z.array(KeepOutAreaSchema),
});

export const BrandSchema = z.object({
  name: z.string(),
  logoAssetId: z.string().nullable(),
  logoCorner: CornerSchema,
});

export const DesignSchema = z.object({
  id: z.string(),
  version: z.number(),
  status: z.enum(['draft', 'in_review', 'approved']),
  template: TemplateSchema,
  brand: BrandSchema,
  room: RoomSchema,
  cameras: z.array(CameraSchema),
  sources: z.array(SourceSchema),
  scenes: z.array(SceneSchema),
  roles: z.array(RoleSchema),
  modes: z.array(ModeSchema),
  notes: z.array(z.string()), // limits the agent stated, such as "practice model only"
  assumptions: z.array(z.string()), // guesses about the SDK, shown on the approval screen
});

export const CheckIdSchema = z.enum([
  'reach',
  'one-framing',
  'crop-sharpness',
  'legibility',
  'keep-out',
  'references',
]);

export const CheckResultSchema = z.object({
  checkId: CheckIdSchema,
  status: z.enum(['pass', 'warn', 'fail']),
  subjectId: z.string(),
  message: z.string(),
  numbers: z.record(z.string(), z.number()),
});

export const AgentTurnSchema = z.union([
  z.object({ questions: z.array(z.string()) }),
  z.object({ design: DesignSchema, message: z.string() }),
]);

// Added by F0 for task B4 (describeOperations, privacyRows).
export const OperationSchema = z.object({
  id: z.string(),
  block: z.enum(['camera', 'hub', 'edge']),
  text: z.string(), // Canon's words, such as "Camera: create a board Source". No addresses.
  assumed: z.boolean(), // true when the step guesses at the SDK
});

export const PrivacyRowSchema = z.object({
  subjectId: z.string(), // a Camera id or a Source id
  label: z.string(),
  sees: z.string(),
  watchers: z.string(), // who can watch, in plain words
  records: z.boolean(),
});

export type Template = z.infer<typeof TemplateSchema>;
export type Corner = z.infer<typeof CornerSchema>;
export type Permission = z.infer<typeof PermissionSchema>;
export type Target = z.infer<typeof TargetSchema>;
export type KeepOutArea = z.infer<typeof KeepOutAreaSchema>;
export type Framing = z.infer<typeof FramingSchema>;
export type Camera = z.infer<typeof CameraSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type ArtKey = z.infer<typeof ArtKeySchema>;
export type Tile = z.infer<typeof TileSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type Role = z.infer<typeof RoleSchema>;
export type Mode = z.infer<typeof ModeSchema>;
export type Room = z.infer<typeof RoomSchema>;
export type Design = z.infer<typeof DesignSchema>;
export type CheckId = z.infer<typeof CheckIdSchema>;
export type CheckResult = z.infer<typeof CheckResultSchema>;
export type AgentTurn = z.infer<typeof AgentTurnSchema>;
export type Operation = z.infer<typeof OperationSchema>;
export type PrivacyRow = z.infer<typeof PrivacyRowSchema>;

// A Fix holds a function, so it has no Zod schema.
export type Fix = { id: string; label: string; cost: string; apply: (d: Design) => Design };

// Function signatures. src/services.ts binds one implementation of each.
export type DraftDesign = (
  description: string,
  answers: string[],
  template?: Template, // added by F0: the template picked on the start screen
) => Promise<AgentTurn>;
export type EditDesign = (design: Design, request: string) => Promise<{ design: Design; message: string }>;
export type RunChecks = (design: Design) => CheckResult[]; // plain code, no model
export type ProposeFixes = (design: Design, failed: CheckResult) => Fix[]; // always two
export type DiffDesigns = (approved: Design, current: Design) => string[]; // plain-language lines
export type DescribeOperations = (design: Design) => Operation[];
export type PrivacyRows = (design: Design) => PrivacyRow[];

export type Services = {
  draftDesign: DraftDesign;
  editDesign: EditDesign;
  runChecks: RunChecks;
  proposeFixes: ProposeFixes;
  diffDesigns: DiffDesigns;
  describeOperations: DescribeOperations;
  privacyRows: PrivacyRows;
};

export function isQuestions(turn: AgentTurn): turn is { questions: string[] } {
  return 'questions' in turn;
}

/** The id that names one Check result: checkId plus subjectId. */
export function checkKey(r: Pick<CheckResult, 'checkId' | 'subjectId'>): string {
  return `${r.checkId}:${r.subjectId}`;
}
