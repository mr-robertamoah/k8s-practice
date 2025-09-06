#!/bin/bash

set -e

CLUSTER_NAME="social-app"

echo "🧹 Cleaning up K8s Social Media Application"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

if kind get clusters | grep -q "$CLUSTER_NAME"; then
    print_status "Deleting Kind cluster '$CLUSTER_NAME'..."
    kind delete cluster --name "$CLUSTER_NAME"
    print_status "Cluster deleted successfully! ✅"
else
    print_warning "Cluster '$CLUSTER_NAME' not found."
fi

print_status "Cleanup completed!"
print_warning "Remember to remove '127.0.0.1 micro.local' from your /etc/hosts file if no longer needed."