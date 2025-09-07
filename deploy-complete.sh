#!/bin/bash
set -e

echo "🚀 Starting complete K8s Social Media deployment..."

# 1. Create Kind cluster
echo "📦 Creating Kind cluster..."
kind create cluster --config kind-config-with-ingress.yaml --name social-app

# 2. Install NGINX Ingress
echo "🌐 Installing NGINX Ingress Controller..."
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml
kubectl wait --namespace ingress-nginx --for=condition=ready pod --selector=app.kubernetes.io/component=controller --timeout=90s

# 3. Build and load images
echo "🔨 Building service images..."
cd services/auth-service && docker build -t auth-service:1.0 . && kind load docker-image auth-service:1.0 --name social-app && cd ../..
cd services/posts-service && docker build -t posts-service:1.0 . && kind load docker-image posts-service:1.0 --name social-app && cd ../..
cd services/comments-service && docker build -t comments-service:1.0 . && kind load docker-image comments-service:1.0 --name social-app && cd ../..
cd services/frontend-service && docker build -t frontend-service:1.0 . && kind load docker-image frontend-service:1.0 --name social-app && cd ../..

# 4. Deploy PostgreSQL and secrets
echo "🗄️ Deploying PostgreSQL..."
kubectl apply -f k8s/postgres-secrets.yaml -f k8s/jwt-secret.yaml -f k8s/postgres-service.yaml -f k8s/postgres-statefulset.yaml -f k8s/posts-configmaps.yaml -f k8s/posts-secrets.yaml

# 5. Wait for PostgreSQL and initialize databases
echo "⏳ Waiting for PostgreSQL..."
kubectl wait --for=condition=ready pod postgres-0 --timeout=120s
kubectl apply -f k8s/postgres-init-job.yaml
kubectl wait --for=condition=complete job/postgres-init --timeout=60s

# 6. Deploy application services
echo "🚀 Deploying application services..."
kubectl apply -f k8s/auth-deployment.yaml -f k8s/auth-service.yaml
kubectl apply -f k8s/posts-deployment.yaml -f k8s/posts-service.yaml  
kubectl apply -f k8s/comments-deployment.yaml -f k8s/comments-service.yaml
kubectl apply -f k8s/frontend-deployment.yaml -f k8s/frontend-service.yaml
kubectl apply -f k8s/ingress-static.yaml -f k8s/ingress.yaml

# 7. Wait for all services
echo "⏳ Waiting for all services to be ready..."
kubectl wait --for=condition=ready pod --all --timeout=180s

echo "✅ Deployment complete!"
echo "📝 Add '127.0.0.1 micro.local' to /etc/hosts"
echo "🌐 Access at: http://micro.local"