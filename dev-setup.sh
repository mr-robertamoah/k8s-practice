#!/bin/bash

echo "🛠️  Setting up local development environment with Docker Compose"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if docker-compose is installed
if ! command -v docker-compose &> /dev/null && ! command -v docker &> /dev/null; then
    print_error "Docker and Docker Compose are required but not installed."
    exit 1
fi

# Check if Docker is running
if ! docker info &> /dev/null; then
    print_error "Docker is not running. Please start Docker first."
    exit 1
fi

print_status "Starting all services with Docker Compose..."
docker-compose up --build -d

print_status "Waiting for services to be ready..."
sleep 10

print_status "Checking service status..."
docker-compose ps

print_status "Development environment is ready! 🎉"
echo ""
print_status "Services are running at:"
echo "  🔐 Auth Service:     http://localhost:4200"
echo "  📝 Posts Service:    http://localhost:4000"
echo "  💬 Comments Service: http://localhost:4100"
echo "  🌐 Frontend:         http://localhost:3000"
echo "  🔄 Full App (Nginx): http://localhost:80"
echo ""
print_status "Useful commands:"
echo "  docker-compose logs -f [service]  # View logs"
echo "  docker-compose restart [service] # Restart service"
echo "  docker-compose down              # Stop all services"
echo "  docker-compose up -d             # Start all services"
echo ""
print_warning "To stop all services: docker-compose down"