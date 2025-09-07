# Kubernetes Learning Guide with Social Media Microservices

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

**Demonstrate with auth service:**

```bash
# Create a simple pod
kubectl run auth-pod --image=auth-service:0.1 --port=4200 --dry-run=client -o yaml > auth-pod.yaml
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
    image: auth-service:0.1
    ports:
    - containerPort: 4200
    env:
    - name: DB_HOST
      value: "postgres"
```

```bash
# Apply and examine
kubectl apply -f auth-pod.yaml
kubectl get pods
kubectl describe pod auth-pod
kubectl logs auth-pod
```

### 2.3 Pod Limitations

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
kubectl apply -f auth-rs.yaml
kubectl get rs
kubectl describe rs auth-rs
```

**Demonstrate self-healing:**
```bash
kubectl delete pod <pod-name>
kubectl get pods  # New pod created automatically
```

### 3.3 Deployment (Recommended)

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
- Stable network identities
- Ordered deployment/scaling
- Persistent storage per instance

**Compare:**
```bash
kubectl get pods  # Deployment pods: auth-xxx-yyy (random)
kubectl get pods  # StatefulSet pods: postgres-0, postgres-1 (ordered)
```

**Demonstrate ordered startup:**
```bash
kubectl scale statefulset postgres --replicas=3
kubectl get pods -w  # Watch ordered creation: postgres-0, then postgres-1, then postgres-2
```

---

## 6. Ingress and External Access

### 6.1 The External Access Problem

**Problem:** Services are internal - how do external users access applications?

### 6.2 Ingress Controller

**Install NGINX Ingress:**
```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml
kubectl get pods -n ingress-nginx
```

**Examine ingress controller components:**
```bash
kubectl describe deployment -n ingress-nginx ingress-nginx-controller
kubectl get svc -n ingress-nginx
```

### 6.3 Ingress Resource

**Apply our ingress:**
```bash
kubectl apply -f k8s/ingress.yaml
kubectl get ingress
kubectl describe ingress micro-ingress
```

**Test routing:**
```bash
# Add to /etc/hosts: 127.0.0.1 micro.local
curl http://micro.local/api/auth/health
curl http://micro.local/api/posts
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

**Update auth service:**
```bash
# Build new version
cd services/auth-service
# Make a small change to server.js (add console.log)
docker build -t auth-service:0.2 .
kind load docker-image auth-service:0.2 --name social-app

# Rolling update
kubectl set image deployment/auth auth=auth-service:0.2
kubectl rollout status deployment/auth
kubectl rollout history deployment/auth
```

**Watch rolling update:**
```bash
kubectl get pods -l app=auth -w
```

### 8.2 Blue/Green Deployment

**Create blue/green setup:**
```yaml
# auth-blue.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-blue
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
        image: auth-service:0.1
```

```yaml
# auth-green.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-green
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
        image: auth-service:0.2
```

**Switch traffic:**
```bash
# Service points to blue initially
kubectl patch service auth -p '{"spec":{"selector":{"version":"green"}}}'
```

### 8.3 Rollbacks

**Rollback deployment:**
```bash
kubectl rollout history deployment/auth
kubectl rollout undo deployment/auth
kubectl rollout undo deployment/auth --to-revision=1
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