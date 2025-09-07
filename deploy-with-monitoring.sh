#!/bin/bash

set -e

echo "🚀 Deploying K8s Social Media Application with Full Monitoring Stack"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

CLUSTER_NAME="social-app"

# Check if helm is installed
if ! command -v helm &> /dev/null; then
    print_warning "Helm is not installed. Installing Helm..."
    curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
fi

# Deploy base application
print_status "Deploying base application..."
./deploy.sh

# Wait for base application to be ready
print_status "Waiting for base application to be ready..."
kubectl wait --for=condition=ready pod --all --timeout=300s

# Install Prometheus and Grafana
print_status "Installing Prometheus and Grafana..."
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --create-namespace \
  --set grafana.adminPassword=admin123 \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false

# Install ELK Stack
print_status "Installing ELK Stack..."
helm repo add elastic https://helm.elastic.co
helm repo update

# Install Elasticsearch
helm install elasticsearch elastic/elasticsearch \
  --namespace logging \
  --create-namespace \
  --set replicas=1 \
  --set minimumMasterNodes=1 \
  --set resources.requests.memory=1Gi \
  --set resources.limits.memory=2Gi

# Install Kibana
helm install kibana elastic/kibana \
  --namespace logging \
  --set service.type=NodePort \
  --set service.nodePort=30601

# Install Filebeat
helm install filebeat elastic/filebeat \
  --namespace logging

# Install Jaeger
print_status "Installing Jaeger..."
kubectl create namespace observability --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f https://github.com/jaegertracing/jaeger-operator/releases/download/v1.51.0/jaeger-operator.yaml -n observability

# Wait for Jaeger operator
kubectl wait --for=condition=ready pod -l name=jaeger-operator -n observability --timeout=120s

# Deploy Jaeger instance
kubectl apply -f k8s-monitoring/jaeger.yaml

# Apply monitoring configurations
print_status "Applying monitoring configurations..."
kubectl apply -f k8s-monitoring/

# Wait for monitoring stack
print_status "Waiting for monitoring stack to be ready..."
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=prometheus -n monitoring --timeout=300s
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=300s

print_status "Deployment completed! 🎉"
echo ""
print_status "Access URLs:"
echo "  📊 Application: http://micro.local"
echo "  📈 Grafana: kubectl port-forward -n monitoring svc/monitoring-grafana 3000:80"
echo "  🔍 Kibana: kubectl port-forward -n logging svc/kibana-kibana 5601:5601"
echo "  🔗 Jaeger: kubectl port-forward -n observability svc/jaeger-query 16686:16686"
echo ""
print_status "Default credentials:"
echo "  Grafana: admin/admin123"
echo "  Kibana: elastic/changeme"
echo ""
print_warning "Don't forget to add '127.0.0.1 micro.local' to /etc/hosts"