const { z } = require('zod');

const orderStatuses = [
  'pending',
  'placed',
  'confirmed',
  'shipped',
  'delivered',
  'cancelling',
  'cancelled',
];

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
  .refine((value) => {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
  }, 'Date must be a valid calendar date');

const orderNumberSchema = z
  .string()
  .trim()
  .regex(/^SS-\d{8}-[A-F\d]{10}$/i, 'Invalid order number')
  .transform((value) => value.toUpperCase());

const adminOrderListSchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
      status: z.enum(orderStatuses).optional(),
      startDate: dateOnlySchema.optional(),
      endDate: dateOnlySchema.optional(),
      orderNumber: orderNumberSchema.optional(),
    })
    .strict()
    .superRefine(({ startDate, endDate }, context) => {
      if (startDate && endDate && startDate > endDate) {
        context.addIssue({
          code: 'custom',
          path: ['endDate'],
          message: 'End date cannot be earlier than start date',
        });
      }
    }),
});

module.exports = { adminOrderListSchema };
