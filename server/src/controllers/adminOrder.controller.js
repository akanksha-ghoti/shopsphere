const orderService = require('../services/order.service');
const adminOrderService = require('../services/adminOrder.service');
const { successResponse } = require('../utils/apiResponse');

async function getAdminOrders(req, res, next) {
  try {
    const result = await orderService.getAdminOrderList(req.validatedData.query);
    return successResponse(res, result, 'Admin orders retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

async function updateAdminOrderStatus(req, res, next) {
  try {
    const { id } = req.validatedData.params;
    const { status, courierName, trackingNumber } = req.validatedData.body;
    const order = await adminOrderService.updateAdminOrderStatus(id, status, req.user.uid, {
      courierName,
      trackingNumber,
    });

    return successResponse(
      res,
      {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        status: order.status,
        shipmentDetails: order.shipmentDetails,
        statusHistory: order.statusHistory,
      },
      'Order status updated successfully',
    );
  } catch (error) {
    return next(error);
  }
}

module.exports = { getAdminOrders, updateAdminOrderStatus };
