const express = require('express');

const userRoutes = require('./routes/user.routes');
const healthRoutes = require('./routes/health.routes');
const pingRoutes = require('./routes/ping.routes');
const validationRoutes = require('./routes/validation.routes');
const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const cartRoutes = require('./routes/cart.routes');
const wishlistRoutes = require('./routes/wishlist.routes');
const addressRoutes = require('./routes/address.routes');
const checkoutRoutes = require('./routes/checkout.routes');
const paymentRoutes = require('./routes/payment.routes');
const orderRoutes = require('./routes/order.routes');
const adminProductRoutes = require('./routes/adminProduct.routes');
const adminOrderRoutes = require('./routes/adminOrder.routes');

const logger = require('./middleware/logger');
const corsMiddleware = require('./config/cors');

const { notFound, errorHandler } = require('./middleware/error');

const app = express();

app.use(corsMiddleware);
app.use('/api/payments/webhook', express.raw({ type: 'application/json', limit: '100kb' }));
app.use(express.json());
app.use(logger);

// API routes
app.use('/api/users', userRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/ping', pingRoutes);
app.use('/api/validation', validationRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/admin/products', adminProductRoutes);
app.use('/api/admin/orders', adminOrderRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/orders', orderRoutes);

// Error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
