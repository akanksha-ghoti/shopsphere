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

const shipmentTextSchema = z.string().trim().min(1).max(120);

const adminOrderStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid order ID'),
  }),
  body: z
    .object({
      status: z.enum(orderStatuses),
      courierName: shipmentTextSchema.optional(),
      trackingNumber: shipmentTextSchema.optional(),
    })
    .strict()
    .superRefine(({ status, courierName, trackingNumber }, context) => {
      if (status === 'shipped') {
        if (!courierName) {
          context.addIssue({
            code: 'custom',
            path: ['courierName'],
            message: 'Courier name is required when shipping an order',
          });
        }
        if (!trackingNumber) {
          context.addIssue({
            code: 'custom',
            path: ['trackingNumber'],
            message: 'Tracking number is required when shipping an order',
          });
        }
      } else if (courierName !== undefined || trackingNumber !== undefined) {
        context.addIssue({
          code: 'custom',
          path: ['courierName'],
          message: 'Shipment details can only be provided when status is shipped',
        });
      }
    }),
});

module.exports = { adminOrderStatusSchema };
