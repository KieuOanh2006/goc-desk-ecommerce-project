const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const coordinate = z.number().finite().min(-5).max(5);
const rotation = z.number().finite().refine((value) => [0, Math.PI / 2, Math.PI, Math.PI * 1.5].some((step) => Math.abs(value - step) < 0.002));
const transformSchema = z.object({ x: coordinate, z: coordinate, rotation }).strict();
const productTransformSchema = transformSchema.extend({ surface: z.enum(['desk', 'floor', 'inventory']) }).strict();
const productKeySchema = z.string().regex(/^(?:[a-z0-9-]{8,36}\|)?[a-z0-9]+(?:-[a-z0-9]+)*:[1-9][0-9]{0,19}$/);
const furnitureKeys = ['desk', 'cabinet', 'bed', 'chair', 'rug', 'plant'];
const sceneSchema = z.object({
  version: z.literal(2),
  wallColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#e9e2d9'),
  deskColor: z.enum(['oak', 'walnut', 'white']),
  cabinetColor: z.enum(['oak', 'walnut', 'white']),
  present: z.array(z.enum(furnitureKeys)).max(6),
  furniture: z.object(Object.fromEntries(furnitureKeys.map((key) => [key, transformSchema]))).strict(),
  products: z.record(productKeySchema, productTransformSchema).refine((products) => Object.keys(products).length <= 50),
}).strict();
const workspaceSchema = z.object({
  version: z.literal(2),
  activeSceneId: z.enum(['bedroom', 'window', 'balcony']),
  scenes: z.object({ bedroom: sceneSchema, window: sceneSchema, balcony: sceneSchema }).strict(),
}).strict();
const setupInputSchema = z.object({
  name: z.string().trim().min(1).max(140),
  workspace: workspaceSchema,
}).strict();
const setupIdParamsSchema = z.object({ setupId: idSchema }).strict();

module.exports = { setupIdParamsSchema, setupInputSchema, workspaceSchema };
