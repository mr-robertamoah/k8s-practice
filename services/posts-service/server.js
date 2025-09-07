const express = require('express');
const { Pool } = require('pg');
const client = require('prom-client');
const bodyParser = require('body-parser');
const winston = require('winston');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(bodyParser.json());
app.use(require('cors')());

// Enhanced metrics
const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status']
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route']
});

// Winston logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console()
  ]
});

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  const traceId = req.headers['x-trace-id'] || uuidv4();
  req.traceId = traceId;
  res.setHeader('x-trace-id', traceId);
  
  logger.info('Request started', {
    method: req.method,
    url: req.url,
    traceId,
    service: 'posts'
  });
  
  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    httpRequestsTotal.inc({ method: req.method, route: req.route?.path || req.url, status: res.statusCode });
    httpRequestDuration.observe({ method: req.method, route: req.route?.path || req.url }, duration);
    
    logger.info('Request completed', {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration,
      traceId,
      service: 'posts'
    });
  });
  
  next();
});

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'postsdb'
});

(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS posts (
    id serial PRIMARY KEY,
    title text NOT NULL,
    body text NOT NULL,
    user_id integer NOT NULL,
    username varchar(50) NOT NULL,
    created_at timestamp DEFAULT CURRENT_TIMESTAMP
  )`);
})();

// Middleware to verify JWT token
const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }
  
  try {
    const jwt = require('jsonwebtoken');
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

app.get('/', async (_,res) => {
  const { rows } = await pool.query('SELECT * FROM posts ORDER BY id DESC');
  res.json(rows);
});

app.get('/posts', async (_,res) => {
  const { rows } = await pool.query('SELECT * FROM posts ORDER BY id DESC');
  res.json(rows);
});

app.post('/', verifyToken, async (req, res) => {
  try {
    const { title, body } = req.body;
    
    if (!title || !body) {
      return res.status(400).json({ error: 'Title and body are required' });
    }
    
    const { rows } = await pool.query(
      'INSERT INTO posts (title, body, user_id, username) VALUES ($1, $2, $3, $4) RETURNING *',
      [title, body, req.user.userId, req.user.username]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create post' });
  }
});

app.post('/posts', verifyToken, async (req, res) => {
  try {
    const { title, body } = req.body;
    
    if (!title || !body) {
      return res.status(400).json({ error: 'Title and body are required' });
    }
    
    const { rows } = await pool.query(
      'INSERT INTO posts (title, body, user_id, username) VALUES ($1, $2, $3, $4) RETURNING *',
      [title, body, req.user.userId, req.user.username]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create post' });
  }
});

app.get('/posts/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM posts WHERE id = $1', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch post' });
  }
});

app.delete('/posts/:id', verifyToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM posts WHERE id = $1 AND user_id = $2 RETURNING *',
      [req.params.id, req.user.userId]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Post not found or unauthorized' });
    }
    
    res.json({ message: 'Post deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete post' });
  }
});

client.collectDefaultMetrics();
app.get('/metrics', async (_,res) => {
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});

// health check
app.get('/health', (req, res) => {
  logger.info('Health check', { traceId: req.traceId, service: 'posts' });
  res.json({ status: 'healthy', service: 'posts', timestamp: new Date().toISOString() });
});

app.listen(4000, () => console.log("Posts service running on 4000"));
