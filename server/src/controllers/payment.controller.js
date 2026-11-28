const User = require('../models/User');
const paymentService = require('../services/payment.service');
const { successResponse } = require('../utils/apiResponse');

function logPaymentFailure(operation, error) {
  console.warn('Payment operation failed', {
    operation,
    code: error?.code || 'PAYMENT_ERROR',
    statusCode: error?.statusCode || 500,
  });
}

async function createPayment(req, res, next) {
  try {
    const email = req.user?.email;
    if (typeof email !== 'string' || !email.trim()) {
      const error = new Error('Verified account email is required for payment');
      error.statusCode = 401;
      throw error;
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      const error = new Error('User profile not found. Sync your profile first.');
      error.statusCode = 404;
      throw error;
    }

    const payment = await paymentService.createPayment(
      user._id,
      req.validatedData.body.checkoutSessionId,
    );
    return successResponse(res, payment, 'Sandbox payment created successfully', 201);
  } catch (error) {
    logPaymentFailure('create', error);
    return next(error);
  }
}

async function verifyPayment(req, res, next) {
  try {
    const email = req.user?.email;
    if (typeof email !== 'string' || !email.trim()) {
      const error = new Error('Verified account email is required for payment');
      error.statusCode = 401;
      throw error;
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      const error = new Error('User profile not found. Sync your profile first.');
      error.statusCode = 404;
      throw error;
    }

    const result = await paymentService.verifyPayment(
      user._id,
      req.validatedData.body.razorpay_order_id,
      req.validatedData.body.razorpay_payment_id,
      req.validatedData.body.razorpay_signature,
    );
    return successResponse(res, result, 'Payment verified successfully');
  } catch (error) {
    logPaymentFailure('verify', error);
    return next(error);
  }
}

async function handleWebhook(req, res, next) {
  try {
    const result = await paymentService.handleWebhook(
      req.body,
      req.get('x-razorpay-signature'),
      req.get('x-razorpay-event-id'),
    );
    return successResponse(res, result, 'Webhook processed successfully');
  } catch (error) {
    logPaymentFailure('webhook', error);
    return next(error);
  }
}

module.exports = { createPayment, handleWebhook, verifyPayment };
