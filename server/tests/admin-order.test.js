jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/Order', () => ({
  find: jest.fn(),
  countDocuments: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const Order = require('../src/models/Order');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const adminAuthorization = 'Bearer verified-admin-token';
const orderNumber = 'SS-20261201-A1B2C3D4E5';
const order = {
  _id: '0123456789abcdef01234567',
  orderNumber,
  user: { name: 'Taylor Customer', email: 'taylor@example.test' },
  items: [{ name: 'Everyday Jacket', price: 1250, quantity: 2 }],
  totalAmount: 2500,
  status: 'confirmed',
  createdAt: new Date('2026-12-01T10:30:00.000Z'),
  deliveryAddress: {
    name: 'Taylor Customer',
    phone: '9876543210',
    street: '1 Market Road',
    addressLine2: null,
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
  },
  shipmentDetails: null,
  payment: 'private-payment-reference',
  checkoutSession: 'private-checkout-reference',
};

describe('Admin order list API', () => {
  let query;

  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({ uid: 'trusted-admin', admin: true });

    query = {
      select: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([order]),
    };
    Order.find.mockReturnValue(query);
    Order.countDocuments.mockResolvedValue(3);
  });

  it('returns a paginated list with concise customer and order snapshots', async () => {
    const response = await request(app)
      .get('/api/admin/orders?page=2&limit=1')
      .set('Authorization', adminAuthorization);

    expect(response.status).toBe(200);
    expect(Order.find).toHaveBeenCalledWith({});
    expect(Order.countDocuments).toHaveBeenCalledWith({});
    expect(query.select).toHaveBeenCalledWith(
      'orderNumber user items totalAmount status createdAt deliveryAddress shipmentDetails',
    );
    expect(query.populate).toHaveBeenCalledWith('user', 'name email');
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(1);
    expect(query.limit).toHaveBeenCalledWith(1);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        orders: [
          {
            _id: order._id,
            orderNumber,
            customer: {
              name: 'Taylor Customer',
              email: 'taylor@example.test',
            },
            items: [{ name: 'Everyday Jacket', price: 1250, quantity: 2 }],
            totalAmount: 2500,
            status: 'confirmed',
            createdAt: order.createdAt.toISOString(),
            deliveryAddress: order.deliveryAddress,
            shipmentDetails: null,
          },
        ],
        pagination: { total: 3, page: 2, limit: 1, totalPages: 3 },
      },
    });
    expect(response.body.data.orders[0]).not.toHaveProperty('payment');
    expect(response.body.data.orders[0]).not.toHaveProperty('checkoutSession');
  });

  it('filters by status, inclusive date range, and case-insensitive order number', async () => {
    const response = await request(app)
      .get(
        `/api/admin/orders?status=confirmed&startDate=2026-12-01&endDate=2026-12-31&orderNumber=${orderNumber.toLowerCase()}`,
      )
      .set('Authorization', adminAuthorization);

    const expectedFilter = {
      status: 'confirmed',
      orderNumber,
      createdAt: {
        $gte: new Date('2026-12-01T00:00:00.000Z'),
        $lt: new Date('2027-01-01T00:00:00.000Z'),
      },
    };
    expect(response.status).toBe(200);
    expect(Order.find).toHaveBeenCalledWith(expectedFilter);
    expect(Order.countDocuments).toHaveBeenCalledWith(expectedFilter);
  });

  it('supports either date bound independently', async () => {
    await request(app)
      .get('/api/admin/orders?startDate=2026-12-01')
      .set('Authorization', adminAuthorization);
    await request(app)
      .get('/api/admin/orders?endDate=2026-12-31')
      .set('Authorization', adminAuthorization);

    expect(Order.find.mock.calls).toEqual([
      [{ createdAt: { $gte: new Date('2026-12-01T00:00:00.000Z') } }],
      [{ createdAt: { $lt: new Date('2027-01-01T00:00:00.000Z') } }],
    ]);
  });

  it('rejects malformed, unsupported, or reversed filters', async () => {
    const invalidQueries = [
      '?page=0',
      '?limit=101',
      '?status=refunded',
      '?startDate=2026-02-30',
      '?endDate=2026-13-01',
      '?startDate=2026-12-20&endDate=2026-12-19',
      '?orderNumber=invalid',
      '?user=0123456789abcdef01234567',
    ];

    for (const queryString of invalidQueries) {
      const response = await request(app)
        .get(`/api/admin/orders${queryString}`)
        .set('Authorization', adminAuthorization);
      expect(response.status).toBe(400);
    }

    expect(Order.find).not.toHaveBeenCalled();
  });

  it('requires an authenticated administrator', async () => {
    const unauthenticated = await request(app).get('/api/admin/orders');
    verifyIdToken.mockResolvedValue({ uid: 'customer-user' });
    const customer = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', 'Bearer verified-customer-token');

    expect(unauthenticated.status).toBe(401);
    expect(customer.status).toBe(403);
    expect(Order.find).not.toHaveBeenCalled();
  });
});
