jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/User', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/models/Order', () => ({
  findById: jest.fn(),
  find: jest.fn(),
  countDocuments: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Order = require('../src/models/Order');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const ownerId = '0123456789abcdef01234567';
const authorization = 'Bearer order-history-test-token';

function makeOrder(orderNumber, createdAt) {
  return {
    orderNumber,
    items: [{ name: 'Test item', price: 250, quantity: 1 }],
    deliveryAddress: { name: 'Customer', city: 'Pune' },
    totalAmount: 250,
    status: 'confirmed',
    createdAt: new Date(createdAt),
  };
}

describe('Order history API', () => {
  let query;

  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({
      uid: 'order-history-user',
      email: 'customer@example.com',
    });
    User.findOne.mockResolvedValue({ _id: ownerId });

    query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest
        .fn()
        .mockResolvedValue([
          makeOrder('SS-NEWEST', '2026-12-16T10:00:00.000Z'),
          makeOrder('SS-OLDER', '2026-12-15T10:00:00.000Z'),
        ]),
    };
    Order.find.mockReturnValue(query);
    Order.countDocuments.mockResolvedValue(2);
  });

  it('returns a user-scoped page with pagination metadata and newest-first sorting', async () => {
    const response = await request(app)
      .get('/api/orders?page=2&limit=5')
      .set('Authorization', authorization);

    expect(response.status).toBe(200);
    expect(Order.find).toHaveBeenCalledWith({ user: ownerId });
    expect(Order.countDocuments).toHaveBeenCalledWith({ user: ownerId });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.limit).toHaveBeenCalledWith(5);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        orders: [{ orderNumber: 'SS-NEWEST' }, { orderNumber: 'SS-OLDER' }],
        pagination: { total: 2, page: 2, limit: 5, totalPages: 1 },
      },
    });
  });

  it('filters by status without allowing a client-supplied user identity', async () => {
    const response = await request(app)
      .get('/api/orders?status=shipped&user=1123456789abcdef01234567')
      .set('Authorization', authorization);

    expect(response.status).toBe(400);

    const filtered = await request(app)
      .get('/api/orders?status=shipped')
      .set('Authorization', authorization);

    expect(filtered.status).toBe(200);
    expect(Order.find).toHaveBeenCalledWith({ user: ownerId, status: 'shipped' });
    expect(Order.countDocuments).toHaveBeenCalledWith({
      user: ownerId,
      status: 'shipped',
    });
  });

  it('requires authentication and rejects invalid pagination or status queries', async () => {
    const unauthorized = await request(app).get('/api/orders');
    const invalidPage = await request(app)
      .get('/api/orders?page=0')
      .set('Authorization', authorization);
    const invalidLimit = await request(app)
      .get('/api/orders?limit=101')
      .set('Authorization', authorization);
    const invalidStatus = await request(app)
      .get('/api/orders?status=refunded')
      .set('Authorization', authorization);

    expect(unauthorized.status).toBe(401);
    expect(invalidPage.status).toBe(400);
    expect(invalidLimit.status).toBe(400);
    expect(invalidStatus.status).toBe(400);
    expect(Order.find).not.toHaveBeenCalled();
  });
});
