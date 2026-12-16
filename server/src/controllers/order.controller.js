const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const orderService = require('../services/order.service');
const { successResponse } = require('../utils/apiResponse');

function createOrderError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function getAuthenticatedUserId(req) {
  const email = req.user?.email;
  if (typeof email !== 'string' || !email.trim()) {
    throw createOrderError(401, 'Verified account email is required to access orders');
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    throw createOrderError(404, 'User profile not found. Sync your profile first.');
  }

  return user._id;
}

async function getOrder(req, res, next) {
  try {
    const { id } = req.validatedData.params;
    if (!mongoose.isValidObjectId(id)) {
      throw createOrderError(400, 'Invalid order ID');
    }

    const userId = await getAuthenticatedUserId(req);
    const order = await Order.findById(id).select(
      'orderNumber user items deliveryAddress totalAmount status createdAt',
    );
    if (!order) {
      throw createOrderError(404, 'Order not found');
    }
    if (String(order.user) !== String(userId)) {
      throw createOrderError(403, 'You are not allowed to access this order');
    }

    const { orderNumber, items, deliveryAddress, totalAmount, status, createdAt } = order;
    return successResponse(
      res,
      { orderNumber, items, deliveryAddress, totalAmount, status, createdAt },
      'Order retrieved successfully',
    );
  } catch (error) {
    return next(error);
  }
}

async function getOrderHistory(req, res, next) {
  try {
    const userId = await getAuthenticatedUserId(req);
    const { page, limit, status } = req.validatedData.query;
    const result = await orderService.getOrderHistory(userId, { page, limit, status });
    return successResponse(res, result, 'Order history retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

async function cancelOrder(req, res, next) {
  try {
    const userId = await getAuthenticatedUserId(req);
    const { id } = req.validatedData.params;
    if (!mongoose.isValidObjectId(id)) {
      throw createOrderError(400, 'Invalid order ID');
    }

    const order = await orderService.cancelOrder(userId, id);
    return successResponse(
      res,
      {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        status: order.status,
      },
      'Order cancelled successfully',
    );
  } catch (error) {
    return next(error);
  }
}

module.exports = { cancelOrder, getOrder, getOrderHistory };
