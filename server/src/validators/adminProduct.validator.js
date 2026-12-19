const { z } = require('zod');

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid product ID');

const productParamsSchema = z.object({
  params: z.object({ id: objectIdSchema }),
});

const productStatusSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({ isActive: z.boolean() }).strict(),
});

const bulkProductStatusSchema = z.object({
  body: z
    .object({
      productIds: z.array(objectIdSchema).min(1).max(100),
      isActive: z.boolean(),
    })
    .strict()
    .refine(
      ({ productIds }) =>
        new Set(productIds.map((id) => id.toLowerCase())).size === productIds.length,
      {
        message: 'Product IDs must be unique',
        path: ['productIds'],
      },
    ),
});

const adminProductListSchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
      isActive: z
        .enum(['true', 'false'])
        .transform((value) => value === 'true')
        .optional(),
    })
    .strict(),
});

module.exports = {
  adminProductListSchema,
  bulkProductStatusSchema,
  productParamsSchema,
  productStatusSchema,
};
