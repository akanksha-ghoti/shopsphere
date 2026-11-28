jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/User', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/services/payment.service', () => ({
  createPayment: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const paymentService = require('../src/services/payment.service');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const userId = '0123456789abcdef01234567';
const checkoutSessionId = 'abcdef0123456789abcdef01';
const authorization = 'Bearer payment-test-token';

describe('Create payment API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({
      uid: 'payment-test-user',
      email: 'customer@example.com',
    });
    User.findOne.mockResolvedValue({ _id: userId });
    paymentService.createPayment.mockResolvedValue({
      paymentId: 'abcdef0123456789abcdef02',
      provider: 'razorpay',
      providerReference: 'order_test123',
      keyId: 'rzp_test_publickey',
      amount: 12345,
      currency: 'INR',
      status: 'pending',
    });
  });

  it('requires authentication', async () => {
    const response = await request(app).post('/api/payments/create').send({ checkoutSessionId });

    expect(response.status).toBe(401);
    expect(paymentService.createPayment).not.toHaveBeenCalled();
  });

  it('creates a payment using the verified user and checkout session', async () => {
    const response = await request(app)
      .post('/api/payments/create')
      .set('Authorization', authorization)
      .send({ checkoutSessionId });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        provider: 'razorpay',
        providerReference: 'order_test123',
        amount: 12345,
        currency: 'INR',
      },
    });
    expect(paymentService.createPayment).toHaveBeenCalledWith(userId, checkoutSessionId);
  });

  it('rejects client amounts, totals, and invalid checkout session IDs', async () => {
    const untrustedValues = await request(app)
      .post('/api/payments/create')
      .set('Authorization', authorization)
      .send({ checkoutSessionId, amount: 1, grandTotal: 1 });
    const invalidId = await request(app)
      .post('/api/payments/create')
      .set('Authorization', authorization)
      .send({ checkoutSessionId: 'invalid' });

    expect(untrustedValues.status).toBe(400);
    expect(invalidId.status).toBe(400);
    expect(paymentService.createPayment).not.toHaveBeenCalled();
  });

  it('returns checkout-session and provider errors using their status and safe code', async () => {
    paymentService.createPayment.mockRejectedValueOnce(
      Object.assign(new Error('Checkout session has expired'), {
        statusCode: 410,
        code: 'CHECKOUT_SESSION_EXPIRED',
      }),
    );

    const response = await request(app)
      .post('/api/payments/create')
      .set('Authorization', authorization)
      .send({ checkoutSessionId });

    expect(response.status).toBe(410);
    expect(response.body).toMatchObject({
      success: false,
      code: 'CHECKOUT_SESSION_EXPIRED',
    });
  });
});
