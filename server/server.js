import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import authRoutes from './routes/auth.js';
import stripeRoutes from './routes/stripe.js';
import { handleConnection } from './ws/handler.js';

const app = express();
const PORT = process.env.PORT || 3001;

// CORS configuration
const corsOrigins = process.env.NODE_ENV === 'production'
    ? [
        process.env.DASHBOARD_URL || 'https://iris-translate.vercel.app',
        `chrome-extension://${process.env.EXTENSION_ID}`,
      ].filter(Boolean)
    : '*';

app.use(cors({
    origin: corsOrigins,
    credentials: true,
}));

// Note: Stripe webhook needs raw body, so we apply express.json() selectively
// The stripe routes handle their own body parsing for the webhook endpoint
app.use((req, res, next) => {
    if (req.originalUrl === '/stripe/webhook') {
        next();
    } else {
        express.json()(req, res, next);
    }
});

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '1.0.0',
    });
});

// Routes
app.use('/auth', authRoutes);
app.use('/stripe', stripeRoutes);

// Create HTTP server
const server = createServer(app);

// Create WebSocket server
const wss = new WebSocketServer({
    server,
    path: '/ws',
});

wss.on('connection', handleConnection);

wss.on('error', (error) => {
    console.error('[WSS] Server error:', error);
});

// Start server
server.listen(PORT, () => {
    console.log(`[Server] Running on port ${PORT}`);
    console.log(`[Server] WebSocket endpoint: ws://localhost:${PORT}/ws`);
    console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[Server] CORS origins: ${JSON.stringify(corsOrigins)}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('[Server] SIGTERM received, shutting down...');
    wss.close();
    server.close(() => {
        console.log('[Server] Closed');
        process.exit(0);
    });
});

