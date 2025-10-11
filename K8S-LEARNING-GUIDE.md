# Kubernetes Learning Guide with Social Media Microservices

> **💡 Tip:** When viewing this guide in a markdown renderer that supports JavaScript, all code blocks will have copy buttons for easy command execution.

This guide uses our social media microservices project to demonstrate Kubernetes concepts progressively, from basic architecture to advanced deployment patterns.

## 🎯 Learning Objectives

By the end of this guide, you will:
- Understand Kubernetes architecture and core components
- Deploy and manage containerized applications
- Implement service discovery and networking
- Configure persistent storage and StatefulSets
- Set up ingress and external access
- Implement scaling and deployment strategies
- Apply security best practices and access control
- Monitor and troubleshoot applications

## 📊 Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    Kubernetes Cluster                          │
│  ┌─────────────────┐              ┌─────────────────────────┐  │
│  │  Control Plane  │              │     Worker Nodes        │  │
│  │                 │              │                         │  │
│  │  ┌─────────────┐│              │  ┌─────────────────────┐│  │
│  │  │ API Server  ││              │  │      kubelet        ││  │
│  │  └─────────────┘│              │  └─────────────────────┘│  │
│  │  ┌─────────────┐│              │  ┌─────────────────────┐│  │
│  │  │    etcd     ││              │  │    kube-proxy       ││  │
│  │  └─────────────┘│              │  └─────────────────────┘│  │
│  │  ┌─────────────┐│              │  ┌─────────────────────┐│  │
│  │  │  Scheduler  ││              │  │ Container Runtime   ││  │
│  │  └─────────────┘│              │  └─────────────────────┘│  │
│  │  ┌─────────────┐│              │                         │  │
│  │  │ Controller  ││              │     ┌─────────────┐     │  │
│  │  │  Manager    ││              │     │    Pods     │     │  │
│  │  └─────────────┘│              │     └─────────────┘     │  │
│  └─────────────────┘              └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## 🚀 Learning Path

```
Beginner → Intermediate → Advanced → Expert
   │           │             │         │
   ▼           ▼             ▼         ▼
 Pods      Services      Ingress   Monitoring
 ReplicaSets  Storage    Security  Troubleshooting
 Deployments  Scaling    RBAC/ABAC  Performance
```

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

### 1.4 DaemonSets - System Services on Every Node

**Problem:** Some services need to run on EVERY node (logging agents, monitoring, networking)

**Solution:** DaemonSet ensures one pod per node automatically

**Examine existing DaemonSets:**
```bash
# List all DaemonSets in cluster
kubectl get daemonsets --all-namespaces

# Examine kube-proxy DaemonSet
kubectl describe daemonset -n kube-system kube-proxy

# See pods on each node
kubectl get pods -n kube-system -l k8s-app=kube-proxy -o wide
```

**Create custom DaemonSet example:**
```yaml
# node-logger.yaml
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-logger
spec:
  selector:
    matchLabels:
      app: node-logger
  template:
    metadata:
      labels:
        app: node-logger
    spec:
      containers:
      - name: logger
        image: busybox
        command: ['sh', '-c', 'while true; do echo "Node: $NODE_NAME - $(date)"; sleep 30; done']
        env:
        - name: NODE_NAME
          valueFrom:
            fieldRef:
              fieldPath: spec.nodeName
        volumeMounts:
        - name: varlog
          mountPath: /var/log
      volumes:
      - name: varlog
        hostPath:
          path: /var/log
```

```bash
# Apply DaemonSet
kubectl apply -f node-logger.yaml

# Verify one pod per node
kubectl get pods -l app=node-logger -o wide

# Check logs from different nodes
kubectl logs -l app=node-logger

# Add new node and watch DaemonSet automatically deploy
# (In Kind, you can't easily add nodes, but in real clusters this happens automatically)
```

**When to use DaemonSets:**
- **Log collection** (Fluentd, Filebeat)
- **Monitoring agents** (Node Exporter, Datadog agent)
- **Network plugins** (Calico, Flannel)
- **Storage daemons** (Ceph, GlusterFS)
- **Security agents** (Falco, Twistlock)

**DaemonSet vs Deployment:**
- **DaemonSet**: Exactly one pod per node, follows node lifecycle
- **Deployment**: Specified number of replicas, scheduler decides placement

---

## 2. Container to Pod Evolution

### 2.1 The Container Problem

**Problem:** Containers run in isolation but applications need:
- Shared storage
- Network communication
- Lifecycle management

### 2.2 Pod Solution

**Solution:** Pod = smallest deployable unit containing one or more containers

**Pod Lifecycle Diagram:**
```
Pending → Running → Succeeded/Failed
   │        │           │
   ▼        ▼           ▼
Scheduled  Ready    Terminated
```

**Pod Components:**
```
┌──────────────────────────────────────────────────┐
│                        Pod                          │
│  ┌─────────────────┐    ┌─────────────────┐  │
│  │   Container 1   │    │   Container 2   │  │
│  │                 │    │                 │  │
│  └─────────────────┘    └─────────────────┘  │
│                                                  │
│  Shared: Network, Storage, Lifecycle             │
└──────────────────────────────────────────────────┘
```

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
        image: auth-service:1.0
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
        image: auth-service:1.0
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

**Service Discovery Flow:**
```
Client Request → Service (ClusterIP) → Endpoints → Pod
      │              │                │         │
      ▼              ▼                ▼         ▼
   DNS Name      Stable IP        Pod IPs   Container
```

**Demonstrate:**
```bash
kubectl get pods -o wide  # Note IP addresses
kubectl delete pod <auth-pod-name>
kubectl get pods -o wide  # IP changed!
```

### 4.2 Service Types

#### ClusterIP (Default)
**What it achieves:** Provides internal cluster communication with stable IP and DNS name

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

**Use cases:**
- Internal microservice communication
- Database access within cluster
- Default choice for most services

#### NodePort
**What it achieves:** Exposes service on each node's IP at a static port for external access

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

**Use cases:**
- Development and testing environments
- Simple external access without load balancer
- When you need direct node access

#### LoadBalancer (Cloud only)
**What it achieves:** Provisions external load balancer (AWS ELB, GCP LB) for production external access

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

**Cloud Provider Requirements:**

**For EKS (Managed Kubernetes):**
```bash
# LoadBalancer works out-of-the-box with AWS Load Balancer Controller
# Install AWS Load Balancer Controller
kubectl apply -k "github.com/aws/eks-charts/stable/aws-load-balancer-controller//crds?ref=master"

# Service automatically provisions ALB/NLB
kubectl apply -f auth-lb.yaml
kubectl get svc auth-lb  # External-IP shows AWS load balancer DNS
```

**For Self-hosted EC2 Cluster:**
```bash
# Requires cloud-controller-manager with AWS credentials
# 1. Install AWS cloud provider
kubectl apply -f https://raw.githubusercontent.com/kubernetes/cloud-provider-aws/master/manifests/rbac.yaml

# 2. Configure nodes with proper IAM roles
# EC2 instances need:
# - AmazonEKSWorkerNodePolicy
# - AmazonEKS_CNI_Policy  
# - AmazonEC2ContainerRegistryReadOnly

# 3. Tag EC2 instances and subnets
# kubernetes.io/cluster/<cluster-name>=owned
# kubernetes.io/role/elb=1 (for public subnets)
# kubernetes.io/role/internal-elb=1 (for private subnets)

# 4. LoadBalancer service will then provision ELB
kubectl apply -f auth-lb.yaml
```

**Use cases:**
- Production external access
- Cloud environments with load balancer support
- When you need cloud provider integration

#### ExternalName
**What it achieves:** Maps service to external DNS name, enabling internal services to access external resources through Kubernetes DNS

```yaml
# external-db.yaml
apiVersion: v1
kind: Service
metadata:
  name: external-database
spec:
  type: ExternalName
  externalName: db.example.com
  ports:
  - port: 5432
```

```bash
kubectl apply -f external-db.yaml

# Test external name resolution
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod:
nslookup external-database
# Returns: db.example.com
```

**Use cases:**
- Accessing external databases (RDS, Cloud SQL)
- Migrating services gradually to Kubernetes
- Abstracting external service locations
- Development environments pointing to shared external services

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
kubectl exec -it postgres-ephemeral -- psql -U postgres -c "CREATE DATABASE exampledb;"
kubectl delete pod postgres-ephemeral
kubectl apply -f postgres-pod-ephemeral.yaml
kubectl exec -it postgres-ephemeral -- psql -U postgres -l  # exampledb is gone!
```

### 5.2 Persistent Volumes (PV) and Claims (PVC)

**Solution:** Persistent storage that survives pod restarts

**PV vs PVC - Key Differences:**

| Aspect | PersistentVolume (PV) | PersistentVolumeClaim (PVC) |
|--------|----------------------|-----------------------------|
| **What** | Actual storage resource | Request for storage |
| **Created by** | Cluster admin | Application developer |
| **Scope** | Cluster-wide resource | Namespace-scoped |
| **Lifecycle** | Independent of pods | Bound to pod lifecycle |
| **Purpose** | Provides storage | Consumes storage |

**Demonstrate the relationship:**
```bash
# 1. Create PV (admin task)
cat <<EOF | kubectl apply -f -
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

# 2. Create PVC (developer task)
cat <<EOF | kubectl apply -f -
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

# 3. Check binding
kubectl get pv,pvc
# PV shows: Bound to default/demo-pvc
# PVC shows: Bound to demo-pv
```

**Examine our StatefulSet:**
```bash
kubectl apply -f k8s/postgres-statefulset.yaml
kubectl get pv
kubectl get pvc
kubectl describe pvc postgres-data-postgres-0
```

**Test persistence:**
```bash
kubectl exec -it postgres-0 -- psql -U postgres -c "CREATE DATABASE exampledb;"
kubectl delete pod postgres-0
# Wait for pod to restart
kubectl exec -it postgres-0 -- psql -U postgres -l  # exampledb still exists!
```

### 5.3 StatefulSet vs Deployment

**Problem:** Some applications need:
- **Stable network identities** (postgres-0, postgres-1, not random names)
- **Ordered deployment/scaling** (postgres-0 must start before postgres-1)
- **Persistent storage per instance** (each database instance needs its own data)

**Demonstrate Deployment sharing same PVC (problematic for databases):**

```yaml
# postgres-deployment-shared.yaml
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
```

```bash
# Apply and see the problem
kubectl apply -f postgres-deployment-shared.yaml

# Check pods - only one will start successfully
kubectl get pods -l app=postgres-shared
kubectl logs -l app=postgres-shared
# Error: database files are being used by another process

# Multiple pods cannot share same PostgreSQL data directory
# This is why databases need StatefulSets with individual PVCs
```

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

### 5.7 Database Scaling with StatefulSets - Why and When

**Question:** If applications connect to only one database instance, why scale databases?

**Answer:** Database scaling serves different purposes than application scaling:

#### 1. Read Replicas Pattern
```bash
# Scale PostgreSQL StatefulSet
kubectl scale statefulset postgres --replicas=3

# postgres-0: Primary (read/write)
# postgres-1: Read replica
# postgres-2: Read replica

# Applications can connect to different instances for different purposes:
# - Write operations -> postgres-0.postgres.default.svc.cluster.local
# - Read operations -> postgres-1.postgres.default.svc.cluster.local, postgres-2.postgres.default.svc.cluster.local
```

#### 2. High Availability Setup
```bash
# Multiple instances provide failover capability
# If postgres-0 fails, postgres-1 can be promoted to primary

# Check individual database instances
kubectl exec -it postgres-0 -- psql -U postgres -c "SELECT pg_is_in_recovery();"
kubectl exec -it postgres-1 -- psql -U postgres -c "SELECT pg_is_in_recovery();"
```

#### 3. Sharding/Partitioning
```bash
# Different StatefulSet instances can handle different data partitions
# postgres-0: Users 1-1000
# postgres-1: Users 1001-2000
# postgres-2: Users 2001-3000

# Application logic routes queries to appropriate instance
```

**When NOT to scale databases:**
- **Single-instance databases** (development, small applications)
- **When application doesn't support read replicas**
- **Simple CRUD applications with low traffic**

**When TO scale databases:**
- **High read traffic** (read replicas)
- **High availability requirements** (failover replicas)
- **Large datasets** (sharding)
- **Geographic distribution** (regional replicas)

**Important:** Database scaling requires application-level awareness and configuration, unlike stateless application scaling which is transparent.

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

### 6.2 Build and Deploy All Services

**Before configuring ingress, let's build and deploy all our microservices:**

#### Build and Load Posts Service
```bash
# Build posts service image
cd services/posts-service
docker build -t posts-service:1.0 .

# Load into Kind cluster
kind load docker-image posts-service:1.0 --name social-app

# Verify image is available
docker exec -it social-app-control-plane crictl images | grep posts-service

# Deploy posts service
cd ../..
kubectl apply -f k8s/posts-deployment.yaml
kubectl apply -f k8s/posts-service.yaml

# Verify deployment
kubectl get pods -l app=posts
kubectl get svc posts
```

#### Test Posts Service with NodePort
```bash
# Expose posts service via NodePort for testing
kubectl expose deployment posts --type=NodePort --port=80 --target-port=4000 --name=posts-nodeport

# Get the NodePort
kubectl get svc posts-nodeport
# Note the port (e.g., 80:31234/TCP)

# Test posts service directly
curl http://localhost:31234/posts
curl http://localhost:31234/health

# Create a test post (requires auth token)
# First get auth token
TOKEN=$(curl -s -X POST http://localhost:30200/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' | jq -r '.token')

# Create post
curl -X POST http://localhost:31234/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Test Post","body":"This is a test post"}'

# Verify post was created
curl http://localhost:31234/posts
```

#### Exercise: Build Comments and Frontend Services
**Your task:** Follow the same pattern to build and deploy comments and frontend services

```bash
# Comments service
cd services/comments-service
# TODO: Build image, load to Kind, deploy

# Frontend service  
cd services/frontend-service
# TODO: Build image, load to Kind, deploy

# Test each service with NodePort exposure
```

**Solution:**
```bash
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

### 6.4 Ingress Controller - The Traffic Manager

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

### 6.5 Ingress Resource - The Routing Rules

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

### 6.6 Path-based vs Host-based Routing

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

**Implement host-based routing:**
```yaml
# host-based-ingress.yaml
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
  - host: comments.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: comments
            port:
              number: 80
  - host: micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: frontend
            port:
              number: 80
```

```bash
# Apply host-based ingress
kubectl apply -f host-based-ingress.yaml

# Update /etc/hosts for all subdomains
echo "127.0.0.1 auth.micro.local posts.micro.local comments.micro.local micro.local" | sudo tee -a /etc/hosts

# Test different hosts
curl http://auth.micro.local/health
curl http://posts.micro.local/posts
curl http://comments.micro.local/comments?postId=1
curl http://micro.local/
```

### 6.7 How Ingress Maps to Services and Endpoints

**Understand the traffic flow:**
```bash
# 1. Check service ClusterIPs
kubectl get svc auth posts comments frontend
# auth        ClusterIP   10.96.1.100   <none>        80/TCP
# posts       ClusterIP   10.96.1.101   <none>        80/TCP

# 2. Check service endpoints (actual pod IPs)
kubectl get endpoints auth posts comments frontend
# auth        10.244.1.5:4200,10.244.2.3:4200
# posts       10.244.1.6:4000

# 3. See how ingress maps paths to services
kubectl describe ingress micro-ingress
# Rules:
#   Host        Path  Backends
#   ----        ----  --------
#   micro.local
#               /api/auth      auth:80 (10.244.1.5:4200,10.244.2.3:4200)
#               /api/posts     posts:80 (10.244.1.6:4000)

# 4. Check NGINX configuration
kubectl exec -n ingress-nginx deployment/ingress-nginx-controller -- cat /etc/nginx/nginx.conf | grep -A 5 "location /api/auth"
```

**Traffic flow:**
1. **Client** -> `http://micro.local/api/auth/health`
2. **DNS** -> `127.0.0.1` (from /etc/hosts)
3. **Ingress Controller** -> Matches `/api/auth` path
4. **Service** -> `auth:80` (ClusterIP 10.96.1.100:80)
5. **Endpoints** -> Pod IPs (10.244.1.5:4200, 10.244.2.3:4200)
6. **Load Balancing** -> One of the auth pods
7. **Response** -> Back through the chain

### 6.8 Ingress Annotations - Advanced Features

**What are annotations?**
Annotations are key-value metadata that provide additional configuration to Kubernetes resources. For Ingress, they control how the ingress controller (NGINX) handles traffic.

**Common NGINX Ingress annotations:**

```yaml
# enhanced-ingress.yaml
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
    
    # SSL redirect - forces HTTPS
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    
    # Custom timeouts - for long-running requests
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"
    
    # Load balancing method - sticky sessions
    nginx.ingress.kubernetes.io/upstream-hash-by: "$request_uri"
    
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
```

**Annotation explanations:**

| Annotation | Purpose | When to Use |
|------------|---------|-------------|
| `rewrite-target: /` | Removes path prefix | When backend expects root path |
| `enable-cors: "true"` | Allows cross-origin requests | For frontend-backend communication |
| `rate-limit-rps: "10"` | Limits requests per second | Prevent API abuse |
| `ssl-redirect: "true"` | Forces HTTPS | Production security |
| `proxy-read-timeout: "3600"` | Extends timeout | Long-running operations |
| `upstream-hash-by` | Consistent routing | Sticky sessions |

**Test annotations:**
```bash
# Apply enhanced ingress
kubectl apply -f enhanced-ingress.yaml

# Test rate limiting
for i in {1..15}; do curl -s http://micro.local/api/auth/health; echo; done
# Should see rate limit errors after 10 requests

# Check custom headers
curl -I http://micro.local/api/auth/health
# Should see: X-Custom-Header: Kubernetes Ingress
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

**Install Metrics Server (required for HPA):**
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

**Generate load and observe scaling:**
```bash
# Terminal 1: Monitor HPA and pods
watch -n 2 'kubectl get hpa,pods -l app=auth'

# Terminal 2: Generate load
kubectl run load-generator --image=busybox --rm -it -- sh
# Inside pod:
while true; do wget -q -O- http://auth/health; done

# Terminal 3: Monitor resource usage
watch -n 2 'kubectl top pods -l app=auth'
```

**Observe scaling behavior:**
```bash
# Watch the scaling process
# 1. CPU usage increases above 70%
# 2. HPA detects high CPU after ~1-2 minutes
# 3. New pods are created
# 4. Load distributes across more pods
# 5. CPU usage per pod decreases
# 6. When load stops, pods scale down after ~5 minutes

# Check HPA events
kubectl describe hpa auth-hpa
# Events:
#   Normal  SuccessfulRescale  2m   horizontal-pod-autoscaler  New size: 4; reason: cpu resource utilization (percentage of request) above target
#   Normal  SuccessfulRescale  5m   horizontal-pod-autoscaler  New size: 2; reason: All metrics below target
```

**Alternative if metrics server fails:**
```bash
# Use custom metrics or manual scaling demonstration
kubectl scale deployment auth --replicas=1

# Simulate high load scenario
echo "Simulating high CPU load..."
kubectl patch deployment auth -p '{
  "spec": {
    "template": {
      "spec": {
        "containers": [{
          "name": "auth",
          "resources": {
            "requests": {"cpu": "100m"},
            "limits": {"cpu": "200m"}
          }
        }]
      }
    }
  }
}'

# Manual scaling to show effect
kubectl scale deployment auth --replicas=5
kubectl get pods -l app=auth -w
```

---

## 8. Deployment Strategies

### 8.1 Recreate Strategy (Not Recommended)

**Problem:** Simplest update strategy but causes downtime

**Recreate Strategy Configuration:**
```yaml
# auth-deployment-recreate.yaml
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
```

**Demonstrate Recreate strategy problems:**
```bash
# Deploy with recreate strategy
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
```

**Observe the downtime:**
```bash
# You'll see:
# 1. All old pods terminate simultaneously
# 2. Service becomes unavailable (UNAVAILABLE messages)
# 3. New pods start
# 4. Service becomes available again
# 5. Total downtime: ~30-60 seconds
```

**Why Recreate is problematic:**
- **Downtime**: Service unavailable during update
- **All-or-nothing**: If new version fails, entire service is down
- **Resource waste**: Requires full capacity during update
- **User impact**: Users experience service interruption

**When Recreate might be acceptable:**
- Development environments
- Maintenance windows
- Applications that can't run multiple versions simultaneously
- Stateful applications with complex migration requirements

### 8.2 Rolling Updates (Default - Recommended)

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
docker build -t auth-service:3.0 .
kind load docker-image auth-service:3.0 --name social-app

# Rolling update
kubectl set image deployment/auth auth=auth-service:3.0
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

### 8.4 Rollbacks and Revision Management

**Understanding REVISION and CHANGE-CAUSE:**

**REVISION:** Sequential number assigned to each deployment update
**CHANGE-CAUSE:** Description of what changed (from kubectl command or annotation)

**Demonstrate revision tracking:**
```bash
# 1. Initial deployment (revision 1)
kubectl apply -f k8s/auth-deployment.yaml
kubectl annotate deployment auth kubernetes.io/change-cause="Initial deployment with auth-service:1.0"

# 2. First update (revision 2)
kubectl set image deployment/auth auth=auth-service:2.0
kubectl annotate deployment auth kubernetes.io/change-cause="Updated to auth-service:2.0 with bug fixes"

# 3. Second update (revision 3)
kubectl set image deployment/auth auth=auth-service:3.0
kubectl annotate deployment auth kubernetes.io/change-cause="Updated to auth-service:3.0 with new features"

# View complete rollout history with change causes
kubectl rollout history deployment/auth
# REVISION  CHANGE-CAUSE
# 1         Initial deployment with auth-service:1.0
# 2         Updated to auth-service:2.0 with bug fixes
# 3         Updated to auth-service:3.0 with new features

# View specific revision details
kubectl rollout history deployment/auth --revision=2
```

**Rollback scenarios:**
```bash
# Scenario 1: Rollback to previous version (revision 2)
kubectl rollout undo deployment/auth
kubectl rollout history deployment/auth
# Creates new revision 4 with content from revision 2

# Scenario 2: Rollback to specific revision
kubectl rollout undo deployment/auth --to-revision=1
kubectl rollout history deployment/auth
# Creates new revision 5 with content from revision 1

# Scenario 3: Emergency rollback with monitoring
# Terminal 1: Monitor service availability
while true; do curl -s http://micro.local/api/auth/health && echo " - OK" || echo " - FAILED"; sleep 1; done

# Terminal 2: Perform rollback
kubectl rollout undo deployment/auth
kubectl rollout status deployment/auth
# Watch service recover immediately
```

**Best practices for revision management:**
```bash
# Always add change-cause for tracking
kubectl set image deployment/auth auth=auth-service:4.0 \
  --record  # Deprecated but still works

# Or use annotation (recommended)
kubectl set image deployment/auth auth=auth-service:4.0
kubectl annotate deployment auth kubernetes.io/change-cause="Hotfix for security vulnerability CVE-2023-1234"

# Limit revision history (default is 10)
kubectl patch deployment auth -p '{"spec":{"revisionHistoryLimit":5}}'

# Check current revision
kubectl get deployment auth -o jsonpath='{.metadata.generation}'
kubectl get replicaset -l app=auth --sort-by=.metadata.creationTimestamp
```

**Verify rollback success:**
```bash
# Check image version
kubectl describe deployment auth | grep Image

# Check pod template hash
kubectl get pods -l app=auth -o jsonpath='{.items[0].metadata.labels.pod-template-hash}'

# Verify application functionality
curl http://micro.local/api/auth/health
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

## 11. Helm - Kubernetes Package Manager

### 11.1 What is Helm?

**Problem:** Managing complex Kubernetes applications with multiple YAML files is difficult

**Solution:** Helm packages Kubernetes applications into reusable charts

**Helm Components:**
- **Chart**: Package of Kubernetes resources (like apt package or npm module)
- **Release**: Instance of a chart deployed to cluster
- **Repository**: Collection of charts (like Docker Hub for images)
- **Values**: Configuration parameters for charts

**Install Helm:**
```bash
# Install Helm (if not already installed)
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Verify installation
helm version

# Add popular repositories
helm repo add stable https://charts.helm.sh/stable
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update
```

**Basic Helm operations:**
```bash
# Search for charts
helm search repo postgres
helm search repo prometheus

# Install a chart
helm install my-postgres bitnami/postgresql

# List releases
helm list

# Get release info
helm status my-postgres

# Upgrade release
helm upgrade my-postgres bitnami/postgresql --set auth.postgresPassword=newpassword

# Uninstall release
helm uninstall my-postgres
```

**Why Helm for monitoring:**
- **Complex deployments**: Prometheus stack has 20+ Kubernetes resources
- **Configuration management**: Easy to customize with values.yaml
- **Dependency management**: Charts can depend on other charts
- **Versioning**: Track and rollback application versions
- **Community charts**: Pre-built, tested configurations

### 11.2 Namespaces - Organizing Resources

**What are namespaces?**
Namespaces provide virtual clusters within a physical cluster for resource isolation and organization.

**Default namespaces:**
```bash
# List all namespaces
kubectl get namespaces
# default          Active   1h    # Your application resources
# kube-system      Active   1h    # Kubernetes system components
# kube-public      Active   1h    # Publicly accessible resources
# kube-node-lease  Active   1h    # Node heartbeat data
```

**Create and use namespaces:**
```bash
# Create namespace
kubectl create namespace monitoring
kubectl create namespace logging

# Deploy to specific namespace
kubectl apply -f deployment.yaml -n monitoring

# Set default namespace for kubectl
kubectl config set-context --current --namespace=monitoring

# View resources in namespace
kubectl get pods -n monitoring
kubectl get all -n monitoring
```

**Why use namespaces:**
- **Environment separation** (dev, staging, prod)
- **Team isolation** (team-a, team-b)
- **Resource quotas** (limit CPU/memory per namespace)
- **RBAC** (different permissions per namespace)
- **Service discovery** (services can reference across namespaces)

## 12. Production Deployment with Monitoring and Observability

### 12.1 The Observability Problem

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

### 12.8 Alerting and Alert Simulation

**Configure alerts for:**
- High error rates
- High response times
- Pod crashes
- Resource exhaustion

```bash
# Apply alerting rules
kubectl apply -f k8s-monitoring/alerts.yaml
```

**Simulate alert conditions:**

#### 1. High CPU Alert
```bash
# Create CPU stress deployment
cat <<EOF | kubectl apply -f -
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

# Monitor alert in Prometheus
# Go to http://localhost:9090/alerts
# Should see "HighCPUUsage" alert firing
```

#### 2. Pod Crash Alert
```bash
# Create failing deployment
kubectl create deployment crash-test --image=busybox --replicas=3
kubectl patch deployment crash-test -p '{"spec":{"template":{"spec":{"containers":[{"name":"busybox","command":["sh","-c","exit 1"]}]}}}}'

# Watch pods crash and restart
kubectl get pods -l app=crash-test -w

# Check "PodCrashLooping" alert in Prometheus
```

#### 3. High Error Rate Alert
```bash
# Generate 500 errors
for i in {1..100}; do
  curl -s http://micro.local/api/nonexistent || true
  sleep 0.1
done

# Check "HighErrorRate" alert in Prometheus
```

### 12.9 Ingress for Observability Services

**Problem:** Port-forwarding is not scalable for team access

**Solution:** Use ingress to expose monitoring services

```yaml
# monitoring-ingress.yaml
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
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: logging-ingress
  namespace: logging
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - host: kibana.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: kibana-kibana
            port:
              number: 5601
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: tracing-ingress
  namespace: observability
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - host: jaeger.micro.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: jaeger-query
            port:
              number: 16686
```

```bash
# Apply monitoring ingress
kubectl apply -f monitoring-ingress.yaml

# Update /etc/hosts
echo "127.0.0.1 grafana.micro.local prometheus.micro.local kibana.micro.local jaeger.micro.local" | sudo tee -a /etc/hosts

# Access services via ingress
# Grafana: http://grafana.micro.local (admin/admin123)
# Prometheus: http://prometheus.micro.local
# Kibana: http://kibana.micro.local
# Jaeger: http://jaeger.micro.local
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

### 12.10 End-to-End Application with Full Observability

**Deploy complete application with monitoring:**

```bash
# 1. Deploy complete stack
./deploy-with-monitoring.sh

# 2. Verify all services are running
kubectl get pods --all-namespaces

# 3. Access application
echo "Application: http://micro.local"
echo "Grafana: http://grafana.micro.local (admin/admin123)"
echo "Prometheus: http://prometheus.micro.local"
echo "Kibana: http://kibana.micro.local"
echo "Jaeger: http://jaeger.micro.local"
```

**User Journey with Observability:**

#### 1. User Registration and Login
```bash
# Register new user
curl -X POST http://micro.local/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "email": "alice@example.com",
    "password": "password123"
  }'

# Login user
TOKEN=$(curl -s -X POST http://micro.local/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "password": "password123"
  }' | jq -r '.token')

echo "Token: $TOKEN"
```

**What to observe:**
- **Grafana**: HTTP request metrics, response times
- **Kibana**: Authentication logs, user registration events
- **Jaeger**: Request traces across auth service
- **Prometheus**: API endpoint metrics

#### 2. Create Posts
```bash
# Create multiple posts
for i in {1..5}; do
  curl -X POST http://micro.local/api/posts \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d "{
      \"title\": \"Post $i\",
      \"body\": \"This is the content of post $i\"
    }"
  sleep 1
done

# Get all posts
curl http://micro.local/api/posts
```

**What to observe:**
- **Grafana**: Database connection metrics, POST vs GET request ratios
- **Kibana**: Post creation logs, database query logs
- **Jaeger**: Multi-service traces (auth → posts → database)
- **Prometheus**: Posts service metrics, database metrics

#### 3. Add Comments
```bash
# Get first post ID
POST_ID=$(curl -s http://micro.local/api/posts | jq -r '.[0].id')

# Add comments to the post
for i in {1..3}; do
  curl -X POST http://micro.local/api/comments \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d "{
      \"text\": \"Comment $i on post\",
      \"postId\": $POST_ID
    }"
  sleep 1
done

# Get comments for the post
curl "http://micro.local/api/comments?postId=$POST_ID"
```

**What to observe:**
- **Grafana**: Comments service metrics, cross-service communication
- **Kibana**: Comment creation logs, user activity patterns
- **Jaeger**: Complex traces (auth → comments → posts → database)
- **Prometheus**: Service dependency metrics

#### 4. Frontend Interaction
```bash
# Access frontend
open http://micro.local
# Or use curl to see the React app
curl http://micro.local
```

**Manual frontend testing:**
1. Open http://micro.local in browser
2. Register a new user
3. Login with credentials
4. Create posts using the UI
5. Add comments to posts
6. View all posts and comments

**What to observe:**
- **Grafana**: Frontend service metrics, static asset serving
- **Kibana**: Frontend access logs, user session data
- **Jaeger**: Full user journey traces
- **Prometheus**: Frontend performance metrics

#### 5. Generate Load for Monitoring
```bash
# Generate realistic load
./generate-load.sh &

# Or manual load generation
for i in {1..100}; do
  # Random user actions
  curl -s http://micro.local/api/posts > /dev/null
  curl -s http://micro.local/api/auth/health > /dev/null
  curl -s "http://micro.local/api/comments?postId=1" > /dev/null
  sleep 0.5
done
```

**What to observe:**
- **Grafana**: Request rate increases, response time distribution
- **Kibana**: Log volume increases, error patterns
- **Jaeger**: Trace sampling, performance bottlenecks
- **Prometheus**: Resource utilization, scaling triggers

#### 6. Observe Auto-scaling
```bash
# Monitor HPA scaling
watch -n 2 'kubectl get hpa,pods -l app=posts'

# Check resource usage
watch -n 2 'kubectl top pods -l app=posts'
```

**What to observe:**
- **Grafana**: Pod count changes, resource usage patterns
- **Kibana**: Scaling events, new pod logs
- **Jaeger**: Load distribution across pods
- **Prometheus**: HPA metrics, scaling decisions

### 12.11 Observability Dashboard Tour

**Grafana Dashboards to explore:**
1. **Kubernetes Cluster Overview**: Node resources, pod status
2. **Application Performance**: Request rates, response times, errors
3. **Database Performance**: Connection pools, query performance
4. **Infrastructure Metrics**: CPU, memory, network, storage

**Kibana Queries to try:**
```
# Find all authentication events
service:"auth" AND (message:"login" OR message:"register")

# Find errors across all services
level:"error"

# Track specific user activity
user_id:"1" AND timestamp:[now-1h TO now]

# Monitor database queries
message:"SELECT" OR message:"INSERT" OR message:"UPDATE"
```

**Jaeger Traces to examine:**
1. **User Registration Flow**: Frontend → Auth → Database
2. **Post Creation Flow**: Frontend → Auth → Posts → Database
3. **Comment Flow**: Frontend → Auth → Comments → Posts → Database
4. **Error Traces**: Failed authentication, validation errors

**Prometheus Queries to explore:**
```
# Request rate per service
rate(http_requests_total[5m])

# Error rate percentage
rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) * 100

# Response time percentiles
histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))

# Pod CPU usage
rate(container_cpu_usage_seconds_total[5m])
```

### 12.12 Production Checklist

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
- ✅ End-to-end observability validation

---

## 13. Access Control and Security with Kind

### 13.1 Understanding Kubernetes Access Control

**Authentication vs Authorization:**
```
User/Service → Authentication → Authorization → Admission Control → API Server
     │              │              │                │
     ▼              ▼              ▼                ▼
  Who are you?   What can you do?  Policy checks   Resource created
```

### 13.2 Service Accounts in Kind

**Create service accounts with different permissions:**

```bash
# Create service accounts
kubectl create serviceaccount app-reader -n social-app
kubectl create serviceaccount app-writer -n social-app
kubectl create serviceaccount app-admin -n social-app

# Create roles
kubectl apply -f - <<EOF
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: pod-reader
rules:
- apiGroups: [""]
  resources: ["pods"]
  verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: pod-writer
rules:
- apiGroups: [""]
  resources: ["pods", "services"]
  verbs: ["get", "list", "create", "update", "patch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: pod-admin
rules:
- apiGroups: ["*"]
  resources: ["*"]
  verbs: ["*"]
EOF

# Bind roles to service accounts
kubectl create rolebinding app-reader-binding \
  --role=pod-reader \
  --serviceaccount=social-app:app-reader \
  -n social-app

kubectl create rolebinding app-writer-binding \
  --role=pod-writer \
  --serviceaccount=social-app:app-writer \
  -n social-app

kubectl create rolebinding app-admin-binding \
  --role=pod-admin \
  --serviceaccount=social-app:app-admin \
  -n social-app
```

### 13.3 Test Access Control

```bash
# Get service account tokens
READER_TOKEN=$(kubectl create token app-reader -n social-app)
WRITER_TOKEN=$(kubectl create token app-writer -n social-app)
ADMIN_TOKEN=$(kubectl create token app-admin -n social-app)

# Test reader permissions
kubectl --token=$READER_TOKEN get pods -n social-app  # Should work
kubectl --token=$READER_TOKEN delete pod auth-xxx -n social-app  # Should fail

# Test writer permissions
kubectl --token=$WRITER_TOKEN get pods -n social-app  # Should work
kubectl --token=$WRITER_TOKEN create deployment test --image=nginx -n social-app  # Should fail (no deployment permissions)

# Test admin permissions
kubectl --token=$ADMIN_TOKEN get pods -n social-app  # Should work
kubectl --token=$ADMIN_TOKEN delete pod auth-xxx -n social-app  # Should work
```

### 13.4 Network Policies for Security

```bash
# Install Calico for network policy support in Kind
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.26.1/manifests/calico.yaml

# Create network policy to isolate database
kubectl apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: postgres-isolation
  namespace: social-app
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

# Test network isolation
kubectl run test-pod --image=busybox --rm -it -- sh
# Inside pod: nc -zv postgres.social-app.svc.cluster.local 5432
# Should fail (no matching labels)
```

### 13.5 Pod Security Standards

```bash
# Apply pod security standards
kubectl label namespace social-app pod-security.kubernetes.io/enforce=restricted
kubectl label namespace social-app pod-security.kubernetes.io/audit=restricted
kubectl label namespace social-app pod-security.kubernetes.io/warn=restricted

# Try to create privileged pod (should fail)
kubectl apply -f - <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: privileged-pod
  namespace: social-app
spec:
  containers:
  - name: test
    image: nginx
    securityContext:
      privileged: true
EOF
```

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
10. **Security**: RBAC, network policies, pod security standards

Each concept solves specific problems in container orchestration, building from simple containers to complex distributed systems with production-grade monitoring and security.