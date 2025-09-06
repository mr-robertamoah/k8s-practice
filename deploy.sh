#!/bin/bash

set -e

echo "🚀 Deploying K8s Social Media Application"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

CLUSTER_NAME="social-app"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if kind is installed
if ! command -v kind &> /dev/null; then
    print_error "Kind is not installed. Please install it first."
    exit 1
fi

# Check if kubectl is installed
if ! command -v kubectl &> /dev/null; then
    print_error "kubectl is not installed. Please install it first."
    exit 1
fi

# Check if docker is running
if ! docker info &> /dev/null; then
    print_error "Docker is not running. Please start Docker first."
    exit 1
fi

print_status "Creating Kind cluster with ingress support..."
if kind get clusters | grep -q "$CLUSTER_NAME"; then
    print_warning "Cluster '$CLUSTER_NAME' already exists. Deleting it first..."
    kind delete cluster --name "$CLUSTER_NAME"
fi

kind create cluster --config kind-config-with-ingress.yaml --name "$CLUSTER_NAME"

print_status "Installing NGINX Ingress Controller..."
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

print_status "Waiting for ingress controller to be ready..."
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=90s

print_status "Building and loading Docker images..."

# Build auth service
print_status "Building auth-service..."
cd services/auth-service
docker build -t auth-service:0.1 . -q
kind load docker-image auth-service:0.1 --name "$CLUSTER_NAME"

# Build posts service
print_status "Building posts-service..."
cd ../posts-service
docker build -t posts-service:0.1 . -q
kind load docker-image posts-service:0.1 --name "$CLUSTER_NAME"

# Build comments service
print_status "Building comments-service..."
cd ../comments-service
docker build -t comments-service:0.1 . -q
kind load docker-image comments-service:0.1 --name "$CLUSTER_NAME"

# Build frontend service
print_status "Building frontend-service..."
cd ../frontend-service
docker build -t frontend-service:0.1 . -q
kind load docker-image frontend-service:0.1 --name "$CLUSTER_NAME"

cd ../..

print_status "Deploying to Kubernetes..."
kubectl apply -f k8s/

print_status "Waiting for all pods to be ready..."
kubectl wait --for=condition=ready pod --all --timeout=300s

print_status "Checking deployment status..."
kubectl get pods
kubectl get services
kubectl get ingress

print_status "Deployment completed successfully! 🎉"
echo ""
print_warning "Don't forget to add the following to your /etc/hosts file:"
echo "127.0.0.1 micro.local"
echo ""
print_status "Access the application at: http://micro.local"
echo ""
print_status "Useful commands:"
echo "  kubectl get pods                    # Check pod status"
echo "  kubectl logs <pod-name>             # View pod logs"
echo "  kubectl port-forward service/auth 4200:80  # Direct service access"
echo "  kind delete cluster --name $CLUSTER_NAME   # Cleanup"