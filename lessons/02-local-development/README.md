# Lesson 02: Local Development with Docker Compose

**Duration:** 3 hours  
**Difficulty:** Beginner  
**Prerequisites:** Lesson 01 completed

## 🎯 Learning Objectives

- Understand Docker Compose for multi-service applications
- Deploy the social media application locally
- Test application functionality and API endpoints
- Learn container networking and volume management
- Practice debugging containerized applications

## 📋 Application Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Local Development                        │
│                                                             │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    │
│  │   Frontend  │    │    Auth     │    │    Posts    │    │
│  │   (React)   │    │  Service    │    │   Service   │    │
│  │   :3000     │    │   :4200     │    │    :4000    │    │
│  └─────────────┘    └─────────────┘    └─────────────┘    │
│         │                   │                   │         │
│         └───────────────────┼───────────────────┘         │
│                             │                             │
│  ┌─────────────┐    ┌─────────────┐                      │
│  │  Comments   │    │ PostgreSQL  │                      │
│  │   Service   │    │  Database   │                      │
│  │   :4100     │    │   :5432     │                      │
│  └─────────────┘    └─────────────┘                      │
│                                                           │
└─────────────────────────────────────────────────────────────┘
```

## 🚀 Getting Started

### Step 1: Explore Docker Compose Configuration

```bash
# Navigate to project root
cd ~/k8s-practice

# Examine the docker-compose.yml file
cat docker-compose.yml
```

**Key concepts in docker-compose.yml:**
- **Services**: Each microservice definition
- **Networks**: Container communication
- **Volumes**: Data persistence
- **Environment**: Configuration variables
- **Dependencies**: Service startup order

### Step 2: Start the Application

```bash
# Start all services in detached mode
docker-compose up -d

# View running containers
docker-compose ps

# Check service logs
docker-compose logs -f
```

### Step 3: Verify Services

```bash
# Check individual service status
docker-compose ps

# Expected output:
# NAME                    COMMAND                  SERVICE             STATUS              PORTS
# k8s-practice-auth-1     "npm start"              auth                running             0.0.0.0:4200->4200/tcp
# k8s-practice-comments-1 "npm start"              comments            running             0.0.0.0:4100->4100/tcp
# k8s-practice-frontend-1 "npm start"              frontend            running             0.0.0.0:3000->3000/tcp
# k8s-practice-posts-1    "npm start"              posts               running             0.0.0.0:4000->4000/tcp
# k8s-practice-postgres-1 "docker-entrypoint.s…"   postgres            running             0.0.0.0:5432->5432/tcp
```

## 🧪 Hands-on Exercises

### Exercise 1: Test Individual Services

```bash
# Test database connection
docker-compose exec postgres psql -U postgres -c "\l"

# Test auth service health
curl http://localhost:4200/health

# Test posts service health
curl http://localhost:4000/health

# Test comments service health
curl http://localhost:4100/health

# Access frontend
curl http://localhost:3000
```

### Exercise 2: API Testing Workflow

```bash
# 1. Register a new user
curl -X POST http://localhost:4200/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "password123"
  }'

# 2. Login user and get token
TOKEN=$(curl -s -X POST http://localhost:4200/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "password": "password123"
  }' | jq -r '.token')

echo "Token: $TOKEN"

# 3. Create a post
curl -X POST http://localhost:4000/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "title": "My First Post",
    "body": "This is my first post content!"
  }'

# 4. Get all posts
curl http://localhost:4000/posts | jq

# 5. Get post ID for comments
POST_ID=$(curl -s http://localhost:4000/posts | jq -r '.[0].id')

# 6. Add a comment
curl -X POST http://localhost:4100/comments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{
    \"text\": \"Great post!\",
    \"postId\": $POST_ID
  }"

# 7. Get comments for the post
curl "http://localhost:4100/comments?postId=$POST_ID" | jq
```

### Exercise 3: Frontend Testing

```bash
# Open frontend in browser
echo "Open http://localhost:3000 in your browser"

# Or test with curl
curl -I http://localhost:3000
```

**Manual testing steps:**
1. Open http://localhost:3000
2. Register a new account
3. Login with credentials
4. Create posts using the UI
5. Add comments to posts
6. Verify data persistence

## 🔍 Container Management

### Viewing Logs

```bash
# View logs for all services
docker-compose logs

# View logs for specific service
docker-compose logs auth
docker-compose logs postgres

# Follow logs in real-time
docker-compose logs -f posts

# View last 50 lines
docker-compose logs --tail=50 comments
```

### Executing Commands in Containers

```bash
# Access PostgreSQL database
docker-compose exec postgres psql -U postgres

# Inside PostgreSQL:
\l                          # List databases
\c authdb                   # Connect to auth database
\dt                         # List tables
SELECT * FROM users;        # View users
\q                          # Quit

# Access service container
docker-compose exec auth bash

# Inside container:
ls -la                      # List files
npm list                    # List npm packages
exit                        # Exit container
```

### Managing Services

```bash
# Stop specific service
docker-compose stop auth

# Start specific service
docker-compose start auth

# Restart service
docker-compose restart posts

# Scale service (create multiple instances)
docker-compose up -d --scale posts=3

# View scaled services
docker-compose ps
```

## 🐛 Debugging and Troubleshooting

### Common Issues and Solutions

#### 1. Port Already in Use

```bash
# Check what's using the port
sudo netstat -tulpn | grep :3000

# Kill process using port
sudo kill -9 <PID>

# Or change port in docker-compose.yml
```

#### 2. Database Connection Issues

```bash
# Check database logs
docker-compose logs postgres

# Verify database is ready
docker-compose exec postgres pg_isready -U postgres

# Check database connections
docker-compose exec postgres psql -U postgres -c "SELECT * FROM pg_stat_activity;"
```

#### 3. Service Won't Start

```bash
# Check service logs
docker-compose logs <service-name>

# Rebuild service image
docker-compose build <service-name>

# Force recreate containers
docker-compose up -d --force-recreate
```

#### 4. Network Issues

```bash
# List Docker networks
docker network ls

# Inspect compose network
docker network inspect k8s-practice_default

# Test connectivity between containers
docker-compose exec auth ping postgres
```

## 📊 Monitoring and Performance

### Resource Usage

```bash
# View container resource usage
docker stats

# View specific container stats
docker stats k8s-practice-postgres-1

# View disk usage
docker system df
```

### Health Checks

```bash
# Check container health
docker-compose ps

# Custom health check
curl -f http://localhost:4200/health || echo "Auth service unhealthy"
```

## 🧹 Cleanup

### Stop and Remove

```bash
# Stop all services
docker-compose down

# Stop and remove volumes (data will be lost)
docker-compose down -v

# Stop and remove images
docker-compose down --rmi all

# Complete cleanup
docker-compose down -v --rmi all --remove-orphans
```

### Selective Cleanup

```bash
# Remove unused containers
docker container prune

# Remove unused images
docker image prune

# Remove unused volumes
docker volume prune

# Remove unused networks
docker network prune
```

## ✅ Verification Checklist

- [ ] All services started successfully
- [ ] Database connection working
- [ ] User registration and login working
- [ ] Posts creation and retrieval working
- [ ] Comments functionality working
- [ ] Frontend accessible and functional
- [ ] API endpoints responding correctly
- [ ] Logs accessible and readable
- [ ] Container management commands working

## 🎯 Key Takeaways

1. **Docker Compose Benefits:**
   - Multi-service orchestration
   - Consistent development environment
   - Easy service scaling
   - Network isolation

2. **Container Networking:**
   - Services communicate by name
   - Port mapping for external access
   - Isolated network per compose project

3. **Data Persistence:**
   - Volumes for database data
   - Bind mounts for development
   - Data survives container restarts

4. **Development Workflow:**
   - Code changes reflected immediately
   - Easy debugging with logs
   - Service isolation for testing

## 📚 Additional Resources

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Docker Networking](https://docs.docker.com/network/)
- [Docker Volumes](https://docs.docker.com/storage/volumes/)

## ➡️ Next Steps

Now that you have the application running locally, continue to:

```bash
cd ../03-orchestration-overview
cat README.md
```

**Lesson 03: Orchestration Overview** will help you understand why we need container orchestration and introduce Kubernetes concepts.