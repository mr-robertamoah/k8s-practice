# Lesson 05: Kubernetes Intermediate

**Duration:** 8 hours  
**Difficulty:** Intermediate  
**Prerequisites:** Lesson 04 completed

## 🎯 Learning Objectives

- Master persistent storage with PVs and PVCs
- Understand StatefulSets vs Deployments
- Implement ingress for external access
- Configure horizontal pod autoscaling
- Learn deployment strategies and rollbacks

## 📋 Topics Covered

This lesson covers sections 5-8 from the K8S-LEARNING-GUIDE.md:
5. Storage and Persistence
6. Ingress and External Access  
7. Scaling and Autoscaling
8. Deployment Strategies

## 💾 Storage and Persistence

### Understanding the Storage Problem

```bash
# Demonstrate ephemeral storage issue
cat <<EOF > postgres-pod-ephemeral.yaml
apiVersion: v1
kind: Pod
metadata:
  name: postgres-ephemeral
spec:
  containers:
  - name: postgres
    image: postgres:15
    env:
    - name: POSTGRES_PASSWORD
      value: postgres
EOF

kubectl apply -f postgres-pod-ephemeral.yaml
kubectl exec -it postgres-ephemeral -- psql -U postgres -c "CREATE DATABASE testdb;"
kubectl delete pod postgres-ephemeral
kubectl apply -f postgres-pod-ephemeral.yaml
kubectl exec -it postgres-ephemeral -- psql -U postgres -l  # testdb is gone!
```

### PV vs PVC Understanding

```bash
# Create PV (admin task)
cat <<EOF > demo-pv.yaml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: demo-pv
spec:
  capacity:
    storage: 1Gi
  accessModes:
  - ReadWriteOnce
  persistentVolumeReclaimPolicy: Retain
  storageClassName: manual
  hostPath:
    path: /tmp/demo-pv
EOF

kubectl apply -f demo-pv.yaml

# Create PVC (developer task)
cat <<EOF > demo-pvc.yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: demo-pvc
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
  storageClassName: manual
EOF

kubectl apply -f demo-pvc.yaml

# Check binding
kubectl get pv,pvc
```

### StatefulSet vs Deployment

#### Deployment Sharing Same PVC (Problematic)

```bash
# Create shared PVC
cat <<EOF > shared-postgres-pvc.yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: shared-postgres-data
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres-deployment
spec:
  replicas: 2
  selector:
    matchLabels:
      app: postgres-shared
  template:
    metadata:
      labels:
        app: postgres-shared
    spec:
      containers:
      - name: postgres
        image: postgres:15
        env:
        - name: POSTGRES_PASSWORD
          value: postgres
        volumeMounts:
        - name: data
          mountPath: /var/lib/postgresql/data
      volumes:
      - name: data
        persistentVolumeClaim:
          claimName: shared-postgres-data  # SAME PVC for all pods!
EOF

kubectl apply -f shared-postgres-pvc.yaml

# Check pods - only one will start successfully
kubectl get pods -l app=postgres-shared
kubectl logs -l app=postgres-shared
# Error: database files are being used by another process
```

#### StatefulSet with Individual PVCs

```bash
# Examine our StatefulSet's volume claim template
kubectl get statefulset postgres -o yaml | grep -A 10 volumeClaimTemplates

# See individual PVCs created
kubectl get pvc
# postgres-data-postgres-0  # Unique PVC for pod 0

# Scale up and watch new PVCs get created
kubectl scale statefulset postgres --replicas=2
kubectl get pvc -w  # New PVC postgres-data-postgres-1 created
```

### Database Scaling Implications

```bash
# Scale PostgreSQL StatefulSet
kubectl scale statefulset postgres --replicas=3

# Check individual database instances
kubectl exec -it postgres-0 -- psql -U postgres -c "SELECT pg_is_in_recovery();"
kubectl exec -it postgres-1 -- psql -U postgres -c "SELECT pg_is_in_recovery();"

# Each instance has its own data directory
kubectl describe pod postgres-0 | grep -A 5 Volumes
kubectl describe pod postgres-1 | grep -A 5 Volumes
```

## 🌐 Ingress and External Access

### Build and Deploy All Services

```bash
# Build posts service
cd services/posts-service
docker build -t posts-service:1.0 .
kind load docker-image posts-service:1.0 --name social-app
cd ../..

# Deploy posts service
kubectl apply -f k8s/posts-deployment.yaml
kubectl apply -f k8s/posts-service.yaml

# Verify deployment
kubectl get pods -l app=posts
kubectl get svc posts
```

### Test Posts Service with NodePort

```bash
# Expose posts service via NodePort
kubectl expose deployment posts --type=NodePort --port=80 --target-port=4000 --name=posts-nodeport

# Get the NodePort
kubectl get svc posts-nodeport

# Test posts service directly
curl http://localhost:31234/posts  # Replace with actual NodePort
curl http://localhost:31234/health

# Create a test post (requires auth token)
TOKEN=$(curl -s -X POST http://localhost:30200/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' | jq -r '.token')

curl -X POST http://localhost:31234/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Test Post","body":"This is a test post"}'

# Verify post was created
curl http://localhost:31234/posts
```

### Exercise: Build Comments and Frontend Services

```bash
# Your task: Build and deploy comments and frontend services
# Comments service
cd services/comments-service
docker build -t comments-service:1.0 .
kind load docker-image comments-service:1.0 --name social-app
cd ../..
kubectl apply -f k8s/comments-deployment.yaml
kubectl apply -f k8s/comments-service.yaml

# Frontend service
cd services/frontend-service
docker build -t frontend-service:1.0 .
kind load docker-image frontend-service:1.0 --name social-app
cd ../..
kubectl apply -f k8s/frontend-deployment.yaml
kubectl apply -f k8s/frontend-service.yaml

# Verify all services
kubectl get pods
kubectl get svc
```

### Install NGINX Ingress Controller

```bash
# Install NGINX Ingress Controller for Kind
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

# Wait for controller to be ready
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=90s

# Verify installation
kubectl get pods -n ingress-nginx
```

### Path-based Ingress

```bash
# Create path-based ingress
cat <<EOF > social-app-ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: micro-ingress
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - host: micro.local
    http:
      paths:
      - path: /api/auth
        pathType: Prefix
        backend:
          service:
            name: auth
            port:
              number: 80
      - path: /api/posts
        pathType: Prefix
        backend:
          service:
            name: posts
            port:
              number: 80
      - path: /api/comments
        pathType: Prefix
        backend:
          service:
            name: comments
            port:
              number: 80
      - path: /
        pathType: Prefix
        backend:
          service:
            name: frontend
            port:
              number: 80
EOF

kubectl apply -f social-app-ingress.yaml

# Add to /etc/hosts
echo "127.0.0.1 micro.local" | sudo tee -a /etc/hosts

# Test ingress
curl http://micro.local/api/auth/health
curl http://micro.local/api/posts
```

### Host-based Ingress

```bash
# Create host-based ingress
cat <<EOF > host-based-ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: host-based-ingress
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - host: auth.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: auth
            port:
              number: 80
  - host: posts.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: posts
            port:
              number: 80
EOF

kubectl apply -f host-based-ingress.yaml

# Update /etc/hosts
echo "127.0.0.1 auth.micro.local posts.micro.local" | sudo tee -a /etc/hosts

# Test different hosts
curl http://auth.micro.local/health
curl http://posts.micro.local/posts
```

### Ingress Traffic Flow

```bash
# Check service ClusterIPs
kubectl get svc auth posts comments frontend

# Check service endpoints (actual pod IPs)
kubectl get endpoints auth posts comments frontend

# See how ingress maps paths to services
kubectl describe ingress micro-ingress

# Check NGINX configuration
kubectl exec -n ingress-nginx deployment/ingress-nginx-controller -- cat /etc/nginx/nginx.conf | grep -A 5 "location /api/auth"
```

### Advanced Ingress Annotations

```bash
# Create enhanced ingress with annotations
cat <<EOF > enhanced-ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: enhanced-ingress
  annotations:
    # Rewrite URL paths - removes path prefix before forwarding
    nginx.ingress.kubernetes.io/rewrite-target: /
    
    # Enable CORS - allows cross-origin requests
    nginx.ingress.kubernetes.io/enable-cors: "true"
    nginx.ingress.kubernetes.io/cors-allow-origin: "*"
    
    # Rate limiting - prevents abuse
    nginx.ingress.kubernetes.io/rate-limit-rps: "10"
    
    # Custom headers
    nginx.ingress.kubernetes.io/configuration-snippet: |
      add_header X-Custom-Header "Kubernetes Ingress";
spec:
  rules:
  - host: micro.local
    http:
      paths:
      - path: /api/auth
        pathType: Prefix
        backend:
          service:
            name: auth
            port:
              number: 80
EOF

kubectl apply -f enhanced-ingress.yaml

# Test rate limiting
for i in {1..15}; do curl -s http://micro.local/api/auth/health; echo; done

# Check custom headers
curl -I http://micro.local/api/auth/health
```

## 📈 Scaling and Autoscaling

### Install Metrics Server

```bash
# Install metrics server for Kind
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml

# Patch metrics server for Kind (insecure TLS)
kubectl patch deployment metrics-server -n kube-system --type='json' -p='[
  {
    "op": "add",
    "path": "/spec/template/spec/containers/0/args/-",
    "value": "--kubelet-insecure-tls"
  }
]'

# Wait for metrics server to be ready
kubectl wait --for=condition=ready pod -l k8s-app=metrics-server -n kube-system --timeout=60s

# Verify metrics are available
kubectl top nodes
kubectl top pods
```

### Horizontal Pod Autoscaler

```bash
# Create HPA for auth service
cat <<EOF > auth-hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: auth-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: auth
  minReplicas: 2
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
EOF

kubectl apply -f auth-hpa.yaml
kubectl get hpa
kubectl describe hpa auth-hpa
```

### Generate Load and Observe Scaling

```bash
# Terminal 1: Monitor HPA and pods
watch -n 2 'kubectl get hpa,pods -l app=auth'

# Terminal 2: Generate load
kubectl run load-generator --image=busybox --rm -it -- sh
# Inside pod:
while true; do wget -q -O- http://auth/health; done

# Terminal 3: Monitor resource usage
watch -n 2 'kubectl top pods -l app=auth'

# Observe scaling behavior:
# 1. CPU usage increases above 70%
# 2. HPA detects high CPU after ~1-2 minutes
# 3. New pods are created
# 4. Load distributes across more pods
# 5. CPU usage per pod decreases

# Check HPA events
kubectl describe hpa auth-hpa
```

## 🚀 Deployment Strategies

### Recreate Strategy (Not Recommended)

```bash
# Create deployment with recreate strategy
cat <<EOF > auth-deployment-recreate.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-recreate
spec:
  replicas: 3
  strategy:
    type: Recreate  # Terminates all pods before creating new ones
  selector:
    matchLabels:
      app: auth-recreate
  template:
    metadata:
      labels:
        app: auth-recreate
    spec:
      containers:
      - name: auth
        image: auth-service:1.0
        ports:
        - containerPort: 4200
EOF

kubectl apply -f auth-deployment-recreate.yaml

# Create service for testing
kubectl expose deployment auth-recreate --port=80 --target-port=4200

# Terminal 1: Monitor availability
while true; do 
  curl -s http://auth-recreate/health && echo " - Available" || echo " - UNAVAILABLE"
  sleep 1
done

# Terminal 2: Perform update
kubectl set image deployment/auth-recreate auth=auth-service:2.0

# Terminal 3: Watch pod lifecycle
kubectl get pods -l app=auth-recreate -w

# Observe downtime during update
```

### Rolling Updates (Recommended)

```bash
# Create deployment with rolling update strategy
cat <<EOF > auth-deployment-rolling.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-rolling
spec:
  replicas: 4
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 1    # Max pods that can be unavailable
      maxSurge: 1         # Max extra pods during update
  selector:
    matchLabels:
      app: auth-rolling
  template:
    metadata:
      labels:
        app: auth-rolling
    spec:
      containers:
      - name: auth
        image: auth-service:1.0
        ports:
        - containerPort: 4200
        readinessProbe:
          httpGet:
            path: /health
            port: 4200
          initialDelaySeconds: 5
          periodSeconds: 5
EOF

kubectl apply -f auth-deployment-rolling.yaml

# Build new version
cd services/auth-service
# Make a small change (add console.log)
docker build -t auth-service:2.0 .
kind load docker-image auth-service:2.0 --name social-app
cd ../..

# Perform rolling update
kubectl set image deployment/auth-rolling auth=auth-service:2.0
kubectl rollout status deployment/auth-rolling

# Watch the rolling update process
kubectl get pods -l app=auth-rolling -w
```

### Rollbacks and Revision Management

```bash
# Initial deployment with change-cause
kubectl apply -f k8s/auth-deployment.yaml
kubectl annotate deployment auth kubernetes.io/change-cause="Initial deployment with auth-service:1.0"

# First update
kubectl set image deployment/auth auth=auth-service:2.0
kubectl annotate deployment auth kubernetes.io/change-cause="Updated to auth-service:2.0 with bug fixes"

# Second update
kubectl set image deployment/auth auth=auth-service:3.0
kubectl annotate deployment auth kubernetes.io/change-cause="Updated to auth-service:3.0 with new features"

# View complete rollout history
kubectl rollout history deployment/auth

# View specific revision details
kubectl rollout history deployment/auth --revision=2

# Rollback to previous version
kubectl rollout undo deployment/auth
kubectl rollout history deployment/auth

# Rollback to specific revision
kubectl rollout undo deployment/auth --to-revision=1

# Check current revision
kubectl get deployment auth -o jsonpath='{.metadata.generation}'
```

## ✅ Hands-on Exercises

### Exercise 1: Complete Application Deployment

```bash
# Deploy all services with proper storage
kubectl apply -f k8s/

# Verify all components
kubectl get pods,svc,pvc,ingress

# Test complete workflow
TOKEN=$(curl -s -X POST http://micro.local/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' | jq -r '.token')

# Create post
curl -X POST http://micro.local/api/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"K8s Post","body":"Posted from Kubernetes!"}'

# Get posts
curl http://micro.local/api/posts | jq

# Add comment
POST_ID=$(curl -s http://micro.local/api/posts | jq -r '.[0].id')
curl -X POST http://micro.local/api/comments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"text\":\"Great K8s demo!\",\"postId\":$POST_ID}"

# Get comments
curl "http://micro.local/api/comments?postId=$POST_ID" | jq
```

### Exercise 2: Test Scaling and Updates

```bash
# Scale services
kubectl scale deployment auth --replicas=5
kubectl scale deployment posts --replicas=3

# Perform rolling update
kubectl set image deployment/posts posts=posts-service:2.0

# Monitor update
kubectl rollout status deployment/posts

# Test during update
while true; do curl -s http://micro.local/api/posts/health; sleep 1; done
```

## ✅ Verification Checklist

- [ ] Understand PV vs PVC concepts
- [ ] Deployed StatefulSets with persistent storage
- [ ] Configured ingress for external access
- [ ] Implemented horizontal pod autoscaling
- [ ] Tested different deployment strategies
- [ ] Performed rollbacks successfully
- [ ] All services deployed and accessible via ingress
- [ ] Load testing and scaling verified

## 🎯 Key Takeaways

1. **Storage Management:**
   - PVs are cluster resources, PVCs are requests
   - StatefulSets provide stable storage per pod
   - Deployments should use shared storage carefully

2. **External Access:**
   - Ingress provides HTTP/HTTPS routing
   - Path-based vs host-based routing options
   - Annotations control ingress behavior

3. **Scaling:**
   - HPA automatically scales based on metrics
   - Metrics server required for resource-based scaling
   - Proper resource requests/limits essential

4. **Deployment Strategies:**
   - Rolling updates provide zero-downtime deployments
   - Recreate strategy causes downtime but simpler
   - Rollbacks provide safety net for bad deployments

## ➡️ Next Steps

You've mastered intermediate Kubernetes concepts! Continue to advanced topics:

```bash
cd ../06-kubernetes-advanced
cat README.md
```

**Lesson 06: Kubernetes Advanced** will cover security, monitoring, and production best practices.