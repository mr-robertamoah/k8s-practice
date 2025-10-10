# Kubernetes Learning Guide with Social Media Microservices

> **💡 Tip:** When viewing this guide in a markdown renderer that supports JavaScript, all code blocks will have copy buttons for easy command execution.

This guide uses our social media microservices project to demonstrate Kubernetes concepts progressively, from basic architecture to advanced deployment patterns.

## Table of Contents

1. [Kubernetes Architecture Overview](#1-kubernetes-architecture-overview)
2. [Container to Pod Evolution](#2-container-to-pod-evolution)
3. [Pod Management Evolution](#3-pod-management-evolution)
4. [Service Discovery and Networking](#4-service-discovery-and-networking)
5. [Storage and Persistence](#5-storage-and-persistence)
6. [Ingress and External Access](#6-ingress-and-external-access)
7. [Scaling and Autoscaling](#7-scaling-and-autoscaling)
8. [Deployment Strategies](#8-deployment-strategies)
9. [Essential kubectl Commands](#9-essential-kubectl-commands)
10. [Troubleshooting and Monitoring](#10-troubleshooting-and-monitoring)

---

## 1. Kubernetes Architecture Overview

### 1.1 Control Plane vs Worker Nodes

**Setup our Kind cluster to explore:**
```bash
# Create Kind cluster with ingress support
kind create cluster --config kind-config-with-ingress.yaml --name social-app
```

**Examine cluster nodes:**
```bash
kubectl get nodes -o wide
kubectl describe node social-app-control-plane
kubectl describe node social-app-worker
```

**Inspect Kind containers (nodes are Docker containers):**
```bash
# List Kind cluster containers
docker ps --filter "name=social-app"

# Exec into control plane container
docker exec -it social-app-control-plane bash

# Exec into worker container
docker exec -it social-app-worker bash
```

### 1.2 Control Plane Components

**Problem Solved:** Centralized cluster management and decision making

**Inspect what makes a node a control plane:**

```bash
# See all system pods and which nodes they run on
kubectl get pods -n kube-system -o wide

# Control plane components (only on control-plane node)
kubectl get pods -n kube-system -o wide | grep control-plane
```

**Components to explore:**

#### API Server
```bash
# API server pod (only on control plane)
kubectl get pod -n kube-system -l component=kube-apiserver
kubectl describe pod -n kube-system kube-apiserver-social-app-control-plane

# Check API server process inside Kind container
docker exec -it social-app-control-plane ps aux | grep kube-apiserver
```

#### etcd
```bash
# etcd pod (only on control plane)
kubectl get pod -n kube-system -l component=etcd
kubectl describe pod -n kube-system etcd-social-app-control-plane

# Check etcd process
docker exec -it social-app-control-plane ps aux | grep etcd
```

#### Controller Manager
```bash
# Controller manager pod (only on control plane)
kubectl get pod -n kube-system -l component=kube-controller-manager
kubectl describe pod -n kube-system kube-controller-manager-social-app-control-plane

# Check process
docker exec -it social-app-control-plane ps aux | grep controller-manager
```

#### Scheduler
```bash
# Scheduler pod (only on control plane)
kubectl get pod -n kube-system -l component=kube-scheduler
kubectl describe pod -n kube-system kube-scheduler-social-app-control-plane

# Check process
docker exec -it social-app-control-plane ps aux | grep scheduler
```

### 1.3 Worker Node Components

**Inspect what makes a node a worker:**

```bash
# Compare processes on control plane vs worker nodes
docker exec -it social-app-control-plane ps aux | grep kube
docker exec -it social-app-worker ps aux | grep kube
docker exec -it social-app-worker2 ps aux | grep kube
```

#### kubelet (runs on ALL nodes)
```bash
# kubelet process on each node
docker exec -it social-app-control-plane ps aux | grep kubelet
docker exec -it social-app-worker ps aux | grep kubelet

# kubelet configuration
kubectl describe node social-app-worker | grep -A 10 "System Info"
kubectl describe node social-app-control-plane | grep -A 10 "System Info"
```

#### kube-proxy (DaemonSet - runs on ALL nodes)
```bash
# kube-proxy pods on all nodes
kubectl get pods -n kube-system -l k8s-app=kube-proxy -o wide
kubectl describe daemonset -n kube-system kube-proxy

# Check kube-proxy process
docker exec -it social-app-worker ps aux | grep kube-proxy
```

#### Container Runtime (containerd in Kind)
```bash
# Check container runtime on each node
kubectl get nodes -o wide

# Inspect containerd process
docker exec -it social-app-worker ps aux | grep containerd

# List containers managed by containerd
docker exec -it social-app-worker ctr -n k8s.io containers list
```

**Key Differences:**
- **Control Plane**: Runs API server, etcd, scheduler, controller-manager + kubelet + kube-proxy
- **Worker Nodes**: Only run kubelet + kube-proxy + container runtime
- **DaemonSets** (like kube-proxy) run on ALL nodes
- **Static Pods** (control plane components) only run on control plane

---

## 2. Container to Pod Evolution

### 2.1 The Container Problem

**Problem:** Containers run in isolation but applications need:
- Shared storage
- Network communication
- Lifecycle management

### 2.2 Pod Solution

**Solution:** Pod = smallest deployable unit containing one or more containers

**IMPORTANT: Build and load auth-service image first:**

```bash
# Build the auth service image
cd services/auth-service
docker build -t auth-service:1.0 .

# Load image into Kind cluster (required for Kind)
kind load docker-image auth-service:1.0 --name social-app

# Verify image is available in cluster
docker exec -it social-app-control-plane crictl images | grep auth-service
```

**Deploy PostgreSQL first (auth-service dependency):**

```bash
# Ensure you are in the root directory
cd ../..

# Deploy PostgreSQL components first
kubectl apply -f k8s/postgres-secrets.yaml
kubectl apply -f k8s/jwt-secret.yaml
kubectl apply -f k8s/postgres-service.yaml 
kubectl apply -f k8s/postgres-statefulset.yaml

# Wait for PostgreSQL to be ready
kubectl wait --for=condition=ready pod postgres-0 --timeout=120s

# Initialize database
kubectl apply -f k8s/postgres-init-job.yaml
kubectl wait --for=condition=complete job/postgres-init --timeout=60s
```

**Now demonstrate with auth service:**

```bash
# Create a simple pod manifest
kubectl run auth-pod --image=auth-service:1.0 --port=4200 --dry-run=client -o yaml > auth-pod.yaml
```

**auth-pod.yaml:**
```yaml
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
```

```bash
# Apply and examine the pod
kubectl apply -f auth-pod.yaml
kubectl get pods
kubectl describe pod auth-pod
kubectl logs auth-pod

# Check if image exists in cluster nodes
kubectl get pods auth-pod -o jsonpath='{.spec.containers[0].image}'
docker exec -it social-app-control-plane crictl images | grep auth-service
```

### 2.3 Accessing Auth Service Pod with curl

**Direct pod access using port-forward:**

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

# Verify token (replace TOKEN with actual token from login)
curl -H "Authorization: Bearer TOKEN" http://localhost:4200/verify

# Stop port forwarding
kill %1
```

**Access pod using kubectl exec:**

```bash
# Execute curl from within the pod
kubectl exec -it auth-pod -- wget http://localhost:4200/health

# Test from another pod in the cluster
kubectl run test-pod --image=curlimages/curl --rm -it -- sh
# Inside test-pod:
curl http://auth-pod:4200/health  # Won't work - no service
```

### 2.4 Pod Limitations

**Problems with bare pods:**
- No automatic restart if deleted
- No scaling
- No rolling updates

**Demonstrate:**
```bash
# Delete pod - it's gone forever
kubectl delete pod auth-pod
kubectl get pods  # Empty
```

---

## 3. Pod Management Evolution

### 3.1 ReplicationController (Legacy)

**Problem:** Need multiple identical pods with restart capability

**Create ReplicationController:**
```yaml
# auth-rc.yaml
apiVersion: v1
kind: ReplicationController
metadata:
  name: auth-rc
spec:
  replicas: 3
  selector:
    app: auth
  template:
    metadata:
      labels:
        app: auth
    spec:
      containers:
      - name: auth
        image: auth-service:0.1
        ports:
        - containerPort: 4200
```

```bash
kubectl apply -f auth-rc.yaml
kubectl get rc
kubectl get pods -l app=auth
```

### 3.2 ReplicaSet (Current)

**Problem:** ReplicationController has limited selector capabilities

**Why ReplicaSet is better:**
- **Equality-based selectors only:** RC uses `selector: {app: auth}` (exact match)
- **Set-based selectors:** RS uses `matchLabels` and `matchExpressions` for complex queries
- **Future-proof:** Deployments use ReplicaSets, not ReplicationControllers

**Demonstrate selector differences:**

ReplicationController (limited):
```yaml
selector:
  app: auth  # Only exact matches
```

ReplicaSet (flexible):
```yaml
selector:
  matchLabels:
    app: auth
    version: v1
  matchExpressions:
  - key: environment
    operator: In
    values: ["prod", "staging"]
```

**Create ReplicaSet:**
```yaml
# auth-rs.yaml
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
        image: auth-service:0.1
        ports:
        - containerPort: 4200
```

```bash
# Apply ReplicaSet
kubectl apply -f auth-rs.yaml
kubectl get rs
kubectl describe rs auth-rs

# Verify pods are created
kubectl get pods -l app=auth,version=v1
```

**Demonstrate self-healing:**
```bash
# Delete a pod and watch it get recreated
kubectl delete pod <pod-name>
kubectl get pods -l app=auth,version=v1  # New pod created automatically
```

### 3.3 ReplicaSet Updates (The Problem)

**Problem:** ReplicaSets don't handle updates gracefully

**Demonstrate the update challenge:**

```bash
# Try to update ReplicaSet image directly
kubectl patch rs auth-rs -p '{"spec":{"template":{"spec":{"containers":[{"name":"auth","image":"auth-service:2.0"}]}}}}'

# Check what happened
kubectl get rs auth-rs -o yaml | grep image
kubectl get pods -l app=auth,version=v1 -o jsonpath='{.items[*].spec.containers[0].image}'
```

**Notice:** ReplicaSet spec updated but existing pods still run old image!

**Manual update process for ReplicaSet:**
```bash
# Build and load new image version
cd services/auth-service
# Make a small change (add console.log or comment)
docker build -t auth-service:2.0 .
kind load docker-image auth-service:2.0 --name social-app

# Update ReplicaSet template
kubectl patch rs auth-rs -p '{"spec":{"template":{"spec":{"containers":[{"name":"auth","image":"auth-service:2.0"}]}}}}'

# Manually delete pods to force recreation with new image
kubectl delete pods -l app=auth,version=v1

# Verify new pods use updated image
kubectl get pods -l app=auth,version=v1 -o jsonpath='{.items[*].spec.containers[0].image}'
```

**Problems with ReplicaSet updates:**
- No rolling update strategy
- Manual pod deletion required
- All pods restart simultaneously (downtime)
- No rollback mechanism
- No update history

### 3.4 Deployment (Recommended)

**Problem:** ReplicaSets don't handle updates well

**Use existing deployment:**
```bash
kubectl apply -f k8s/auth-deployment.yaml
kubectl get deployments
kubectl get rs
kubectl get pods
```

**Show deployment hierarchy:**
```bash
kubectl describe deployment auth
# Deployment -> ReplicaSet -> Pods
```

---

## 4. Service Discovery and Networking

### 4.1 The Service Problem

**Problem:** Pods have dynamic IPs and can be recreated

**Demonstrate:**
```bash
kubectl get pods -o wide  # Note IP addresses
kubectl delete pod <auth-pod-name>
kubectl get pods -o wide  # IP changed!
```

### 4.2 Service Types

#### ClusterIP (Default)
```bash
kubectl apply -f k8s/auth-service.yaml
kubectl get svc auth
kubectl describe svc auth
```

**Test internal connectivity:**
```bash
# Create test pod
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod:
nslookup auth
wget -qO- http://auth/health
```

#### NodePort
```yaml
# auth-nodeport.yaml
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
```

```bash
kubectl apply -f auth-nodeport.yaml
kubectl get svc auth-nodeport
# Access via http://localhost:30200
```

#### LoadBalancer (Cloud only)
```yaml
# auth-lb.yaml
apiVersion: v1
kind: Service
metadata:
  name: auth-lb
spec:
  type: LoadBalancer
  ports:
  - port: 80
    targetPort: 4200
  selector:
    app: auth
```

### 4.3 Service Discovery

**Demonstrate DNS resolution:**
```bash
kubectl exec -it <auth-pod> -- nslookup postgres
kubectl exec -it <auth-pod> -- env | grep SERVICE
```

---

## 5. Storage and Persistence

### 5.1 The Storage Problem

**Problem:** Containers are ephemeral - data is lost when containers restart

**Demonstrate with PostgreSQL:**

#### Ephemeral Storage Issue
```yaml
# postgres-pod-ephemeral.yaml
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
```

```bash
kubectl apply -f postgres-pod-ephemeral.yaml
kubectl exec -it postgres-ephemeral -- psql -U postgres -c "CREATE DATABASE testdb;"
kubectl delete pod postgres-ephemeral
kubectl apply -f postgres-pod-ephemeral.yaml
kubectl exec -it postgres-ephemeral -- psql -U postgres -l  # testdb is gone!
```

### 5.2 Persistent Volumes (PV) and Claims (PVC)

**Solution:** Persistent storage that survives pod restarts

**Examine our StatefulSet:**
```bash
kubectl apply -f k8s/postgres-statefulset.yaml
kubectl get pv
kubectl get pvc
kubectl describe pvc postgres-data-postgres-0
```

**Test persistence:**
```bash
kubectl exec -it postgres-0 -- psql -U postgres -c "CREATE DATABASE testdb;"
kubectl delete pod postgres-0
# Wait for pod to restart
kubectl exec -it postgres-0 -- psql -U postgres -l  # testdb still exists!
```

### 5.3 StatefulSet vs Deployment

**Problem:** Some applications need:
- **Stable network identities** (postgres-0, postgres-1, not random names)
- **Ordered deployment/scaling** (postgres-0 must start before postgres-1)
- **Persistent storage per instance** (each database instance needs its own data)

**Why StatefulSet for PostgreSQL:**

1. **Stable Network Identity:**
```bash
# StatefulSet pods have predictable names
kubectl get pods  # postgres-0, postgres-1, postgres-2 (not random suffixes)

# Each pod gets a stable DNS name
kubectl exec -it postgres-0 -- nslookup postgres-0.postgres.default.svc.cluster.local
```

2. **Ordered Operations:**
```bash
# Scale up StatefulSet and watch ordered creation
kubectl scale statefulset postgres --replicas=3
kubectl get pods -w  # postgres-0 first, then postgres-1, then postgres-2

# Scale down - reverse order termination
kubectl scale statefulset postgres --replicas=1
kubectl get pods -w  # postgres-2 terminates first, then postgres-1
```

3. **Individual Persistent Storage:**
```bash
# Each StatefulSet pod gets its own PVC
kubectl get pvc
# Shows: postgres-data-postgres-0, postgres-data-postgres-1, etc.

# Compare with Deployment - all pods would share same PVC or have no persistence
```

### 5.4 Headless Services - Why PostgreSQL Needs One

**Problem:** Regular services load-balance traffic, but databases need direct pod access

**Regular Service (ClusterIP):**
```yaml
# Regular service - load balances between pods
apiVersion: v1
kind: Service
metadata:
  name: postgres-lb
spec:
  type: ClusterIP
  ports:
  - port: 5432
  selector:
    app: postgres
  # Has clusterIP - load balances traffic
```

**Headless Service (clusterIP: None):**
```yaml
# Headless service - no load balancing, direct pod access
apiVersion: v1
kind: Service
metadata:
  name: postgres
spec:
  clusterIP: None  # This makes it headless
  ports:
  - port: 5432
  selector:
    app: postgres
```

**Why headless for databases:**

```bash
# With headless service, you get individual pod DNS records
kubectl exec -it postgres-0 -- nslookup postgres.default.svc.cluster.local

# Returns individual pod IPs, not a single load-balanced IP
# postgres-0.postgres.default.svc.cluster.local -> 10.244.1.5
# postgres-1.postgres.default.svc.cluster.local -> 10.244.2.3

# Applications can connect to specific database instances
kubectl exec -it auth-pod -- nslookup postgres-0.postgres.default.svc.cluster.local
```

**Use cases for headless services:**
- Database clusters (PostgreSQL, MySQL)
- Message queues (Kafka, RabbitMQ)
- Distributed systems needing peer discovery

### 5.5 Volume Types and Claims

**Different volume types solve different problems:**

#### 1. EmptyDir - Temporary Storage
```yaml
# Shared temporary storage between containers in same pod
volumes:
- name: temp-storage
  emptyDir: {}
# Lost when pod is deleted
```

#### 2. HostPath - Node Storage
```yaml
# Mount directory from node filesystem
volumes:
- name: host-storage
  hostPath:
    path: /data
    type: Directory
# Tied to specific node, not portable
```

#### 3. PersistentVolume - Cluster Storage
```yaml
# Cluster-wide storage resource
apiVersion: v1
kind: PersistentVolume
metadata:
  name: postgres-pv
spec:
  capacity:
    storage: 1Gi
  accessModes:
  - ReadWriteOnce
  persistentVolumeReclaimPolicy: Retain
  storageClassName: standard
  hostPath:
    path: /data/postgres
```

#### 4. PersistentVolumeClaim - Storage Request
```yaml
# Request for storage by a pod
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: postgres-data
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
  storageClassName: standard
```

### 5.6 VolumeClaimTemplate - Why StatefulSets Use It

**Problem:** Each StatefulSet pod needs its own unique persistent storage

**Regular Deployment approach (shared storage):**
```yaml
# All pods share the same PVC - BAD for databases
spec:
  template:
    spec:
      volumes:
      - name: data
        persistentVolumeClaim:
          claimName: shared-data  # All pods use same PVC
```

**StatefulSet approach (individual storage):**
```yaml
# Each pod gets its own PVC automatically
spec:
  volumeClaimTemplates:  # Template creates PVC per pod
  - metadata:
      name: postgres-data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 1Gi
```

**Demonstrate the difference:**

```bash
# Check our StatefulSet's volume claim template
kubectl get statefulset postgres -o yaml | grep -A 10 volumeClaimTemplates

# See individual PVCs created
kubectl get pvc
# postgres-data-postgres-0  # Unique PVC for pod 0
# postgres-data-postgres-1  # Unique PVC for pod 1

# Scale up and watch new PVCs get created
kubectl scale statefulset postgres --replicas=2
kubectl get pvc -w  # New PVC postgres-data-postgres-1 created

# Each pod mounts its own PVC
kubectl describe pod postgres-0 | grep -A 5 Volumes
kubectl describe pod postgres-1 | grep -A 5 Volumes
```

**Benefits of volumeClaimTemplates:**
- **Automatic PVC creation** per pod
- **Stable storage** survives pod restarts
- **Independent data** per database instance
- **Scaling** creates new PVCs automatically
- **Ordered provisioning** matches pod creation order

---

## 6. Ingress and External Access

### 6.1 The External Access Problem

**Problem:** Services are internal - how do external users access applications?

**Service types limitations:**
- **ClusterIP**: Only internal cluster access
- **NodePort**: Exposes random high ports (30000-32767)
- **LoadBalancer**: Requires cloud provider, expensive for many services

**Without Ingress - Multiple NodePort services:**
```bash
# Each service needs its own NodePort
kubectl expose deployment auth --type=NodePort --port=80 --target-port=4200
kubectl expose deployment posts --type=NodePort --port=80 --target-port=4000
kubectl expose deployment comments --type=NodePort --port=80 --target-port=4100

# Results in multiple random ports
kubectl get svc
# auth        NodePort   10.96.1.1    <none>        80:31234/TCP
# posts       NodePort   10.96.1.2    <none>        80:31567/TCP  
# comments    NodePort   10.96.1.3    <none>        80:31890/TCP

# Users must remember multiple ports:
# http://localhost:31234/health
# http://localhost:31567/posts
# http://localhost:31890/comments
```

### 6.2 Ingress Controller - The Traffic Manager

**Solution:** Ingress Controller acts as a reverse proxy/load balancer

**Install NGINX Ingress Controller:**
```bash
# Install NGINX Ingress Controller for Kind
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

# Wait for controller to be ready
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=90s
```

**Examine ingress controller components:**
```bash
# Controller deployment
kubectl get deployment -n ingress-nginx ingress-nginx-controller
kubectl describe deployment -n ingress-nginx ingress-nginx-controller

# Controller service (exposes ports 80 and 443)
kubectl get svc -n ingress-nginx
# ingress-nginx-controller   NodePort   10.96.1.100   <none>   80:30080/TCP,443:30443/TCP

# Controller pods
kubectl get pods -n ingress-nginx
kubectl logs -n ingress-nginx deployment/ingress-nginx-controller
```

**How Ingress Controller works:**
1. **Watches** for Ingress resources in cluster
2. **Configures** NGINX based on Ingress rules
3. **Routes** traffic based on hostnames and paths
4. **Terminates** SSL/TLS if configured
5. **Load balances** to backend services

### 6.3 Ingress Resource - The Routing Rules

**Ingress Resource defines routing rules:**

```yaml
# k8s/ingress.yaml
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
```

**Apply and examine ingress:**
```bash
# Apply ingress rules
kubectl apply -f k8s/ingress.yaml

# Check ingress status
kubectl get ingress
kubectl describe ingress micro-ingress

# See how NGINX config was updated
kubectl exec -n ingress-nginx deployment/ingress-nginx-controller -- cat /etc/nginx/nginx.conf | grep -A 10 micro.local
```

### 6.4 Path-based vs Host-based Routing

**Path-based routing (what we use):**
```yaml
# Single domain, different paths
- host: micro.local
  http:
    paths:
    - path: /api/auth      # -> auth service
    - path: /api/posts     # -> posts service  
    - path: /api/comments  # -> comments service
    - path: /             # -> frontend service
```

**Host-based routing (alternative):**
```yaml
# Different subdomains
- host: auth.micro.local     # -> auth service
- host: posts.micro.local    # -> posts service
- host: comments.micro.local # -> comments service
- host: micro.local          # -> frontend service
```

### 6.5 Ingress Annotations - Advanced Features

**Common NGINX Ingress annotations:**

```yaml
metadata:
  annotations:
    # Rewrite URL paths
    nginx.ingress.kubernetes.io/rewrite-target: /
    
    # Enable CORS
    nginx.ingress.kubernetes.io/enable-cors: "true"
    
    # Rate limiting
    nginx.ingress.kubernetes.io/rate-limit: "100"
    
    # SSL redirect
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    
    # Custom timeouts
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
    
    # Load balancing method
    nginx.ingress.kubernetes.io/upstream-hash-by: "$request_uri"
```

### 6.6 Test Ingress Routing

**Configure local DNS:**
```bash
# Add to /etc/hosts (Linux/Mac) or C:\Windows\System32\drivers\etc\hosts (Windows)
echo "127.0.0.1 micro.local" | sudo tee -a /etc/hosts
```

**Test different routes:**
```bash
# Frontend (React app)
curl -H "Host: micro.local" http://localhost/

# Auth service
curl -H "Host: micro.local" http://localhost/api/auth/health

# Posts service  
curl -H "Host: micro.local" http://localhost/api/posts

# Comments service
curl -H "Host: micro.local" http://localhost/api/comments?postId=1

# Or use the domain directly (after /etc/hosts update)
curl http://micro.local/api/auth/health
curl http://micro.local/api/posts
```

### 6.7 Ingress vs Service Types Comparison

| Method | Pros | Cons | Use Case |
|--------|------|------|----------|
| **ClusterIP** | Simple, secure | Internal only | Internal services |
| **NodePort** | Direct access | Random ports, not scalable | Development, testing |
| **LoadBalancer** | Cloud integration | Expensive, one per service | Production single services |
| **Ingress** | Single entry point, SSL, routing | Requires controller | Production multi-service apps |

### 6.8 Troubleshooting Ingress

**Common issues and debugging:**

```bash
# Check ingress controller is running
kubectl get pods -n ingress-nginx

# Check ingress resource
kubectl describe ingress micro-ingress

# Check service endpoints
kubectl get endpoints auth posts comments frontend

# Check ingress controller logs
kubectl logs -n ingress-nginx deployment/ingress-nginx-controller

# Test internal service connectivity
kubectl run test-pod --image=curlimages/curl --rm -it -- sh
# Inside pod: curl http://auth/health

# Check NGINX configuration
kubectl exec -n ingress-nginx deployment/ingress-nginx-controller -- nginx -T
```

---

## 7. Scaling and Autoscaling

### 7.1 Manual Scaling

**Scale deployment:**
```bash
kubectl scale deployment auth --replicas=5
kubectl get pods -l app=auth
kubectl get rs
```

**Scale down:**
```bash
kubectl scale deployment auth --replicas=2
kubectl get pods -l app=auth -w  # Watch termination
```

### 7.2 Horizontal Pod Autoscaler (HPA)

**Problem:** Manual scaling doesn't respond to load changes

**Create HPA:**
```yaml
# auth-hpa.yaml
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
```

```bash
kubectl apply -f auth-hpa.yaml
kubectl get hpa
kubectl describe hpa auth-hpa
```

**Generate load to test:**
```bash
kubectl run load-generator --image=busybox --rm -it -- sh
# Inside pod:
while true; do wget -q -O- http://auth/health; done
```

---

## 8. Deployment Strategies

### 8.1 Rolling Updates (Default)

**Problem:** Need to update applications without downtime

**Rolling Update Strategy Configuration:**
```yaml
# auth-deployment-rolling.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth
spec:
  replicas: 4
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 1    # Max pods that can be unavailable
      maxSurge: 1         # Max extra pods during update
  selector:
    matchLabels:
      app: auth
  template:
    metadata:
      labels:
        app: auth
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
```

**Perform rolling update:**
```bash
# Build new version
cd services/auth-service
# Make a small change to server.js (add console.log)
docker build -t auth-service:2.0 .
kind load docker-image auth-service:2.0 --name social-app

# Rolling update
kubectl set image deployment/auth auth=auth-service:2.0
kubectl rollout status deployment/auth

# Watch the rolling update process
kubectl get pods -l app=auth -w
# You'll see: old pods terminating, new pods starting, gradual replacement

# Check rollout history
kubectl rollout history deployment/auth
```

**Test zero-downtime during update:**
```bash
# In one terminal, continuously test the service
while true; do curl -s http://micro.local/api/auth/health && echo " - $(date)"; sleep 1; done

# In another terminal, perform the update
kubectl set image deployment/auth auth=auth-service:2.0
# Notice no failed requests during the update
```

### 8.2 Blue/Green Deployment

**Problem:** Rolling updates still have risk - what if new version has issues?

**Solution:** Blue/Green deployment - two identical environments, instant switch

**Create blue/green setup:**

```yaml
# auth-blue.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-blue
  labels:
    app: auth
    version: blue
spec:
  replicas: 3
  selector:
    matchLabels:
      app: auth
      version: blue
  template:
    metadata:
      labels:
        app: auth
        version: blue
    spec:
      containers:
      - name: auth
        image: auth-service:1.0
        ports:
        - containerPort: 4200
        env:
        - name: VERSION
          value: "blue-1.0"
```

```yaml
# auth-green.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-green
  labels:
    app: auth
    version: green
spec:
  replicas: 3
  selector:
    matchLabels:
      app: auth
      version: green
  template:
    metadata:
      labels:
        app: auth
        version: green
    spec:
      containers:
      - name: auth
        image: auth-service:2.0
        ports:
        - containerPort: 4200
        env:
        - name: VERSION
          value: "green-2.0"
```

**Blue/Green deployment process:**

```bash
# 1. Deploy blue version (current production)
kubectl apply -f auth-blue.yaml
kubectl get pods -l version=blue

# 2. Update service to point to blue
kubectl patch service auth -p '{"spec":{"selector":{"app":"auth","version":"blue"}}}'

# 3. Deploy green version (new version)
kubectl apply -f auth-green.yaml
kubectl get pods -l version=green

# 4. Test green version directly (without switching traffic)
kubectl port-forward deployment/auth-green 8080:4200 &
curl http://localhost:8080/health
# Verify green version works correctly

# 5. Switch traffic to green (instant switch)
kubectl patch service auth -p '{"spec":{"selector":{"app":"auth","version":"green"}}}'

# 6. Monitor for issues
curl http://micro.local/api/auth/health

# 7. If issues, instant rollback to blue
kubectl patch service auth -p '{"spec":{"selector":{"app":"auth","version":"blue"}}}'

# 8. If successful, clean up blue deployment
kubectl delete deployment auth-blue
```

**Advantages of Blue/Green:**
- Instant rollback capability
- Full testing of new version before switch
- Zero downtime deployment
- Clear separation between versions

**Disadvantages:**
- Requires double resources during deployment
- Database migrations can be complex
- Stateful applications need special handling

### 8.3 Canary Deployment

**Problem:** Blue/Green is all-or-nothing - what about gradual rollout?

**Solution:** Canary deployment - gradually shift traffic to new version

```bash
# 1. Deploy canary version (10% of pods)
kubectl scale deployment auth --replicas=10
kubectl create deployment auth-canary --image=auth-service:2.0
kubectl scale deployment auth-canary --replicas=1

# 2. Service will load balance between versions (90% old, 10% new)
kubectl get pods -l app=auth

# 3. Monitor canary metrics
# If successful, gradually increase canary replicas
kubectl scale deployment auth-canary --replicas=3
kubectl scale deployment auth --replicas=7

# 4. Eventually replace all traffic
kubectl scale deployment auth --replicas=0
kubectl scale deployment auth-canary --replicas=10
```

### 8.4 Rollbacks

**Rollback deployment:**
```bash
# View rollout history
kubectl rollout history deployment/auth

# Rollback to previous version
kubectl rollout undo deployment/auth

# Rollback to specific revision
kubectl rollout undo deployment/auth --to-revision=2

# Check rollback status
kubectl rollout status deployment/auth

# Verify rollback
kubectl describe deployment auth | grep Image
```

### 8.5 Deployment Strategy Comparison

| Strategy | Downtime | Resource Usage | Rollback Speed | Risk | Complexity |
|----------|----------|----------------|----------------|------|------------|
| **Rolling Update** | None | Normal | Medium | Medium | Low |
| **Blue/Green** | None | 2x during deploy | Instant | Low | Medium |
| **Canary** | None | 1.1-2x | Medium | Very Low | High |
| **Recreate** | Yes | Normal | Medium | High | Very Low |

### 8.6 Hands-on Exercise: Deployment Strategies

**Exercise: Compare deployment strategies**

```bash
# 1. Rolling Update Exercise
kubectl apply -f k8s/auth-deployment.yaml
kubectl scale deployment auth --replicas=4

# Monitor during update
kubectl get pods -l app=auth -w &
kubectl set image deployment/auth auth=auth-service:2.0
# Observe gradual pod replacement

# 2. Blue/Green Exercise  
kubectl create deployment auth-blue --image=auth-service:1.0
kubectl create deployment auth-green --image=auth-service:2.0
kubectl scale deployment auth-blue --replicas=3
kubectl scale deployment auth-green --replicas=3

# Switch service between versions
kubectl patch service auth -p '{"spec":{"selector":{"app":"auth-blue"}}}'
kubectl patch service auth -p '{"spec":{"selector":{"app":"auth-green"}}}'

# 3. Test rollback
kubectl rollout undo deployment/auth
kubectl rollout status deployment/auth
```

---

## 9. Essential kubectl Commands

### 9.1 Resource Management
```bash
# Create resources
kubectl apply -f file.yaml
kubectl create deployment nginx --image=nginx

# Get resources
kubectl get pods
kubectl get pods -o wide
kubectl get pods -l app=auth
kubectl get all

# Describe resources
kubectl describe pod <pod-name>
kubectl describe deployment auth

# Delete resources
kubectl delete pod <pod-name>
kubectl delete -f file.yaml
```

### 9.2 Debugging
```bash
# Logs
kubectl logs <pod-name>
kubectl logs -f <pod-name>  # Follow
kubectl logs <pod-name> -c <container-name>

# Execute commands
kubectl exec -it <pod-name> -- bash
kubectl exec <pod-name> -- env

# Port forwarding
kubectl port-forward pod/<pod-name> 8080:80
kubectl port-forward service/auth 4200:80
```

### 9.3 Cluster Information
```bash
# Cluster info
kubectl cluster-info
kubectl get nodes
kubectl top nodes
kubectl top pods

# Events
kubectl get events
kubectl get events --sort-by=.metadata.creationTimestamp
```

---

## 10. Troubleshooting and Monitoring

### 10.1 Common Issues

#### Pod Not Starting
```bash
kubectl get pods
kubectl describe pod <pod-name>
kubectl logs <pod-name>
```

#### Service Not Accessible
```bash
kubectl get svc
kubectl describe svc <service-name>
kubectl get endpoints <service-name>
```

#### Ingress Not Working
```bash
kubectl get ingress
kubectl describe ingress <ingress-name>
kubectl logs -n ingress-nginx deployment/ingress-nginx-controller
```

### 10.2 Resource Monitoring
```bash
# Resource usage
kubectl top nodes
kubectl top pods

# Describe for events
kubectl describe deployment auth
kubectl get events --field-selector involvedObject.name=auth
```

---

## Hands-on Exercises

### Exercise 1: Pod Lifecycle
1. Create a pod manually
2. Delete it and observe it doesn't restart
3. Create via deployment and observe self-healing

### Exercise 2: Service Discovery
1. Create multiple pods
2. Create a service
3. Test connectivity between pods

### Exercise 3: Storage Persistence
1. Create pod with ephemeral storage
2. Add data and restart pod (data lost)
3. Create with PVC and verify persistence

### Exercise 4: Scaling
1. Scale deployment manually
2. Create HPA and generate load
3. Observe automatic scaling

### Exercise 5: Rolling Updates
1. Deploy v1 of application
2. Update to v2 with rolling update
3. Rollback to v1

---

---

## 11. Production Deployment with Monitoring and Observability

### 11.1 The Observability Problem

**Problem:** In production, you need to:
- Monitor application performance and health
- Collect and analyze logs from all services
- Trace requests across microservices
- Alert on issues before users notice

### 11.2 Monitoring Stack Setup

#### Install Prometheus and Grafana
```bash
# Add Prometheus Helm repo
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# Install Prometheus stack (includes Grafana)
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --create-namespace \
  --set grafana.adminPassword=admin123
```

#### Verify monitoring stack
```bash
kubectl get pods -n monitoring
kubectl get svc -n monitoring

# Port forward to access Grafana
kubectl port-forward -n monitoring svc/monitoring-grafana 3000:80
# Access: http://localhost:3000 (admin/admin123)
```

### 11.3 Service Instrumentation

**Enhanced services with metrics endpoints already configured:**
- Posts service: `/metrics` endpoint with prom-client
- Comments service: `/metrics` endpoint with prom-client
- Auth service: Add metrics endpoint

#### Update Auth Service with Metrics
```bash
# Auth service already has basic structure, enhance it
kubectl apply -f k8s-monitoring/
```

### 11.4 Logging with ELK Stack

#### Install Elasticsearch, Logstash, Kibana
```bash
# Add Elastic Helm repo
helm repo add elastic https://helm.elastic.co
helm repo update

# Install Elasticsearch
helm install elasticsearch elastic/elasticsearch \
  --namespace logging \
  --create-namespace \
  --set replicas=1 \
  --set minimumMasterNodes=1

# Install Kibana
helm install kibana elastic/kibana \
  --namespace logging \
  --set service.type=NodePort

# Install Filebeat for log collection
helm install filebeat elastic/filebeat \
  --namespace logging
```

#### Access Kibana
```bash
kubectl port-forward -n logging svc/kibana-kibana 5601:5601
# Access: http://localhost:5601
```

### 11.5 Distributed Tracing with Jaeger

#### Install Jaeger
```bash
# Install Jaeger operator
kubectl create namespace observability
kubectl apply -f https://github.com/jaegertracing/jaeger-operator/releases/download/v1.51.0/jaeger-operator.yaml -n observability

# Deploy Jaeger instance
kubectl apply -f k8s-monitoring/jaeger.yaml
```

#### Access Jaeger UI
```bash
kubectl port-forward -n observability svc/jaeger-query 16686:16686
# Access: http://localhost:16686
```

### 11.6 Deploy Complete Application with Monitoring

```bash
# Deploy the complete stack
./deploy-with-monitoring.sh
```

#### Monitor Application Health
```bash
# Check all services
kubectl get pods --all-namespaces

# View service metrics
curl http://micro.local/api/posts/metrics
curl http://micro.local/api/comments/metrics

# Generate load for monitoring
./generate-load.sh
```

### 11.7 Grafana Dashboards

**Pre-configured dashboards for:**
- Kubernetes cluster metrics
- Application performance metrics
- Database performance
- Request rates and error rates
- Resource utilization

**Import custom dashboard:**
1. Access Grafana at http://localhost:3000
2. Import dashboard from `monitoring/grafana-dashboard.json`
3. Configure data sources (Prometheus, Elasticsearch)

### 11.8 Alerting

**Configure alerts for:**
- High error rates
- High response times
- Pod crashes
- Resource exhaustion

```bash
# Apply alerting rules
kubectl apply -f k8s-monitoring/alerts.yaml
```

### 11.9 Log Analysis

**Kibana queries for troubleshooting:**
```
# Find errors across all services
level:"error"

# Trace specific user requests
user_id:"123" AND timestamp:[now-1h TO now]

# Monitor auth service performance
service:"auth" AND response_time:>1000
```

### 11.10 Production Checklist

- ✅ Prometheus metrics collection
- ✅ Grafana dashboards configured
- ✅ ELK stack for centralized logging
- ✅ Jaeger for distributed tracing
- ✅ Alerting rules configured
- ✅ Health checks on all services
- ✅ Resource limits and requests set
- ✅ Horizontal Pod Autoscaling configured
- ✅ Persistent storage for databases
- ✅ Ingress with TLS termination

---

## Summary

This guide demonstrates Kubernetes concepts using real microservices:

1. **Architecture**: Control plane manages, workers execute
2. **Pods**: Smallest unit, containers + shared resources
3. **Controllers**: ReplicaSets ensure desired state, Deployments manage updates
4. **Services**: Stable networking and discovery
5. **Storage**: PVs/PVCs for persistence, StatefulSets for ordered apps
6. **Ingress**: External access with routing
7. **Scaling**: Manual and automatic based on metrics
8. **Deployments**: Rolling updates, blue/green, rollbacks
9. **Monitoring**: Prometheus, Grafana, ELK, Jaeger for full observability

Each concept solves specific problems in container orchestration, building from simple containers to complex distributed systems with production-grade monitoring.