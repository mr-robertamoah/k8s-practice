#!/bin/bash

echo "🧹 Cleaning up local development environment"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_status "Stopping and removing all containers..."
docker-compose down

print_status "Removing unused Docker images..."
docker image prune -f

print_status "Removing unused volumes..."
docker volume prune -f

print_status "Development environment cleaned up! ✅"
print_warning "Database data has been preserved in Docker volumes."
print_status "To completely remove all data: docker-compose down -v"