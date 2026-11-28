import express, { Application } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import menuRoutes from './routes/menu';
import orderRoutes from './routes/orders';
import tokenRoutes from './routes/token';
import analyticsRoutes from './routes/analytics';
import { errorHandler } from './middleware/error';

dotenv.config();

const app: Application = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'bella-napoli-api' });
});

app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/token', tokenRoutes);
app.use('/api/analytics', analyticsRoutes);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`[bella-napoli-api] listening on http://localhost:${PORT}`);
});
