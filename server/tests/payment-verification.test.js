jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/User', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/services/payment.service', () => ({
  createPayment: jest.fn(),
  handleWebhook: jest.fn(),
  verifyPayment: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const paymentService = require('../src/services/payment.service');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const userId = '0123456789abcdef01234567';
const orderId = 'order_test123';
const providerPaymentId = 'pay_test456';
const providerSignature = 'a'.repeat(64);
const authorization = 'Bearer payment-verify-test-token';

describe('Payment verification and webhook APIs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({
      uid: 'payment-test-user',
      email: 'customer@example.com',
    });
    User.findOne.mockResolvedValue({ _id: userId });
    paymentService.verifyPayment.mockResolvedValue({
      paymentId: 'abcdef0123456789abcdef02',
      orderId: 'abcdef0123456789abcdef03',
      status: 'success',
    });
    paymentService.handleWebhook.mockResolvedValue({
      processed: true,
      duplicate: false,
      status: 'success',
    });
  });

  it('requires authentication and verifies payments using the authenticated user', async () => {
    const unauthorized = await request(app).post('/api/payments/verify').send({
      razorpay_order_id: orderId,
      razorpay_payment_id: providerPaymentId,
      razorpay_signature: providerSignature,
    });

    const verified = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', authorization)
      .send({
        razorpay_order_id: orderId,
        razorpay_payment_id: providerPaymentId,
        razorpay_signature: providerSignature,
      });

    expect(unauthorized.status).toBe(401);
    expect(verified.status).toBe(200);
    expect(verified.body).toMatchObject({
      success: true,
      data: {
        paymentId: 'abcdef0123456789abcdef02',
        orderId: 'abcdef0123456789abcdef03',
        status: 'success',
      },
    });
    expect(paymentService.verifyPayment).toHaveBeenCalledWith(
      userId,
      orderId,
      providerPaymentId,
      providerSignature,
    );
  });

  it('rejects malformed verification payloads and untrusted amount fields', async () => {
    const malformed = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', authorization)
      .send({
        razorpay_order_id: orderId,
        razorpay_payment_id: providerPaymentId,
        razorpay_signature: providerSignature,
        amount: 1,
      });

    expect(malformed.status).toBe(400);
    expect(paymentService.verifyPayment).not.toHaveBeenCalled();
  });

  it('passes webhook raw bytes and signature headers without requiring Firebase auth', async () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    const response = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'b'.repeat(64))
      .set('x-razorpay-event-id', 'evt_test123')
      .send(rawBody.toString());

    expect(response.status).toBe(200);
    expect(paymentService.handleWebhook).toHaveBeenCalledWith(
      expect.any(Buffer),
      'b'.repeat(64),
      'evt_test123',
    );
    expect(paymentService.handleWebhook.mock.calls[0][0].equals(rawBody)).toBe(true);
  });
});
