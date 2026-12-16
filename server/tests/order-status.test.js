const {
  ORDER_STATUS,
  assertValidOrderTransition,
  isValidOrderTransition,
} = require('../src/utils/orderStatus');

describe('Order status transitions', () => {
  it('allows the defined fulfillment and cancellation transitions', () => {
    expect(isValidOrderTransition(ORDER_STATUS.PLACED, ORDER_STATUS.CONFIRMED)).toBe(true);
    expect(isValidOrderTransition(ORDER_STATUS.PLACED, ORDER_STATUS.CANCELLED)).toBe(true);
    expect(isValidOrderTransition(ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED)).toBe(true);
    expect(isValidOrderTransition(ORDER_STATUS.CONFIRMED, ORDER_STATUS.CANCELLED)).toBe(true);
    expect(isValidOrderTransition(ORDER_STATUS.SHIPPED, ORDER_STATUS.DELIVERED)).toBe(true);
  });

  it('rejects invalid, backwards, and terminal-state transitions', () => {
    expect(isValidOrderTransition(ORDER_STATUS.SHIPPED, ORDER_STATUS.CANCELLED)).toBe(false);
    expect(isValidOrderTransition(ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED)).toBe(false);
    expect(isValidOrderTransition(ORDER_STATUS.CANCELLED, ORDER_STATUS.CONFIRMED)).toBe(false);
    expect(isValidOrderTransition('unknown', ORDER_STATUS.CANCELLED)).toBe(false);

    expect(() => assertValidOrderTransition(ORDER_STATUS.SHIPPED, ORDER_STATUS.CANCELLED)).toThrow(
      expect.objectContaining({
        statusCode: 409,
        code: 'INVALID_ORDER_STATUS_TRANSITION',
      }),
    );
  });
});
