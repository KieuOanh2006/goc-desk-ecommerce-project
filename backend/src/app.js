require('dotenv').config();
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const { corsOrigin } = require('./config/cors');
const { getTrustedProxyHops } = require('./config/trust-proxy');
const { getProductImageDirectory } = require('./modules/products/product-image-storage');
const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middlewares/error-handler');

const app = express();
app.set('trust proxy', getTrustedProxyHops());

app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());
app.use('/uploads', express.static(getProductImageDirectory(), {
  dotfiles: 'deny', index: false, maxAge: '1d', immutable: true,
}));
app.use('/api', routes);
app.use(express.static(path.join(__dirname, '../dist/public')));
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
