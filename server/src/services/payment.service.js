const Payment = require('../models/Payment');
const checkoutSessionService = require('./checkoutSession.service');
const orderService = require('./order.service');
const { verifyPaymentSignature, verifyWebhookSignature } = require('../utils/verifySignature');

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

function getTestWebhookSecret() {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw createPaymentError(
      503,
      'PAYMENT_WEBHOOK_NOT_CONFIGURED',
      'Sandbox payment webhook secret is not configured',
    );
  }

  return webhookSecret;
}

function includeWebhookEvents(query) {
  return typeof query?.select === 'function' ? query.select('+processedWebhookEvents') : query;
}

async function verifyPayment(userId, orderId, providerPaymentId, signature) {
  const ownerId = normalizeObjectId(userId, 'User ID');
  const credentials = getTestCredentials();

  if (!verifyPaymentSignature(orderId, providerPaymentId, signature, credentials.keySecret)) {
    throw createPaymentError(400, 'INVALID_PAYMENT_SIGNATURE', 'Payment signature is invalid');
  }

  const payment = await includeWebhookEvents(
    Payment.findOne({
      user: ownerId,
      provider: 'razorpay',
      providerReference: orderId,
    }),
  );
  if (!payment) {
    throw createPaymentError(
      404,
      'PAYMENT_NOT_FOUND',
      'Payment was not found for this checkout session',
    );
  }

  if (payment.status === 'success') {
    if (payment.providerPaymentReference !== providerPaymentId) {
      throw createPaymentError(
        409,
        'PAYMENT_ALREADY_VERIFIED',
        'This payment order was verified with a different payment reference',
      );
    }
    const order = await orderService.createOrderForPayment(payment._id);
    return {
      paymentId: String(payment._id),
      orderId: String(order._id),
      status: payment.status,
    };
  }
  if (payment.status !== 'pending') {
    throw createPaymentError(409, 'PAYMENT_NOT_PENDING', 'Payment is not pending verification');
  }

  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, user: ownerId, status: 'pending' },
    {
      $set: {
        status: 'success',
        providerPaymentReference: providerPaymentId,
      },
    },
    { new: true, runValidators: true },
  );
  if (!updatedPayment) {
    const currentPayment = await includeWebhookEvents(
      Payment.findOne({
        _id: payment._id,
        user: ownerId,
        provider: 'razorpay',
        providerReference: orderId,
      }),
    );
    if (
      currentPayment?.status === 'success' &&
      currentPayment.providerPaymentReference === providerPaymentId
    ) {
      const order = await orderService.createOrderForPayment(currentPayment._id);
      return {
        paymentId: String(currentPayment._id),
        orderId: String(order._id),
        status: currentPayment.status,
      };
    }
    throw createPaymentError(409, 'PAYMENT_NOT_PENDING', 'Payment is not pending verification');
  }

  const order = await orderService.createOrderForPayment(updatedPayment._id);
  return {
    paymentId: String(updatedPayment._id),
    orderId: String(order._id),
    status: updatedPayment.status,
  };
}

async function handleWebhook(rawBody, signature, eventId) {
  getTestCredentials();
  const webhookSecret = getTestWebhookSecret();
  if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
    throw createPaymentError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature is invalid');
  }
  if (!eventId || typeof eventId !== 'string' || eventId.length > 255) {
    throw createPaymentError(400, 'INVALID_WEBHOOK_EVENT_ID', 'Webhook event ID is invalid');
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw createPaymentError(400, 'INVALID_WEBHOOK_EVENT', 'Webhook event body is malformed');
  }

  const transitions = {
    'payment.captured': { status: 'success', providerStatus: 'captured' },
    'payment.failed': { status: 'failed', providerStatus: 'failed' },
  };
  const transition = transitions[event?.event];
  const entity = event?.payload?.payment?.entity;
  if (
    !transition ||
    !entity ||
    typeof entity !== 'object' ||
    typeof entity.id !== 'string' ||
    !/^pay_[A-Za-z0-9]+$/.test(entity.id) ||
    typeof entity.order_id !== 'string' ||
    !/^order_[A-Za-z0-9]+$/.test(entity.order_id) ||
    entity.status !== transition.providerStatus
  ) {
    throw createPaymentError(
      400,
      'INVALID_WEBHOOK_EVENT',
      'Webhook event is invalid or unsupported',
    );
  }

  const payment = await includeWebhookEvents(
    Payment.findOne({
      provider: 'razorpay',
      providerReference: entity.order_id,
    }),
  );
  if (!payment) {
    throw createPaymentError(404, 'PAYMENT_NOT_FOUND', 'Payment for webhook order was not found');
  }

  if (payment.processedWebhookEvents?.includes(eventId)) {
    if (
      transition.status === 'success' &&
      payment.status === 'success' &&
      payment.providerPaymentReference === entity.id
    ) {
      await orderService.createOrderForPayment(payment._id);
    }
    return { processed: true, duplicate: true, status: payment.status };
  }

  if (payment.status !== 'pending') {
    if (
      transition.status === 'success' &&
      payment.status === 'success' &&
      payment.providerPaymentReference === entity.id
    ) {
      await orderService.createOrderForPayment(payment._id);
    }
    return { processed: true, duplicate: false, status: payment.status };
  }

  const updatedPayment = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      provider: 'razorpay',
      providerReference: entity.order_id,
      status: 'pending',
      processedWebhookEvents: { $ne: eventId },
    },
    {
      $set: {
        status: transition.status,
        providerPaymentReference: entity.id,
      },
      $addToSet: { processedWebhookEvents: eventId },
    },
    { new: true, runValidators: true },
  );

  if (updatedPayment) {
    if (transition.status === 'success') {
      await orderService.createOrderForPayment(payment._id);
    }
    return { processed: true, duplicate: false, status: updatedPayment.status };
  }

  const latestPayment = await includeWebhookEvents(
    Payment.findOne({
      provider: 'razorpay',
      providerReference: entity.order_id,
    }),
  );
  if (!latestPayment) {
    throw createPaymentError(404, 'PAYMENT_NOT_FOUND', 'Payment for webhook order was not found');
  }
  if (
    transition.status === 'success' &&
    latestPayment.status === 'success' &&
    latestPayment.providerPaymentReference === entity.id
  ) {
    await orderService.createOrderForPayment(latestPayment._id);
  }
  return {
    processed: true,
    duplicate: Boolean(latestPayment.processedWebhookEvents?.includes(eventId)),
    status: latestPayment.status,
  };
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
  handleWebhook,
  toMinorUnits,
  verifyPayment,
};
