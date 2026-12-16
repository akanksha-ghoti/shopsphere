const ORDER_STATUS = Object.freeze({
  PLACED: 'placed',
  CONFIRMED: 'confirmed',
  SHIPPED: 'shipped',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
});

const ORDER_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.PLACED]: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.CONFIRMED]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.SHIPPED]: [ORDER_STATUS.DELIVERED],
  [ORDER_STATUS.DELIVERED]: [],
  [ORDER_STATUS.CANCELLED]: [],
});

function isValidOrderTransition(currentStatus, nextStatus) {
  return ORDER_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

function assertValidOrderTransition(currentStatus, nextStatus) {
  if (!isValidOrderTransition(currentStatus, nextStatus)) {
    const error = new Error(`Order cannot transition from "${currentStatus}" to "${nextStatus}"`);
    error.statusCode = 409;
    error.code = 'INVALID_ORDER_STATUS_TRANSITION';
    throw error;
  }
}

module.exports = {
  ORDER_STATUS,
  assertValidOrderTransition,
  isValidOrderTransition,
};
