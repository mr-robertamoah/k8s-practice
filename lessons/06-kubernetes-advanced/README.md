# Lesson 06: Kubernetes Advanced

**Duration:** 6 hours  
**Difficulty:** Advanced  
**Prerequisites:** Lesson 05 completed

## 🎯 Learning Objectives

- Implement security with RBAC and network policies
- Set up comprehensive monitoring and observability
- Apply production best practices
- Master troubleshooting techniques
- Understand Helm package management

## 📋 Topics Covered

This lesson covers sections 9-13 from the K8S-LEARNING-GUIDE.md:
9. Essential kubectl Commands
10. Troubleshooting and Monitoring
11. Helm - Kubernetes Package Manager
12. Production Deployment with Monitoring
13. Access Control and Security

## 🔐 Access Control and Security

### Service Accounts and RBAC

```bash
# Create service accounts with different permissions
kubectl create serviceaccount app-reader -n default
kubectl create serviceaccount app-writer -n default
kubectl create serviceaccount app-admin -n default

# Create roles
cat <<EOF > rbac-roles.yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: pod-reader
rules:
- apiGroups: [""]
  resources: ["pods"]
  verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: pod-writer
rules:
- apiGroups: [""]
  resources: ["pods", "services"]
  verbs: ["get", "list", "create", "update", "patch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: pod-admin
rules:
- apiGroups: ["*"]
  resources: ["*"]
  verbs: ["*"]
EOF

kubectl apply -f rbac-roles.yaml

# Bind roles to service accounts
kubectl create rolebinding app-reader-binding \
  --role=pod-reader \
  --serviceaccount=default:app-reader

kubectl create rolebinding app-writer-binding \
  --role=pod-writer \
  --serviceaccount=default:app-writer

kubectl create rolebinding app-admin-binding \
  --role=pod-admin \
  --serviceaccount=default:app-admin
```

### Test Access Control

```bash
# Get service account tokens
READER_TOKEN=$(kubectl create token app-reader)
WRITER_TOKEN=$(kubectl create token app-writer)
ADMIN_TOKEN=$(kubectl create token app-admin)

# Test reader permissions
kubectl --token=$READER_TOKEN get pods  # Should work
kubectl --token=$READER_TOKEN delete pod auth-xxx 2>/dev/null || echo "Access denied (expected)"

# Test writer permissions
kubectl --token=$WRITER_TOKEN get pods  # Should work
kubectl --token=$WRITER_TOKEN create deployment test --image=nginx --dry-run=client -o yaml >/dev/null 2>&1 || echo "Deployment creation denied (expected)"

# Test admin permissions
kubectl --token=$ADMIN_TOKEN get pods  # Should work
kubectl --token=$ADMIN_TOKEN get secrets  # Should work
```

### Network Policies

```bash
# Install Calico for network policy support
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.26.1/manifests/calico.yaml

# Wait for Calico to be ready
kubectl wait --for=condition=ready pod -l k8s-app=calico-node -n kube-system --timeout=300s

# Create network policy to isolate database
cat <<EOF > postgres-network-policy.yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: postgres-isolation
spec:
  podSelector:
    matchLabels:
      app: postgres
  policyTypes:
  - Ingress
  ingress:
  - from:
    - podSelector:
        matchLabels:
          app: auth
    - podSelector:
        matchLabels:
          app: posts
    - podSelector:
        matchLabels:
          app: comments
    ports:
    - protocol: TCP
      port: 5432
EOF

kubectl apply -f postgres-network-policy.yaml

# Test network isolation
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod: nc -zv postgres.default.svc.cluster.local 5432
# Should fail (no matching labels)
```

### Pod Security Standards

```bash
# Apply pod security standards to default namespace
kubectl label namespace default pod-security.kubernetes.io/enforce=restricted
kubectl label namespace default pod-security.kubernetes.io/audit=restricted
kubectl label namespace default pod-security.kubernetes.io/warn=restricted

# Try to create privileged pod (should fail)
cat <<EOF > privileged-pod.yaml
apiVersion: v1
kind: Pod
metadata:
  name: privileged-pod
spec:
  containers:
  - name: test
    image: nginx
    securityContext:
      privileged: true
EOF

kubectl apply -f privileged-pod.yaml  # Should be rejected
```

## 📦 Helm Package Manager

### Install Helm

```bash
# Install Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Verify installation
helm version

# Add popular repositories
helm repo add stable https://charts.helm.sh/stable
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
```

### Basic Helm Operations

```bash
# Search for charts
helm search repo postgres
helm search repo prometheus

# Install a chart
helm install my-redis bitnami/redis --set auth.enabled=false

# List releases
helm list

# Get release info
helm status my-redis

# Upgrade release
helm upgrade my-redis bitnami/redis --set auth.enabled=true

# Uninstall release
helm uninstall my-redis
```

## 📊 Monitoring and Observability

### Install Prometheus and Grafana

```bash
# Create monitoring namespace
kubectl create namespace monitoring

# Install Prometheus stack
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --set grafana.adminPassword=admin123 \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.podMonitorSelectorNilUsesHelmValues=false

# Wait for deployment
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=300s

# Check all monitoring components
kubectl get pods -n monitoring
```

### Access Monitoring Services

```bash
# Port forward to Grafana
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring &

# Port forward to Prometheus
kubectl port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 -n monitoring &

echo "Grafana: http://localhost:3000 (admin/admin123)"
echo "Prometheus: http://localhost:9090"
```

### Create Service Monitors

```bash
# Create service monitor for application services
cat <<EOF > app-service-monitors.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: auth-monitor
  namespace: monitoring
  labels:
    app: auth
spec:
  selector:
    matchLabels:
      app: auth
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
  namespaceSelector:
    matchNames:
    - default
---
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: posts-monitor
  namespace: monitoring
spec:
  selector:
    matchLabels:
      app: posts
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
  namespaceSelector:
    matchNames:
    - default
EOF

kubectl apply -f app-service-monitors.yaml
```

### Simulate Alert Conditions

```bash
# Create CPU stress deployment
cat <<EOF > cpu-stress.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cpu-stress
spec:
  replicas: 1
  selector:
    matchLabels:
      app: cpu-stress
  template:
    metadata:
      labels:
        app: cpu-stress
    spec:
      containers:
      - name: stress
        image: progrium/stress
        args: ["--cpu", "2", "--timeout", "300s"]
        resources:
          requests:
            cpu: 100m
          limits:
            cpu: 200m
EOF

kubectl apply -f cpu-stress.yaml

# Monitor alert in Prometheus
echo "Check http://localhost:9090/alerts for HighCPUUsage alert"
```

### Ingress for Monitoring Services

```bash
# Create ingress for monitoring services
cat <<EOF > monitoring-ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: monitoring-ingress
  namespace: monitoring
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - host: grafana.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: monitoring-grafana
            port:
              number: 80
  - host: prometheus.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: monitoring-kube-prometheus-prometheus
            port:
              number: 9090
EOF

kubectl apply -f monitoring-ingress.yaml

# Update /etc/hosts
echo "127.0.0.1 grafana.micro.local prometheus.micro.local" | sudo tee -a /etc/hosts

# Access services via ingress
echo "Grafana: http://grafana.micro.local (admin/admin123)"
echo "Prometheus: http://prometheus.micro.local"
```

## 🧪 End-to-End Application Testing

### Complete Application Workflow

```bash
# Ensure all services are running
kubectl get pods

# Test complete user journey
echo "=== Testing Complete Application Workflow ==="

# 1. Register new user
echo "1. Registering user..."
curl -X POST http://micro.local/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "email": "alice@example.com",
    "password": "password123"
  }'

# 2. Login user
echo -e "\n2. Logging in..."
TOKEN=$(curl -s -X POST http://micro.local/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "password": "password123"
  }' | jq -r '.token')

echo "Token: $TOKEN"

# 3. Create multiple posts
echo -e "\n3. Creating posts..."
for i in {1..3}; do
  curl -X POST http://micro.local/api/posts \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d "{
      \"title\": \"Post $i\",
      \"body\": \"This is the content of post $i\"
    }"
  sleep 1
done

# 4. Get all posts
echo -e "\n4. Getting posts..."
curl http://micro.local/api/posts | jq

# 5. Add comments
echo -e "\n5. Adding comments..."
POST_ID=$(curl -s http://micro.local/api/posts | jq -r '.[0].id')
for i in {1..2}; do
  curl -X POST http://micro.local/api/comments \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d "{
      \"text\": \"Comment $i on post\",
      \"postId\": $POST_ID
    }"
  sleep 1
done

# 6. Get comments
echo -e "\n6. Getting comments..."
curl "http://micro.local/api/comments?postId=$POST_ID" | jq
```

### Observability Validation

```bash
# Generate load for monitoring
echo "=== Generating Load for Monitoring ==="

# Generate realistic load
for i in {1..50}; do
  curl -s http://micro.local/api/posts > /dev/null
  curl -s http://micro.local/api/auth/health > /dev/null
  curl -s "http://micro.local/api/comments?postId=1" > /dev/null
  sleep 0.5
done &

echo "Load generation started. Check monitoring dashboards:"
echo "- Grafana: http://grafana.micro.local"
echo "- Prometheus: http://prometheus.micro.local"
```

## 🔧 Advanced Troubleshooting

### Resource Management

```bash
# Create resource quota
cat <<EOF > resource-quota.yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: default-quota
spec:
  hard:
    requests.cpu: "2"
    requests.memory: 4Gi
    limits.cpu: "4"
    limits.memory: 8Gi
    pods: "10"
    services: "5"
    persistentvolumeclaims: "3"
EOF

kubectl apply -f resource-quota.yaml

# Check resource usage
kubectl describe quota default-quota
kubectl top nodes
kubectl top pods
```

### Debug Network Issues

```bash
# Create debug pod with network tools
kubectl run debug-pod --image=nicolaka/netshoot --rm -it -- bash
# Inside pod:
# nslookup auth.default.svc.cluster.local
# curl -v http://auth/health
# traceroute auth.default.svc.cluster.local
# exit
```

### Performance Analysis

```bash
# Check resource usage patterns
kubectl top pods --sort-by=cpu
kubectl top pods --sort-by=memory

# Analyze pod resource requests vs usage
kubectl describe nodes | grep -A 5 "Allocated resources"

# Check for resource constraints
kubectl get events --field-selector type=Warning
```

## 🧹 Production Best Practices

### Health Checks

```bash
# Add comprehensive health checks to deployments
cat <<EOF > auth-deployment-production.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-production
spec:
  replicas: 3
  selector:
    matchLabels:
      app: auth-production
  template:
    metadata:
      labels:
        app: auth-production
    spec:
      containers:
      - name: auth
        image: auth-service:1.0
        ports:
        - containerPort: 4200
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
        livenessProbe:
          httpGet:
            path: /health
            port: 4200
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /health
            port: 4200
          initialDelaySeconds: 5
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        env:
        - name: DB_HOST
          value: postgres
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: jwt-secret
              key: secret
EOF

kubectl apply -f auth-deployment-production.yaml
```

### Security Hardening

```bash
# Create security context for pods
cat <<EOF > secure-pod.yaml
apiVersion: v1
kind: Pod
metadata:
  name: secure-pod
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 1000
    fsGroup: 2000
  containers:
  - name: app
    image: nginx
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop:
        - ALL
    volumeMounts:
    - name: tmp
      mountPath: /tmp
    - name: var-cache
      mountPath: /var/cache/nginx
    - name: var-run
      mountPath: /var/run
  volumes:
  - name: tmp
    emptyDir: {}
  - name: var-cache
    emptyDir: {}
  - name: var-run
    emptyDir: {}
EOF

kubectl apply -f secure-pod.yaml
```

## ✅ Hands-on Exercises

### Exercise 1: Complete Security Implementation

```bash
# 1. Implement RBAC for all services
# 2. Create network policies for service isolation
# 3. Apply pod security standards
# 4. Test access controls

# Create namespace with security policies
kubectl create namespace secure-app
kubectl label namespace secure-app pod-security.kubernetes.io/enforce=restricted

# Deploy application in secure namespace
kubectl apply -f k8s/ -n secure-app

# Test security policies
kubectl auth can-i create pods --as=system:serviceaccount:secure-app:app-reader -n secure-app
```

### Exercise 2: Monitoring and Alerting

```bash
# 1. Set up comprehensive monitoring
# 2. Create custom dashboards
# 3. Configure alerting rules
# 4. Test alert conditions

# Create custom alert rules
cat <<EOF > custom-alerts.yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: app-alerts
  namespace: monitoring
spec:
  groups:
  - name: app.rules
    rules:
    - alert: HighErrorRate
      expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
      for: 5m
      labels:
        severity: warning
      annotations:
        summary: High error rate detected
EOF

kubectl apply -f custom-alerts.yaml
```

## ✅ Verification Checklist

- [ ] RBAC implemented and tested
- [ ] Network policies configured
- [ ] Pod security standards applied
- [ ] Helm charts deployed successfully
- [ ] Monitoring stack operational
- [ ] Custom metrics and alerts configured
- [ ] End-to-end application testing completed
- [ ] Security best practices implemented
- [ ] Troubleshooting skills demonstrated

## 🎯 Key Takeaways

1. **Security:**
   - RBAC provides fine-grained access control
   - Network policies isolate pod communication
   - Pod security standards prevent privilege escalation
   - Security contexts harden container runtime

2. **Monitoring:**
   - Prometheus collects metrics from applications
   - Grafana provides visualization and dashboards
   - Service monitors configure metric collection
   - Alerting enables proactive issue detection

3. **Production Readiness:**
   - Health checks ensure application reliability
   - Resource limits prevent resource exhaustion
   - Helm simplifies application packaging
   - Proper troubleshooting skills are essential

4. **Best Practices:**
   - Always implement security from the start
   - Monitor everything that matters
   - Use Infrastructure as Code (Helm charts)
   - Plan for failure and recovery scenarios

## 📚 Additional Resources

- [Kubernetes Security Best Practices](https://kubernetes.io/docs/concepts/security/)
- [Prometheus Monitoring](https://prometheus.io/docs/)
- [Helm Documentation](https://helm.sh/docs/)
- [RBAC Authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/)

## ➡️ Next Steps

Congratulations! You've mastered Kubernetes fundamentals through advanced concepts. Now you're ready for production deployments:

**Choose your deployment path:**

```bash
# Option 1: Self-managed cluster on EC2
cd ../07-ec2-deployment
cat README.md

# Option 2: Managed cluster with EKS
cd ../08-eks-deployment
cat README.md
```

Both lessons will teach you how to deploy production-ready Kubernetes clusters on AWS using Infrastructure as Code.