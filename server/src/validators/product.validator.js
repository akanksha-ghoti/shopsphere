const { z } = require('zod');
const { listProductSchema } = require('./productQuery.validator');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid category ID');
const priceSchema = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .transform(Number),
  ])
  .pipe(z.number().finite().min(0, 'Price cannot be negative'));
const stockSchema = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(0, 'Stock cannot be negative'));
const booleanSchema = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
]);

const productBodySchema = z.object({
  name: z.string().trim().min(2, 'Product name must be at least 2 characters'),

  description: z.string().trim().min(5, 'Description must be at least 5 characters'),

  price: priceSchema,

  stock: stockSchema,

  category: objectIdSchema,

  images: z.array(z.string().url()).optional(),

  isActive: booleanSchema.optional(),
});

const createProductSchema = z.object({
  body: productBodySchema,
});

const updateProductSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: productBodySchema.partial(),
});

const getProductSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

module.exports = {
  createProductSchema,
  updateProductSchema,
  getProductSchema,
  listProductSchema,
};
