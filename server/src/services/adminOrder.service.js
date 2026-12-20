const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const { ORDER_STATUS, assertValidOrderTransition } = require('../utils/orderStatus');

function createAdminOrderError(statusCode, code, message) {
  const error = new AppError(message, statusCode);
  error.code = code;
  return error;
}

function validateShipmentDetails(shipmentDetails) {
  const courierName = shipmentDetails?.courierName;
  const trackingNumber = shipmentDetails?.trackingNumber;
  if (
    typeof courierName !== 'string' ||
    !courierName.trim() ||
    courierName.trim().length > 120 ||
    typeof trackingNumber !== 'string' ||
    !trackingNumber.trim() ||
    trackingNumber.trim().length > 120
  ) {
    throw createAdminOrderError(
      400,
      'SHIPMENT_DETAILS_REQUIRED',
      'Courier name and tracking number are required to ship an order',
    );
  }

  return {
    courierName: courierName.trim(),
    trackingNumber: trackingNumber.trim(),
  };
}

async function updateAdminOrderStatus(orderId, nextStatus, adminUid, shipmentDetails) {
  if (!/^[a-f\d]{24}$/i.test(String(orderId))) {
    throw createAdminOrderError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
  }
  if (typeof adminUid !== 'string' || !adminUid.trim()) {
    throw createAdminOrderError(
      401,
      'ADMIN_IDENTITY_REQUIRED',
      'Verified admin identity is required',
    );
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw createAdminOrderError(404, 'ORDER_NOT_FOUND', 'Order not found');
  }

  assertValidOrderTransition(order.status, nextStatus);
  if (nextStatus === ORDER_STATUS.CANCELLED) {
    throw createAdminOrderError(
      409,
      'ORDER_CANCELLATION_REQUIRES_INVENTORY_RESTORATION',
      'Use the order cancellation flow so purchased inventory is restored',
    );
  }

  const shipment =
    nextStatus === ORDER_STATUS.SHIPPED ? validateShipmentDetails(shipmentDetails) : undefined;
  const changedAt = new Date();
  const update = {
    $set: {
      status: nextStatus,
      ...(shipment ? { shipmentDetails: shipment } : {}),
    },
    $push: {
      statusHistory: {
        previousStatus: order.status,
        newStatus: nextStatus,
        changedAt,
        changedBy: adminUid.trim(),
      },
    },
  };

  const updatedOrder = await Order.findOneAndUpdate(
    { _id: orderId, status: order.status },
    update,
    { new: true, runValidators: true },
  );
  if (!updatedOrder) {
    if (!(await Order.exists({ _id: orderId }))) {
      throw createAdminOrderError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }
    throw createAdminOrderError(
      409,
      'ORDER_STATUS_CHANGED',
      'Order status changed before the update could be applied',
    );
  }

  return updatedOrder;
}

module.exports = {
  updateAdminOrderStatus,
};
