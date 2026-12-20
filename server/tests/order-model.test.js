const Order = require('../src/models/Order');

describe('Order model', () => {
  it('requires payment and readable order number uniqueness at the database level', () => {
    const indexes = Order.schema.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        [
          { orderNumber: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { orderNumber: { $type: 'string' } },
          }),
        ],
        [
          { payment: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { payment: { $type: 'objectId' } },
          }),
        ],
      ]),
    );
  });

  it('includes required immutable address and item snapshots', () => {
    const orderSchema = Order.schema;

    expect(orderSchema.path('deliveryAddress').options.required).toBe(true);
    expect(orderSchema.path('deliveryAddress').options.immutable).toBe(true);
    expect(orderSchema.path('items').options.required).toBe(true);
    expect(orderSchema.path('items').schema.path('sku')).toBeDefined();
    expect(orderSchema.path('items').schema.path('variant')).toBeDefined();
    expect(orderSchema.path('payment').options.required).toBe(true);
    expect(orderSchema.path('payment').options.immutable).toBe(true);
  });

  it('stores shipment details and auditable status history', () => {
    const orderSchema = Order.schema;
    const statusHistorySchema = orderSchema.path('statusHistory').schema;
    const shipmentSchema = orderSchema.path('shipmentDetails').schema;

    expect(shipmentSchema.path('courierName').options.required).toBe(true);
    expect(shipmentSchema.path('trackingNumber').options.required).toBe(true);
    expect(statusHistorySchema.path('previousStatus').options.required).toBe(true);
    expect(statusHistorySchema.path('newStatus').options.required).toBe(true);
    expect(statusHistorySchema.path('changedAt').options.required).toBe(true);
    expect(statusHistorySchema.path('changedBy').options.required).toBe(true);
  });
});
