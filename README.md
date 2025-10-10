# K8s Social Media Microservices Application

A complete microservices application built with Node.js, React, PostgreSQL, and deployed on Kubernetes using Kind clusters.

## Architecture

The application consists of 4 microservices:

- **Auth Service** (Port 4200): User registration, login, JWT authentication
- **Posts Service** (Port 4000): Create, read, delete posts with user association
- **Comments Service** (Port 4100): Create, read, delete comments linked to posts
- **Frontend Service** (Port 3000): React-based UI for the entire application

## Features

- ✅ User registration and login
- ✅ JWT-based authentication
- ✅ Create and view posts
- ✅ Comment on posts
- ✅ User-specific content (users can only delete their own posts/comments)
- ✅ PostgreSQL persistence for all data
- ✅ Kubernetes deployment with ingress
- ✅ Health checks and monitoring

## Quick Start Options

### Option 1: Local Development (Recommended for development)
```bash
./dev-setup.sh
# Access at http://localhost:80
```

### Option 2: Kubernetes with Kind (Production-like)
```bash
./deploy-complete.sh
# Add '127.0.0.1 micro.local' to /etc/hosts
# Access at http://micro.local
```

## Prerequisites

### For Local Development:
- Docker
- Docker Compose

### For Kubernetes Deployment:
- Docker
- Kind (Kubernetes in Docker)
- kubectl

## Quick Start

### Automated Deployment

```bash
# Complete deployment with proper database initialization
./deploy-complete.sh
```

### Manual Deployment Steps

```bash
# 1. Create Kind cluster
kind create cluster --config kind-config-with-ingress.yaml --name social-app

# 2. Install NGINX Ingress
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

# 3. Build and load images
cd services/auth-service && docker build -t auth-service:1.0 . && kind load docker-image auth-service:1.0 --name social-app && cd ../..
cd services/posts-service && docker build -t posts-service:1.0 . && kind load docker-image posts-service:1.0 --name social-app && cd ../..
cd services/comments-service && docker build -t comments-service:1.0 . && kind load docker-image comments-service:1.0 --name social-app && cd ../..
cd services/frontend-service && docker build -t frontend-service:1.0 . && kind load docker-image frontend-service:1.0 --name social-app && cd ../..

# 4. Deploy PostgreSQL and initialize databases
kubectl apply -f k8s/postgres-secrets.yaml -f k8s/jwt-secret.yaml -f k8s/postgres-service.yaml -f k8s/postgres-statefulset.yaml -f k8s/posts-configmaps.yaml -f k8s/posts-secrets.yaml
kubectl wait --for=condition=ready pod postgres-0 --timeout=120s
kubectl apply -f k8s/postgres-init-job.yaml
kubectl wait --for=condition=complete job/postgres-init --timeout=60s

# 5. Deploy application services
kubectl apply -f k8s/auth-deployment.yaml -f k8s/auth-service.yaml
kubectl apply -f k8s/posts-deployment.yaml -f k8s/posts-service.yaml
kubectl apply -f k8s/comments-deployment.yaml -f k8s/comments-service.yaml
kubectl apply -f k8s/frontend-deployment.yaml -f k8s/frontend-service.yaml
kubectl apply -f k8s/ingress-static.yaml -f k8s/ingress.yaml
```

### 4. Configure Local Access

Add the following to your `/etc/hosts` file:

```
127.0.0.1 micro.local
```

### 5. Access the Application

Open your browser and navigate to: `http://micro.local`

## API Endpoints

### Auth Service (`/api/auth`)
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/verify` - Verify JWT token

### Posts Service (`/api/posts`)
- `GET /api/posts` - Get all posts
- `POST /api/posts` - Create new post (requires auth)
- `GET /api/posts/:id` - Get specific post
- `DELETE /api/posts/:id` - Delete post (owner only)

### Comments Service (`/api/comments`)
- `GET /api/comments?postId=:id` - Get comments for a post
- `POST /api/comments` - Create new comment (requires auth)
- `DELETE /api/comments/:id` - Delete comment (owner only)

## Database Schema

### Users Table (Auth Service)
```sql
CREATE TABLE users (
  id serial PRIMARY KEY,
  username varchar(50) UNIQUE NOT NULL,
  email varchar(100) UNIQUE NOT NULL,
  password_hash varchar(255) NOT NULL,
  created_at timestamp DEFAULT CURRENT_TIMESTAMP
);
```

### Posts Table (Posts Service)
```sql
CREATE TABLE posts (
  id serial PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  user_id integer NOT NULL,
  username varchar(50) NOT NULL,
  created_at timestamp DEFAULT CURRENT_TIMESTAMP
);
```

### Comments Table (Comments Service)
```sql
CREATE TABLE comments (
  id serial PRIMARY KEY,
  text text NOT NULL,
  post_id integer NOT NULL,
  user_id integer NOT NULL,
  username varchar(50) NOT NULL,
  created_at timestamp DEFAULT CURRENT_TIMESTAMP
);
```

## Development

### Local Development with Docker Compose

For local development, use Docker Compose to run all services in containers:

```bash
# Quick start - run the setup script
./dev-setup.sh

# Or manually:
docker-compose up --build -d
```

**Services will be available at:**
- 🔐 Auth Service: http://localhost:4200
- 📝 Posts Service: http://localhost:4000
- 💬 Comments Service: http://localhost:4100
- 🌐 Frontend: http://localhost:3000
- 🔄 Full App (Nginx): http://localhost:80

**Development commands:**
```bash
# View logs
docker-compose logs -f [service-name]

# Restart a service
docker-compose restart [service-name]

# Stop all services
docker-compose down

# Clean up development environment
./dev-cleanup.sh
```

### Local Development without Docker

If you prefer to run services directly:

1. **Start PostgreSQL:**
```bash
docker run --name postgres-dev -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:15
```

2. **Install dependencies and run services:**
```bash
# Terminal 1 - Auth Service
cd services/auth-service && npm install && npm start

# Terminal 2 - Posts Service
cd services/posts-service && npm install && npm start

# Terminal 3 - Comments Service
cd services/comments-service && npm install && npm start

# Terminal 4 - Frontend Service
cd services/frontend-service && npm install && npm start
```

### Building New Images

After making changes to any service:

```bash
# Example for auth service
cd services/auth-service
docker build -t auth-service:0.2 .
kind load docker-image auth-service:0.2 --name social-app

# Update deployment
kubectl set image deployment/auth auth=auth-service:0.2
```

## Monitoring and Debugging

### Check Pod Status
```bash
kubectl get pods
kubectl describe pod <pod-name>
kubectl logs <pod-name>
```

### Check Services
```bash
kubectl get services
kubectl get ingress
```

### Database Access
```bash
# Connect to PostgreSQL pod
kubectl exec -it postgres-0 -- psql -U postgres -d postsdb

# List databases
\l

# Connect to specific database
\c authdb

# List tables
\dt
```

### Port Forwarding for Direct Access
```bash
# Access auth service directly
kubectl port-forward service/auth 4200:80

# Access posts service directly
kubectl port-forward service/posts 4000:80

# Access comments service directly
kubectl port-forward service/comments 4100:80
```

## Troubleshooting

### Common Issues

1. **Pods not starting**: Check if images are loaded in Kind cluster
2. **Database connection errors**: Ensure PostgreSQL pod is running and secrets are correct
3. **Ingress not working**: Verify NGINX ingress controller is installed and running
4. **Authentication errors**: Check JWT secret is properly configured across services

### Useful Commands

```bash
# Restart all deployments
kubectl rollout restart deployment

# Delete and recreate everything
kubectl delete -f k8s/
kubectl apply -f k8s/

# Check ingress controller logs
kubectl logs -n ingress-nginx deployment/ingress-nginx-controller
```

## Testing

Test the API endpoints to ensure everything is working:

```bash
# Test local development environment
./test-api.sh

# Test Kubernetes deployment
./test-api.sh http://micro.local
```

## Cleanup

### Local Development
```bash
# Stop and clean up development environment
./dev-cleanup.sh

# Or manually
docker-compose down
```

### Kubernetes
```bash
# Delete the Kind cluster
kind delete cluster --name social-app

# Clean up Docker images
docker rmi -f $(docker images | grep -E "(auth-service|posts-service|comments-service|frontend-service)" | awk '{print $3}') 2>/dev/null || true
```

## Production Deployment with Monitoring

For production deployment with comprehensive monitoring and observability:

```bash
# Deploy with full monitoring stack (Prometheus, Grafana, ELK, Jaeger)
./deploy-with-monitoring.sh

# Generate load for testing monitoring
./generate-load.sh
```

**Monitoring Stack Includes:**
- 📊 **Prometheus**: Metrics collection
- 📈 **Grafana**: Dashboards and visualization
- 📋 **ELK Stack**: Centralized logging
- 🔗 **Jaeger**: Distributed tracing
- 🚨 **Alerting**: Production-ready alerts

**See [MONITORING-GUIDE.md](MONITORING-GUIDE.md) for detailed setup and usage.**

## 📚 Learning Resources

### K8s Learning Guide
Comprehensive guide using this project to learn Kubernetes concepts:
```bash
# Follow the learning guide
cat K8S-LEARNING-GUIDE.md

# Or view with copy buttons in browser
open k8s-guide-viewer.html
```

### Interactive Presentation
K8s-focused presentation with navigation:
```bash
# Open the presentation in your browser
open presentation.html
```

The presentation covers:
- Why Kubernetes vs Docker Compose
- Kubernetes architecture and components
- Pod to Service evolution
- Storage and persistence patterns
- Ingress and networking
- Scaling and deployment strategies
- Hands-on cluster inspection

## Next Steps

- Add user profiles and avatars
- Implement post likes/reactions
- Add real-time notifications
- Implement post categories/tags
- Add image upload functionality
- Implement user following system
- Add search functionality
- Implement caching with Redis