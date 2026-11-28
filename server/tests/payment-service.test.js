jest.mock('../src/models/Payment', () =>
  jest.fn().mockImplementation(function Payment(data) {
    Object.assign(this, data);
    this._id = 'abcdef0123456789abcdef02';
    this.save = jest.fn().mockResolvedValue(this);
  }),
);

jest.mock('../src/services/checkoutSession.service', () => ({
  validateSession: jest.fn(),
}));

const Payment = require('../src/models/Payment');
const checkoutSessionService = require('../src/services/checkoutSession.service');
const paymentService = require('../src/services/payment.service');

const userId = '0123456789abcdef01234567';
const sessionId = 'abcdef0123456789abcdef01';
const TEST_KEY_ID = 'rzp_test_shopsphereunit';
const TEST_KEY_SECRET = 'test-secret-value-not-for-response';
const originalFetch = global.fetch;
const originalKeyId = process.env.RAZORPAY_KEY_ID;
const originalKeySecret = process.env.RAZORPAY_KEY_SECRET;

function makeResponse({ ok = true, body } = {}) {
  return {
    ok,
    json: jest.fn().mockResolvedValue(body),
  };
}

describe('Payment service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    checkoutSessionService.validateSession.mockResolvedValue({
      sessionId,
      snapshot: { grandTotal: 123.45 },
    });
    global.fetch = jest.fn().mockResolvedValue(
      makeResponse({
        body: { id: 'order_test123', amount: 12345, currency: 'INR' },
      }),
    );
  });

  afterAll(() => {
    global.fetch = originalFetch;
    if (originalKeyId === undefined) {
      delete process.env.RAZORPAY_KEY_ID;
    } else {
      process.env.RAZORPAY_KEY_ID = originalKeyId;
    }
    if (originalKeySecret === undefined) {
      delete process.env.RAZORPAY_KEY_SECRET;
    } else {
      process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
    }
  });

  it('creates a sandbox order using the verified session total and persists its reference', async () => {
    const result = await paymentService.createPayment(userId, sessionId);
    const payment = Payment.mock.instances[0];
    const request = global.fetch.mock.calls[0];
    const requestBody = JSON.parse(request[1].body);

    expect(checkoutSessionService.validateSession).toHaveBeenCalledWith(userId, sessionId);
    expect(Payment).toHaveBeenCalledWith(
      expect.objectContaining({
        user: userId,
        checkoutSession: sessionId,
        provider: 'razorpay',
        amount: 123.45,
        currency: 'INR',
        status: 'creating',
      }),
    );
    expect(request[0]).toBe('https://api.razorpay.com/v1/orders');
    expect(requestBody).toMatchObject({
      amount: 12345,
      currency: 'INR',
      receipt: `shopsphere-${payment._id}`,
    });
    expect(Buffer.from(request[1].headers.Authorization.slice(6), 'base64').toString()).toBe(
      `${TEST_KEY_ID}:${TEST_KEY_SECRET}`,
    );
    expect(payment.providerReference).toBe('order_test123');
    expect(payment.status).toBe('pending');
    expect(payment.save).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      paymentId: payment._id,
      provider: 'razorpay',
      providerReference: 'order_test123',
      keyId: TEST_KEY_ID,
      amount: 12345,
      currency: 'INR',
      status: 'pending',
    });
    expect(JSON.stringify(result)).not.toContain(TEST_KEY_SECRET);
  });

  it('does not contact the provider for invalid, expired or unowned checkout sessions', async () => {
    checkoutSessionService.validateSession.mockRejectedValueOnce(
      Object.assign(new Error('Checkout session has expired'), {
        statusCode: 410,
        code: 'CHECKOUT_SESSION_EXPIRED',
      }),
    );

    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 410,
      code: 'CHECKOUT_SESSION_EXPIRED',
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(Payment).not.toHaveBeenCalled();

    await expect(paymentService.createPayment(userId, 'bad-id')).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_ID',
    });
    expect(checkoutSessionService.validateSession).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid session totals without creating a payment', async () => {
    checkoutSessionService.validateSession.mockResolvedValueOnce({
      sessionId,
      snapshot: { grandTotal: Number.NaN },
    });

    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'INVALID_CHECKOUT_AMOUNT',
    });
    expect(Payment).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects live credentials and missing credentials without contacting the provider', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_live_not_allowed';
    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 503,
      code: 'PAYMENT_TEST_CREDENTIALS_REQUIRED',
    });

    delete process.env.RAZORPAY_KEY_ID;
    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 503,
      code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
    });

    expect(Payment).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('marks a payment failed and returns a sanitized error when the provider fails', async () => {
    global.fetch.mockResolvedValueOnce(makeResponse({ ok: false }));

    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 502,
      code: 'PAYMENT_PROVIDER_ERROR',
      message: 'Sandbox payment provider could not create the payment order',
    });
    const payment = Payment.mock.instances[0];
    expect(payment.status).toBe('failed');
    expect(payment.failureCode).toBe('PROVIDER_ERROR');
    expect(payment.save).toHaveBeenCalledTimes(2);
  });

  it('rejects mismatched provider order amounts and does not persist the provider reference', async () => {
    global.fetch.mockResolvedValueOnce(
      makeResponse({
        body: { id: 'order_test123', amount: 1, currency: 'INR' },
      }),
    );

    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 502,
      code: 'INVALID_PROVIDER_RESPONSE',
    });
    const payment = Payment.mock.instances[0];
    expect(payment.status).toBe('failed');
    expect(payment.providerReference).toBeUndefined();
    expect(payment.failureCode).toBe('INVALID_PROVIDER_RESPONSE');
  });

  it('maps duplicate payment records for one checkout session to a conflict', async () => {
    const duplicateError = Object.assign(new Error('duplicate key'), { code: 11000 });
    Payment.mockImplementationOnce(function DuplicatePayment(data) {
      Object.assign(this, data);
      this._id = 'abcdef0123456789abcdef02';
      this.save = jest.fn().mockRejectedValue(duplicateError);
    });

    await expect(paymentService.createPayment(userId, sessionId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'PAYMENT_ALREADY_EXISTS',
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
