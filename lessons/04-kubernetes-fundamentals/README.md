# Lesson 04: Kubernetes Fundamentals

**Duration:** 6 hours  
**Difficulty:** Intermediate  
**Prerequisites:** Lesson 03 completed

## 🎯 Learning Objectives

- Set up a local Kubernetes cluster with Kind
- Understand Kubernetes architecture and components
- Deploy your first pods and services
- Learn container to pod evolution
- Master basic kubectl commands
- Implement service discovery and networking

## 📋 Topics Covered

This lesson covers sections 1-4 from the K8S-LEARNING-GUIDE.md:
1. Kubernetes Architecture Overview
2. Container to Pod Evolution  
3. Pod Management Evolution
4. Service Discovery and Networking

## 🛠️ Setup: Kind Cluster

### Step 1: Install Kind

```bash
# Install Kind
curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.20.0/kind-linux-amd64
chmod +x ./kind
sudo mv ./kind /usr/local/bin/kind

# Verify installation
kind version
```

### Step 2: Install kubectl

```bash
# Install kubectl
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
chmod +x kubectl
sudo mv kubectl /usr/local/bin/kubectl

# Verify installation
kubectl version --client
```

### Step 3: Create Kubernetes Cluster

```bash
# Navigate to project directory
cd ~/k8s-practice

# Create Kind cluster with ingress support
kind create cluster --config kind-config-with-ingress.yaml --name social-app

# Verify cluster
kubectl cluster-info
kubectl get nodes
```

## 🏗️ Architecture Deep Dive

### Understanding Cluster Components

```bash
# Examine cluster nodes
kubectl get nodes -o wide
kubectl describe node social-app-control-plane

# See all system pods
kubectl get pods -n kube-system -o wide

# Control plane components (only on control-plane node)
kubectl get pods -n kube-system -o wide | grep control-plane
```

### Control Plane Components

```bash
# API Server
kubectl get pod -n kube-system -l component=kube-apiserver
kubectl describe pod -n kube-system kube-apiserver-social-app-control-plane

# etcd (cluster database)
kubectl get pod -n kube-system -l component=etcd
kubectl describe pod -n kube-system etcd-social-app-control-plane

# Scheduler
kubectl get pod -n kube-system -l component=kube-scheduler

# Controller Manager
kubectl get pod -n kube-system -l component=kube-controller-manager
```

### Worker Node Components

```bash
# kubelet (runs on all nodes)
kubectl describe node social-app-control-plane | grep -A 10 "System Info"

# kube-proxy (DaemonSet - runs on ALL nodes)
kubectl get pods -n kube-system -l k8s-app=kube-proxy -o wide
kubectl describe daemonset -n kube-system kube-proxy
```

## 🧪 Hands-on: From Containers to Pods

### Exercise 1: Build and Load Images

```bash
# Build auth service image
cd services/auth-service
docker build -t auth-service:1.0 .

# Load image into Kind cluster
kind load docker-image auth-service:1.0 --name social-app

# Verify image is available
docker exec -it social-app-control-plane crictl images | grep auth-service

# Return to project root
cd ../..
```

### Exercise 2: Deploy PostgreSQL First

```bash
# Deploy PostgreSQL (required dependency)
kubectl apply -f k8s/postgres-secrets.yaml
kubectl apply -f k8s/jwt-secret.yaml
kubectl apply -f k8s/postgres-service.yaml 
kubectl apply -f k8s/postgres-statefulset.yaml

# Wait for PostgreSQL to be ready
kubectl wait --for=condition=ready pod postgres-0 --timeout=120s

# Initialize database
kubectl apply -f k8s/postgres-init-job.yaml
kubectl wait --for=condition=complete job/postgres-init --timeout=60s

# Verify PostgreSQL
kubectl get pods
kubectl logs postgres-0
```

### Exercise 3: Your First Pod

```bash
# Create a simple pod manifest
kubectl run auth-pod --image=auth-service:1.0 --port=4200 --dry-run=client -o yaml > auth-pod.yaml

# Edit the pod to add environment variables
cat <<EOF > auth-pod.yaml
apiVersion: v1
kind: Pod
metadata:
  name: auth-pod
spec:
  containers:
  - name: auth
    image: auth-service:1.0
    ports:
    - containerPort: 4200
    env:
    - name: DB_HOST
      value: "postgres"
    - name: DB_PASSWORD
      value: "postgres"
    - name: JWT_SECRET
      value: "your-secret-key"
EOF

# Apply and examine the pod
kubectl apply -f auth-pod.yaml
kubectl get pods
kubectl describe pod auth-pod
kubectl logs auth-pod
```

### Exercise 4: Pod Networking and Access

```bash
# Port forward to access pod directly
kubectl port-forward auth-pod 4200:4200 &

# Test health endpoint
curl http://localhost:4200/health

# Register a new user
curl -X POST http://localhost:4200/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "password123"
  }'

# Login user
curl -X POST http://localhost:4200/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "password": "password123"
  }'

# Stop port forwarding
kill %1
```

### Exercise 5: Pod Limitations

```bash
# Delete pod - it's gone forever
kubectl delete pod auth-pod
kubectl get pods  # Empty

# This demonstrates why we need higher-level controllers
```

## 🔄 Pod Management Evolution

### ReplicaSet vs Deployment

```bash
# Create ReplicaSet
cat <<EOF > auth-rs.yaml
apiVersion: apps/v1
kind: ReplicaSet
metadata:
  name: auth-rs
spec:
  replicas: 3
  selector:
    matchLabels:
      app: auth
      version: v1
  template:
    metadata:
      labels:
        app: auth
        version: v1
    spec:
      containers:
      - name: auth
        image: auth-service:1.0
        ports:
        - containerPort: 4200
        env:
        - name: DB_HOST
          value: "postgres"
        - name: DB_PASSWORD
          value: "postgres"
        - name: JWT_SECRET
          value: "your-secret-key"
EOF

# Apply ReplicaSet
kubectl apply -f auth-rs.yaml
kubectl get rs
kubectl describe rs auth-rs
kubectl get pods -l app=auth,version=v1
```

### Demonstrate Self-healing

```bash
# Delete a pod and watch it get recreated
POD_NAME=$(kubectl get pods -l app=auth,version=v1 -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod $POD_NAME
kubectl get pods -l app=auth,version=v1 -w
# Press Ctrl+C to stop watching
```

### Deployment for Updates

```bash
# Use existing deployment
kubectl apply -f k8s/auth-deployment.yaml
kubectl get deployments
kubectl get rs
kubectl get pods

# Show deployment hierarchy
kubectl describe deployment auth
# Deployment -> ReplicaSet -> Pods
```

## 🌐 Service Discovery and Networking

### The Service Problem

```bash
# Get pod IPs (they change!)
kubectl get pods -o wide
kubectl delete pod $(kubectl get pods -l app=auth -o jsonpath='{.items[0].metadata.name}')
kubectl get pods -o wide  # IP changed!
```

### Service Types

#### ClusterIP Service

```bash
# Apply auth service
kubectl apply -f k8s/auth-service.yaml
kubectl get svc auth
kubectl describe svc auth

# Test internal connectivity
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod:
# nslookup auth
# wget -qO- http://auth/health
# exit
```

#### NodePort Service

```bash
# Create NodePort service
cat <<EOF > auth-nodeport.yaml
apiVersion: v1
kind: Service
metadata:
  name: auth-nodeport
spec:
  type: NodePort
  ports:
  - port: 80
    targetPort: 4200
    nodePort: 30200
  selector:
    app: auth
EOF

kubectl apply -f auth-nodeport.yaml
kubectl get svc auth-nodeport

# Access via NodePort
curl http://localhost:30200/health
```

#### ExternalName Service

```bash
# Create external service example
cat <<EOF > external-db.yaml
apiVersion: v1
kind: Service
metadata:
  name: external-database
spec:
  type: ExternalName
  externalName: db.example.com
  ports:
  - port: 5432
EOF

kubectl apply -f external-db.yaml

# Test external name resolution
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod:
# nslookup external-database
# exit
```

## 🧪 Hands-on: Complete Service Deployment

### Exercise 6: Deploy All Services

```bash
# Build and load all images
for service in posts comments frontend; do
  cd services/${service}-service
  docker build -t ${service}-service:1.0 .
  kind load docker-image ${service}-service:1.0 --name social-app
  cd ../..
done

# Deploy all services
kubectl apply -f k8s/posts-deployment.yaml
kubectl apply -f k8s/posts-service.yaml
kubectl apply -f k8s/comments-deployment.yaml
kubectl apply -f k8s/comments-service.yaml
kubectl apply -f k8s/frontend-deployment.yaml
kubectl apply -f k8s/frontend-service.yaml

# Verify all deployments
kubectl get pods
kubectl get svc
```

### Exercise 7: Test Service Discovery

```bash
# Test internal service communication
kubectl run debug-pod --image=curlimages/curl --rm -it -- sh
# Inside pod:
# curl http://auth/health
# curl http://posts/health
# curl http://comments/health
# exit

# Check service endpoints
kubectl get endpoints auth posts comments frontend
```

## 📊 Essential kubectl Commands

### Resource Management

```bash
# Get resources
kubectl get pods
kubectl get pods -o wide
kubectl get pods -l app=auth
kubectl get all

# Describe resources
kubectl describe pod <pod-name>
kubectl describe deployment auth
kubectl describe service auth

# Delete resources
kubectl delete pod <pod-name>
kubectl delete deployment auth
kubectl delete -f auth-deployment.yaml
```

### Debugging Commands

```bash
# Logs
kubectl logs <pod-name>
kubectl logs -f <pod-name>  # Follow logs
kubectl logs <pod-name> -c <container-name>  # Multi-container pods

# Execute commands
kubectl exec -it <pod-name> -- bash
kubectl exec <pod-name> -- env

# Port forwarding
kubectl port-forward pod/<pod-name> 8080:80
kubectl port-forward service/auth 4200:80
```

### Cluster Information

```bash
# Cluster info
kubectl cluster-info
kubectl get nodes
kubectl get namespaces

# Events
kubectl get events
kubectl get events --sort-by=.metadata.creationTimestamp

# Resource usage (requires metrics server)
kubectl top nodes
kubectl top pods
```

## 🔧 Troubleshooting Common Issues

### Pod Not Starting

```bash
# Check pod status
kubectl get pods
kubectl describe pod <pod-name>
kubectl logs <pod-name>

# Common issues:
# - Image not found (check image name)
# - Resource limits (check node resources)
# - Configuration errors (check env vars)
```

### Service Not Accessible

```bash
# Check service and endpoints
kubectl get svc
kubectl describe svc <service-name>
kubectl get endpoints <service-name>

# Test connectivity
kubectl run test-pod --image=busybox --rm -it -- sh
# nslookup <service-name>
# wget -qO- http://<service-name>:<port>/health
```

### Image Pull Issues

```bash
# Check if image exists in Kind
docker exec -it social-app-control-plane crictl images | grep <image-name>

# If not found, load image
kind load docker-image <image-name>:tag --name social-app
```

## ✅ Verification Checklist

- [ ] Kind cluster created and running
- [ ] kubectl configured and working
- [ ] Understand control plane vs worker components
- [ ] Created and managed pods successfully
- [ ] Deployed ReplicaSets and Deployments
- [ ] Implemented service discovery
- [ ] Tested different service types
- [ ] All microservices deployed and communicating
- [ ] Comfortable with kubectl commands

## 🎯 Key Takeaways

1. **Kubernetes Architecture:**
   - Control plane manages cluster state
   - Worker nodes run application workloads
   - Components work together for orchestration

2. **Pod Evolution:**
   - Pods are the smallest deployable units
   - ReplicaSets provide replication and self-healing
   - Deployments add update capabilities

3. **Service Discovery:**
   - Services provide stable network endpoints
   - Different service types for different use cases
   - DNS-based service discovery within cluster

4. **kubectl Mastery:**
   - Essential tool for Kubernetes interaction
   - Debugging and troubleshooting capabilities
   - Resource management and monitoring

## 📚 Additional Resources

- [Kubernetes Concepts](https://kubernetes.io/docs/concepts/)
- [kubectl Cheat Sheet](https://kubernetes.io/docs/reference/kubectl/cheatsheet/)
- [Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

## ➡️ Next Steps

You've mastered Kubernetes fundamentals! Continue to intermediate concepts:

```bash
cd ../05-kubernetes-intermediate
cat README.md
```

**Lesson 05: Kubernetes Intermediate** will cover storage, StatefulSets, ingress, and scaling.