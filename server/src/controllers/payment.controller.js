const User = require('../models/User');
const paymentService = require('../services/payment.service');
const { successResponse } = require('../utils/apiResponse');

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
    return next(error);
  }
}

module.exports = { createPayment };
