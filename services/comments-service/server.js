const express = require('express');
const { Pool } = require('pg');
const bodyParser = require('body-parser');
const cors = require('cors');
const client = require('prom-client');
const winston = require('winston');
const { v4: uuidv4 } = require('uuid');
const app = express();
app.use(bodyParser.json());
app.use(cors());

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
    service: 'comments'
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
      service: 'comments'
    });
  });
  
  next();
});

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'commentsdb'
});

// Initialize comments table
(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS comments (
    id serial PRIMARY KEY,
    text text NOT NULL,
    post_id integer NOT NULL,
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

app.get('/', async (req, res) => {
  try {
    const postId = req.query.postId;
    if (!postId) {
      return res.status(400).json({ error: 'postId is required' });
    }
    
    const { rows } = await pool.query(
      'SELECT * FROM comments WHERE post_id = $1 ORDER BY id DESC',
      [postId]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch comments' });
  }
});

app.get('/comments', async (req, res) => {
  try {
    const postId = req.query.postId;
    let query = 'SELECT * FROM comments ORDER BY created_at DESC';
    let params = [];
    
    if (postId) {
      query = 'SELECT * FROM comments WHERE post_id = $1 ORDER BY created_at DESC';
      params = [postId];
    }
    
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch comments' });
  }
});

app.post('/', verifyToken, async (req, res) => {
  try {
    const { text, postId } = req.body;
    
    if (!text || !postId) {
      return res.status(400).json({ error: 'Text and postId are required' });
    }
    
    const { rows } = await pool.query(
      'INSERT INTO comments (text, post_id, user_id, username) VALUES ($1, $2, $3, $4) RETURNING *',
      [text, postId, req.user.userId, req.user.username]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create comment' });
  }
});

app.post('/comments', verifyToken, async (req, res) => {
  try {
    const { text, postId } = req.body;
    
    if (!text || !postId) {
      return res.status(400).json({ error: 'Text and postId are required' });
    }
    
    const { rows } = await pool.query(
      'INSERT INTO comments (text, post_id, user_id, username) VALUES ($1, $2, $3, $4) RETURNING *',
      [text, postId, req.user.userId, req.user.username]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create comment' });
  }
});

app.delete('/comments/:id', verifyToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM comments WHERE id = $1 AND user_id = $2 RETURNING *',
      [req.params.id, req.user.userId]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found or unauthorized' });
    }
    
    res.json({ message: 'Comment deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

client.collectDefaultMetrics();
app.get('/metrics', async (_,res)=>{
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});

// health check
app.get('/health', (req, res) => {
  logger.info('Health check', { traceId: req.traceId, service: 'comments' });
  res.json({ status: 'healthy', service: 'comments', timestamp: new Date().toISOString() });
});

app.listen(4100, ()=> console.log("Comments service on 4100"));
