const orderService = require('../services/order.service');
const { successResponse } = require('../utils/apiResponse');

async function getAdminOrders(req, res, next) {
  try {
    const result = await orderService.getAdminOrderList(req.validatedData.query);
    return successResponse(res, result, 'Admin orders retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

module.exports = { getAdminOrders };
