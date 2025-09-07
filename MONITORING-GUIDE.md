# Production Monitoring and Observability Guide

This guide demonstrates how to set up comprehensive monitoring and observability for the social media microservices application.

## Quick Start

```bash
# Deploy application with full monitoring stack
./deploy-with-monitoring.sh

# Generate load for testing
./generate-load.sh
```

## Monitoring Stack Components

### 1. Prometheus (Metrics Collection)
- **Purpose**: Collects and stores time-series metrics
- **Scrapes**: All service `/metrics` endpoints
- **Access**: `kubectl port-forward -n monitoring svc/monitoring-prometheus 9090:9090`

### 2. Grafana (Metrics Visualization)
- **Purpose**: Visualizes metrics with dashboards
- **Credentials**: admin/admin123
- **Access**: `kubectl port-forward -n monitoring svc/monitoring-grafana 3000:80`

### 3. Elasticsearch (Log Storage)
- **Purpose**: Stores and indexes application logs
- **Access**: `kubectl port-forward -n logging svc/elasticsearch-master 9200:9200`

### 4. Kibana (Log Analysis)
- **Purpose**: Searches and analyzes logs
- **Access**: `kubectl port-forward -n logging svc/kibana-kibana 5601:5601`

### 5. Jaeger (Distributed Tracing)
- **Purpose**: Traces requests across microservices
- **Access**: `kubectl port-forward -n observability svc/jaeger-query 16686:16686`

## Service Instrumentation

### Metrics Collected

Each service exposes metrics at `/metrics`:

```bash
# Check metrics endpoints
curl http://micro.local/api/auth/metrics
curl http://micro.local/api/posts/metrics
curl http://micro.local/api/comments/metrics
```

**Key Metrics:**
- `http_requests_total` - Total HTTP requests by method, route, status
- `http_request_duration_seconds` - Request duration histogram
- `nodejs_*` - Node.js runtime metrics
- `process_*` - Process metrics

### Logging Format

All services use structured JSON logging:

```json
{
  "timestamp": "2024-01-01T12:00:00.000Z",
  "level": "info",
  "message": "Request completed",
  "method": "POST",
  "url": "/api/posts",
  "status": 201,
  "duration": 0.045,
  "traceId": "abc123",
  "service": "posts"
}
```

### Distributed Tracing

Each request gets a unique `traceId` that flows through all services:

```bash
# Trace ID is added to response headers
curl -v http://micro.local/api/posts
# Look for: x-trace-id: abc123-def456-ghi789
```

## Monitoring Dashboards

### Grafana Dashboards

1. **Kubernetes Cluster Overview**
   - Node resource usage
   - Pod status and restarts
   - Network and storage metrics

2. **Application Performance**
   - Request rates per service
   - Error rates and status codes
   - Response time percentiles
   - Database connection pools

3. **Custom Social Media Dashboard**
   - User registration rates
   - Post creation trends
   - Comment activity
   - Authentication success/failure rates

### Key Queries

**Request Rate:**
```promql
sum(rate(http_requests_total[5m])) by (service)
```

**Error Rate:**
```promql
sum(rate(http_requests_total{status=~"5.."}[5m])) by (service)
```

**95th Percentile Response Time:**
```promql
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, service))
```

**Pod Restart Rate:**
```promql
rate(kube_pod_container_status_restarts_total[15m])
```

## Log Analysis with Kibana

### Useful Kibana Queries

**Find all errors:**
```
level:"error"
```

**Trace specific user requests:**
```
user_id:"123" AND timestamp:[now-1h TO now]
```

**Monitor auth service performance:**
```
service:"auth" AND duration:>1000
```

**Database connection issues:**
```
message:"connection" AND level:"error"
```

### Log Patterns to Monitor

1. **Authentication failures**
2. **Database connection errors**
3. **High response times**
4. **Unhandled exceptions**
5. **Rate limiting triggers**

## Distributed Tracing with Jaeger

### Trace Analysis

1. **Service Dependencies**: See how services call each other
2. **Performance Bottlenecks**: Identify slow operations
3. **Error Propagation**: Track how errors spread
4. **Request Flow**: Understand complete user journeys

### Example Trace Flow

```
User Request → Ingress → Auth Service → Database
                    ↓
              Posts Service → Database
                    ↓
            Comments Service → Database
```

## Alerting Rules

### Critical Alerts

1. **High Error Rate**
   ```yaml
   expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
   ```

2. **High Response Time**
   ```yaml
   expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 1
   ```

3. **Pod Crash Looping**
   ```yaml
   expr: rate(kube_pod_container_status_restarts_total[15m]) > 0
   ```

4. **Database Down**
   ```yaml
   expr: up{job="postgres"} == 0
   ```

### Alert Channels

Configure notifications via:
- Slack webhooks
- Email SMTP
- PagerDuty integration
- Microsoft Teams

## Performance Testing

### Load Generation

```bash
# Generate sustained load
./generate-load.sh

# Monitor the impact in Grafana
# Check error rates in Kibana
# View traces in Jaeger
```

### Chaos Engineering

Test system resilience:

```bash
# Kill random pods
kubectl delete pod -l app=auth --force

# Simulate network issues
kubectl apply -f chaos/network-delay.yaml

# Stress test database
kubectl apply -f chaos/db-stress.yaml
```

## Production Checklist

### Monitoring Setup
- [ ] Prometheus collecting metrics from all services
- [ ] Grafana dashboards configured and accessible
- [ ] ELK stack processing logs
- [ ] Jaeger tracing requests
- [ ] Alert rules configured
- [ ] Notification channels set up

### Service Health
- [ ] All services have `/health` endpoints
- [ ] All services have `/metrics` endpoints
- [ ] Structured logging implemented
- [ ] Trace IDs propagated
- [ ] Error handling with proper logging

### Infrastructure
- [ ] Resource limits and requests set
- [ ] Horizontal Pod Autoscaling configured
- [ ] Persistent volumes for data
- [ ] Network policies for security
- [ ] TLS certificates for ingress

## Troubleshooting

### Common Issues

1. **Metrics not appearing in Prometheus**
   ```bash
   kubectl get servicemonitor
   kubectl describe servicemonitor microservices-monitor
   ```

2. **Logs not in Elasticsearch**
   ```bash
   kubectl logs -n logging -l app=filebeat
   kubectl get pods -n logging
   ```

3. **Traces not in Jaeger**
   ```bash
   kubectl logs -n observability -l app=jaeger
   kubectl port-forward -n observability svc/jaeger-collector 14268:14268
   ```

### Debug Commands

```bash
# Check all monitoring components
kubectl get pods --all-namespaces | grep -E "(monitoring|logging|observability)"

# View service metrics directly
kubectl exec -it <pod-name> -- curl localhost:4200/metrics

# Check log output
kubectl logs -f <pod-name> | jq .

# Test trace propagation
curl -H "x-trace-id: test123" http://micro.local/api/posts
```

## Next Steps

1. **Custom Metrics**: Add business-specific metrics (user signups, post engagement)
2. **SLI/SLO Definition**: Define Service Level Indicators and Objectives
3. **Capacity Planning**: Use metrics for resource planning
4. **Security Monitoring**: Add security-focused dashboards
5. **Cost Optimization**: Monitor resource usage for cost control