const Payment = require('../models/Payment');
const checkoutSessionService = require('./checkoutSession.service');

const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';
const PROVIDER_TIMEOUT_MS = 10_000;

function createPaymentError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeObjectId(value, label) {
  const id = String(value || '');
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw createPaymentError(400, 'INVALID_ID', `${label} must be a valid MongoDB ObjectId`);
  }
  return id.toLowerCase();
}

function getTestCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw createPaymentError(
      503,
      'PAYMENT_PROVIDER_NOT_CONFIGURED',
      'Sandbox payment provider credentials are not configured',
    );
  }
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(keyId)) {
    throw createPaymentError(
      503,
      'PAYMENT_TEST_CREDENTIALS_REQUIRED',
      'Only Razorpay test-mode credentials are accepted',
    );
  }

  return { keyId, keySecret };
}

function toMinorUnits(amount) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw createPaymentError(409, 'INVALID_CHECKOUT_AMOUNT', 'Checkout amount is not payable');
  }

  const minorUnits = Math.round((amount + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(minorUnits) || Math.abs(minorUnits / 100 - amount) > 1e-7) {
    throw createPaymentError(409, 'INVALID_CHECKOUT_AMOUNT', 'Checkout amount is not valid');
  }

  return minorUnits;
}

async function createRazorpayOrder({ keyId, keySecret, paymentId, amount }) {
  const authorization = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  let response;

  try {
    response = await fetch(RAZORPAY_ORDERS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authorization}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount,
        currency: 'INR',
        receipt: `shopsphere-${paymentId}`,
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
  } catch {
    throw createPaymentError(
      502,
      'PAYMENT_PROVIDER_ERROR',
      'Sandbox payment provider is unavailable',
    );
  }

  if (!response.ok) {
    throw createPaymentError(
      502,
      'PAYMENT_PROVIDER_ERROR',
      'Sandbox payment provider could not create the payment order',
    );
  }

  let order;
  try {
    order = await response.json();
  } catch {
    throw createPaymentError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'Sandbox payment provider returned an invalid response',
    );
  }

  if (
    !order ||
    typeof order.id !== 'string' ||
    !/^order_[A-Za-z0-9]+$/.test(order.id) ||
    order.amount !== amount ||
    order.currency !== 'INR'
  ) {
    throw createPaymentError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'Sandbox payment provider returned an invalid order',
    );
  }

  return order;
}

async function markPaymentFailed(payment, failureCode) {
  payment.status = 'failed';
  payment.failureCode =
    failureCode === 'INVALID_PROVIDER_RESPONSE' ? failureCode : 'PROVIDER_ERROR';
  await payment.save();
}

async function createPayment(userId, checkoutSessionId) {
  const ownerId = normalizeObjectId(userId, 'User ID');
  const sessionId = normalizeObjectId(checkoutSessionId, 'Checkout session ID');
  const checkout = await checkoutSessionService.validateSession(ownerId, sessionId);
  const amountInMinorUnits = toMinorUnits(checkout.snapshot?.grandTotal);
  const { keyId, keySecret } = getTestCredentials();

  const payment = new Payment({
    user: ownerId,
    checkoutSession: sessionId,
    provider: 'razorpay',
    amount: amountInMinorUnits / 100,
    currency: 'INR',
    status: 'creating',
  });

  try {
    await payment.save();
  } catch (error) {
    if (error.code === 11000) {
      throw createPaymentError(
        409,
        'PAYMENT_ALREADY_EXISTS',
        'A payment has already been created for this checkout session',
      );
    }
    throw error;
  }

  let order;
  try {
    order = await createRazorpayOrder({
      keyId,
      keySecret,
      paymentId: payment._id,
      amount: amountInMinorUnits,
    });
  } catch (error) {
    await markPaymentFailed(payment, error.code);
    throw error;
  }

  payment.providerReference = order.id;
  payment.status = 'pending';
  await payment.save();

  return {
    paymentId: String(payment._id),
    provider: 'razorpay',
    providerReference: order.id,
    keyId,
    amount: amountInMinorUnits,
    currency: 'INR',
    status: payment.status,
  };
}

module.exports = {
  createPayment,
  toMinorUnits,
};
