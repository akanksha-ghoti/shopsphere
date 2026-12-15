jest.mock('../src/models/Payment', () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
}));

jest.mock('../src/services/order.service', () => ({
  createOrderForPayment: jest.fn().mockResolvedValue({
    _id: 'abcdef0123456789abcdef03',
  }),
}));

const crypto = require('crypto');
const Payment = require('../src/models/Payment');
const orderService = require('../src/services/order.service');
const paymentService = require('../src/services/payment.service');

const userId = '0123456789abcdef01234567';
const orderId = 'order_test123';
const providerPaymentId = 'pay_test456';
const testKeySecret = 'razorpay-test-key-secret';
const webhookSecret = 'razorpay-test-webhook-secret';
const originalEnvironment = {
  keyId: process.env.RAZORPAY_KEY_ID,
  keySecret: process.env.RAZORPAY_KEY_SECRET,
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
};
const signature = (value, secret) =>
  crypto.createHmac('sha256', secret).update(value).digest('hex');

function makeWebhook(event = 'payment.captured', overrides = {}) {
  const body = {
    event,
    payload: {
      payment: {
        entity: {
          id: providerPaymentId,
          order_id: orderId,
          status: event === 'payment.captured' ? 'captured' : 'failed',
          ...overrides,
        },
      },
    },
  };
  const rawBody = Buffer.from(JSON.stringify(body));
  return {
    rawBody,
    signature: signature(rawBody, webhookSecret),
    eventId: 'evt_test123',
  };
}

describe('Payment verification and webhook service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_verify123';
    process.env.RAZORPAY_KEY_SECRET = testKeySecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  });

  afterAll(() => {
    for (const [key, value] of [
      ['RAZORPAY_KEY_ID', originalEnvironment.keyId],
      ['RAZORPAY_KEY_SECRET', originalEnvironment.keySecret],
      ['RAZORPAY_WEBHOOK_SECRET', originalEnvironment.webhookSecret],
    ]) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('verifies the provider signature, user ownership and order reference before marking success', async () => {
    const payment = {
      _id: 'abcdef0123456789abcdef02',
      status: 'pending',
      providerPaymentReference: undefined,
    };
    const updatedPayment = {
      ...payment,
      status: 'success',
      providerPaymentReference: providerPaymentId,
    };
    Payment.findOne.mockResolvedValue(payment);
    Payment.findOneAndUpdate.mockResolvedValue(updatedPayment);

    await expect(
      paymentService.verifyPayment(
        userId,
        orderId,
        providerPaymentId,
        signature(`${orderId}|${providerPaymentId}`, testKeySecret),
      ),
    ).resolves.toEqual({
      paymentId: payment._id,
      orderId: 'abcdef0123456789abcdef03',
      status: 'success',
    });

    expect(Payment.findOne).toHaveBeenCalledWith({
      user: userId,
      provider: 'razorpay',
      providerReference: orderId,
    });
    expect(Payment.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: payment._id, user: userId, status: 'pending' },
      {
        $set: { status: 'success', providerPaymentReference: providerPaymentId },
      },
      { new: true, runValidators: true },
    );
    expect(orderService.createOrderForPayment).toHaveBeenCalledWith(payment._id);
  });

  it('rejects invalid signatures and orders that do not belong to the user', async () => {
    await expect(
      paymentService.verifyPayment(userId, orderId, providerPaymentId, '0'.repeat(64)),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_PAYMENT_SIGNATURE' });
    expect(Payment.findOne).not.toHaveBeenCalled();

    Payment.findOne.mockResolvedValue(null);
    await expect(
      paymentService.verifyPayment(
        userId,
        orderId,
        providerPaymentId,
        signature(`${orderId}|${providerPaymentId}`, testKeySecret),
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'PAYMENT_NOT_FOUND' });
    expect(Payment.findOne).toHaveBeenCalledWith({
      user: userId,
      provider: 'razorpay',
      providerReference: orderId,
    });
  });

  it('treats a repeated successful verification as idempotent', async () => {
    Payment.findOne.mockResolvedValue({
      _id: 'abcdef0123456789abcdef02',
      status: 'success',
      providerPaymentReference: providerPaymentId,
    });

    await expect(
      paymentService.verifyPayment(
        userId,
        orderId,
        providerPaymentId,
        signature(`${orderId}|${providerPaymentId}`, testKeySecret),
      ),
    ).resolves.toEqual({
      paymentId: 'abcdef0123456789abcdef02',
      orderId: 'abcdef0123456789abcdef03',
      status: 'success',
    });
    expect(Payment.findOneAndUpdate).not.toHaveBeenCalled();
    expect(orderService.createOrderForPayment).toHaveBeenCalledWith('abcdef0123456789abcdef02');
  });

  it('marks captured events as success and failed events as failed', async () => {
    const captured = makeWebhook('payment.captured');
    Payment.findOne.mockResolvedValue({
      _id: 'abcdef0123456789abcdef02',
      status: 'pending',
      processedWebhookEvents: [],
    });
    Payment.findOneAndUpdate.mockResolvedValue({
      status: 'success',
    });

    await expect(
      paymentService.handleWebhook(captured.rawBody, captured.signature, captured.eventId),
    ).resolves.toEqual({ processed: true, duplicate: false, status: 'success' });
    expect(orderService.createOrderForPayment).toHaveBeenCalledWith('abcdef0123456789abcdef02');

    expect(Payment.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'razorpay',
        providerReference: orderId,
        status: 'pending',
        processedWebhookEvents: { $ne: captured.eventId },
      }),
      {
        $set: {
          status: 'success',
          providerPaymentReference: providerPaymentId,
        },
        $addToSet: { processedWebhookEvents: captured.eventId },
      },
      { new: true, runValidators: true },
    );

    const failed = makeWebhook('payment.failed');
    Payment.findOne.mockResolvedValue({
      _id: 'abcdef0123456789abcdef02',
      status: 'pending',
      processedWebhookEvents: [],
    });
    Payment.findOneAndUpdate.mockResolvedValue({ status: 'failed' });
    await expect(
      paymentService.handleWebhook(failed.rawBody, failed.signature, 'evt_failed123'),
    ).resolves.toEqual({ processed: true, duplicate: false, status: 'failed' });
  });

  it('rejects invalid signatures, malformed events, unsupported events and missing event IDs', async () => {
    const captured = makeWebhook();

    await expect(
      paymentService.handleWebhook(captured.rawBody, '0'.repeat(64), captured.eventId),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_WEBHOOK_SIGNATURE' });

    const malformedBody = Buffer.from('{');
    await expect(
      paymentService.handleWebhook(
        malformedBody,
        signature(malformedBody, webhookSecret),
        captured.eventId,
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_WEBHOOK_EVENT' });

    const unsupported = makeWebhook('order.paid');
    await expect(
      paymentService.handleWebhook(unsupported.rawBody, unsupported.signature, unsupported.eventId),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_WEBHOOK_EVENT' });

    await expect(
      paymentService.handleWebhook(captured.rawBody, captured.signature, ''),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_WEBHOOK_EVENT_ID' });
    expect(Payment.findOne).not.toHaveBeenCalled();
  });

  it('rejects webhooks when the configured Razorpay account is not in test mode', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_live_not_allowed';
    const captured = makeWebhook();

    await expect(
      paymentService.handleWebhook(captured.rawBody, captured.signature, captured.eventId),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'PAYMENT_TEST_CREDENTIALS_REQUIRED',
    });
    expect(Payment.findOne).not.toHaveBeenCalled();
  });

  it('deduplicates webhook event IDs and never downgrades a completed payment', async () => {
    const captured = makeWebhook();
    Payment.findOne.mockResolvedValueOnce({
      _id: 'abcdef0123456789abcdef02',
      status: 'success',
      processedWebhookEvents: [captured.eventId],
    });

    await expect(
      paymentService.handleWebhook(captured.rawBody, captured.signature, captured.eventId),
    ).resolves.toEqual({ processed: true, duplicate: true, status: 'success' });
    expect(Payment.findOneAndUpdate).not.toHaveBeenCalled();

    const lateFailure = makeWebhook('payment.failed');
    Payment.findOne.mockResolvedValueOnce({
      _id: 'abcdef0123456789abcdef02',
      status: 'success',
      processedWebhookEvents: [],
    });
    await expect(
      paymentService.handleWebhook(lateFailure.rawBody, lateFailure.signature, 'evt_latefail'),
    ).resolves.toEqual({ processed: true, duplicate: false, status: 'success' });
    expect(Payment.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
