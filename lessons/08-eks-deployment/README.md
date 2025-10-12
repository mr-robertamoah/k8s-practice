# Lesson 08: Amazon EKS Managed Kubernetes Deployment

**Duration:** 4 hours  
**Difficulty:** Advanced  
**Prerequisites:** Lesson 06 completed, AWS account

## 🎯 Learning Objectives

- Deploy managed Kubernetes cluster with Amazon EKS using Terraform
- Understand EKS architecture and AWS integrations
- Implement AWS-native services (ALB, EBS, ECR, CloudWatch)
- Configure advanced RBAC with IAM integration
- Deploy production-ready applications with full observability
- Compare EKS vs self-managed clusters

## 📋 Topics Covered

This lesson implements the EKS-DEPLOYMENT.md using Terraform:
- Managed Kubernetes with EKS
- AWS-native integrations and add-ons
- Infrastructure as Code best practices
- Enterprise security and monitoring

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           AWS VPC (10.0.0.0/16)                            │
│                                                                             │
│  ┌─────────────────────┐              ┌─────────────────────────────────────┐ │
│  │   Public Subnets    │              │        Private Subnets              │ │
│  │                     │              │                                     │ │
│  │ ┌─────────────────┐ │              │ ┌─────────────────────────────────┐ │ │
│  │ │   NAT Gateway   │ │              │ │         EKS Nodes               │ │ │
│  │ │   10.0.1.0/24   │ │              │ │        10.0.10.0/24             │ │ │
│  │ └─────────────────┘ │              │ └─────────────────────────────────┘ │ │
│  │ ┌─────────────────┐ │              │ ┌─────────────────────────────────┐ │ │
│  │ │   NAT Gateway   │ │              │ │         EKS Nodes               │ │ │
│  │ │   10.0.2.0/24   │ │              │ │        10.0.20.0/24             │ │ │
│  │ └─────────────────┘ │              │ └─────────────────────────────────┘ │ │
│  └─────────────────────┘              └─────────────────────────────────────┘ │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐ │
│  │                        EKS Control Plane                               │ │
│  │                      (AWS Managed)                                     │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 🛠️ Prerequisites Setup

### Verify Prerequisites

```bash
# Verify Terraform installation
terraform version

# Verify AWS CLI configuration
aws sts get-caller-identity

# Install kubectl (if not already installed)
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
chmod +x kubectl
sudo mv kubectl /usr/local/bin/kubectl

# Install Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Verify installations
kubectl version --client
helm version
```

## 🚀 EKS Cluster Deployment

### Step 1: Deploy EKS Infrastructure

```bash
# Navigate to EKS terraform directory
cd ~/k8s-practice/terraform/eks

# Initialize Terraform
terraform init

# Review the planned infrastructure
terraform plan

# Deploy the EKS cluster
terraform apply

# This will create:
# - VPC with public/private subnets
# - NAT gateways for private subnet internet access
# - EKS cluster with managed node groups
# - ECR repositories for container images
# - All necessary IAM roles and policies
```

### Step 2: Configure kubectl

```bash
# Update kubeconfig to connect to EKS cluster
aws eks update-kubeconfig --region us-west-2 --name social-app-cluster

# Verify cluster access
kubectl get nodes
kubectl get pods -A

# Check cluster info
kubectl cluster-info
```

### Step 3: Verify EKS Add-ons

```bash
# Check installed add-ons
aws eks list-addons --cluster-name social-app-cluster

# Verify add-on status
kubectl get pods -n kube-system

# Check specific add-ons
kubectl get daemonset aws-node -n kube-system  # VPC CNI
kubectl get deployment coredns -n kube-system  # CoreDNS
kubectl get daemonset kube-proxy -n kube-system  # kube-proxy
kubectl get pods -n kube-system -l app=ebs-csi-controller  # EBS CSI driver
```

## 📦 Container Registry Setup

### Step 4: Build and Push Images to ECR

```bash
# Get ECR repository URLs from Terraform output
terraform output ecr_repository_urls

# Login to ECR
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

# Build and push all service images
ECR_REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

cd ~/k8s-practice

for service in auth posts comments frontend; do
  echo "Building and pushing ${service}-service..."
  cd services/${service}-service
  docker build -t $ECR_REGISTRY/social-app/${service}-service:1.0 .
  docker push $ECR_REGISTRY/social-app/${service}-service:1.0
  cd ../..
done

echo "All images pushed to ECR successfully!"
```

## 🗄️ Application Deployment

### Step 5: Deploy Database with EBS Storage

```bash
# Create namespace
kubectl create namespace social-app

# Create storage class for EBS GP3
cat <<EOF > ebs-gp3-storageclass.yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: ebs-gp3
provisioner: ebs.csi.aws.com
parameters:
  type: gp3
  iops: "3000"
  throughput: "125"
volumeBindingMode: WaitForFirstConsumer
allowVolumeExpansion: true
EOF

kubectl apply -f ebs-gp3-storageclass.yaml

# Deploy PostgreSQL with EBS storage
cat <<EOF > postgres-eks.yaml
apiVersion: v1
kind: Secret
metadata:
  name: postgres-secret
  namespace: social-app
type: Opaque
data:
  password: cG9zdGdyZXM=  # base64 encoded 'postgres'
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: social-app
spec:
  serviceName: postgres
  replicas: 1
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
      - name: postgres
        image: postgres:15
        ports:
        - containerPort: 5432
        env:
        - name: POSTGRES_DB
          value: postgres
        - name: POSTGRES_USER
          value: postgres
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: PGDATA
          value: /var/lib/postgresql/data/pgdata
        volumeMounts:
        - name: postgres-storage
          mountPath: /var/lib/postgresql/data
        resources:
          requests:
            cpu: 200m
            memory: 256Mi
          limits:
            cpu: 500m
            memory: 512Mi
        livenessProbe:
          exec:
            command:
            - pg_isready
            - -U
            - postgres
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          exec:
            command:
            - pg_isready
            - -U
            - postgres
          initialDelaySeconds: 5
          periodSeconds: 5
  volumeClaimTemplates:
  - metadata:
      name: postgres-storage
    spec:
      accessModes: ["ReadWriteOnce"]
      storageClassName: ebs-gp3
      resources:
        requests:
          storage: 20Gi
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: social-app
spec:
  clusterIP: None
  ports:
  - port: 5432
  selector:
    app: postgres
EOF

kubectl apply -f postgres-eks.yaml

# Wait for PostgreSQL to be ready
kubectl wait --for=condition=ready pod postgres-0 -n social-app --timeout=300s
```

### Step 6: Initialize Database

```bash
# Create database initialization job
cat <<EOF > postgres-init-eks.yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: postgres-init
  namespace: social-app
spec:
  template:
    spec:
      containers:
      - name: postgres-init
        image: postgres:15
        env:
        - name: PGPASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        command:
        - /bin/bash
        - -c
        - |
          until pg_isready -h postgres -U postgres; do
            echo "Waiting for PostgreSQL..."
            sleep 2
          done
          
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS authdb;"
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS postsdb;"
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS commentsdb;"
          
          echo "Databases created successfully"
      restartPolicy: Never
  backoffLimit: 3
EOF

kubectl apply -f postgres-init-eks.yaml

# Wait for initialization to complete
kubectl wait --for=condition=complete job/postgres-init -n social-app --timeout=120s
```

### Step 7: Deploy Application Services

```bash
# Create JWT secret
kubectl create secret generic jwt-secret \
  --from-literal=secret=your-super-secret-jwt-key \
  -n social-app

# Deploy auth service
cat <<EOF > auth-deployment-eks.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth
  namespace: social-app
  labels:
    app: auth
spec:
  replicas: 2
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
        image: $ECR_REGISTRY/social-app/auth-service:1.0
        ports:
        - containerPort: 4200
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_NAME
          value: authdb
        - name: DB_USER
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
        readinessProbe:
          httpGet:
            path: /health
            port: 4200
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: auth
  namespace: social-app
spec:
  ports:
  - port: 80
    targetPort: 4200
  selector:
    app: auth
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: auth-hpa
  namespace: social-app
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

# Replace ECR registry placeholder and apply
sed "s|\$ECR_REGISTRY|$ECR_REGISTRY|g" auth-deployment-eks.yaml | kubectl apply -f -

# Deploy posts service (similar pattern)
cat <<EOF > posts-deployment-eks.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: posts
  namespace: social-app
spec:
  replicas: 2
  selector:
    matchLabels:
      app: posts
  template:
    metadata:
      labels:
        app: posts
    spec:
      containers:
      - name: posts
        image: $ECR_REGISTRY/social-app/posts-service:1.0
        ports:
        - containerPort: 4000
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_NAME
          value: postsdb
        - name: DB_USER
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
        - name: AUTH_SERVICE_URL
          value: http://auth.social-app.svc.cluster.local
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
            port: 4000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 4000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: posts
  namespace: social-app
spec:
  ports:
  - port: 80
    targetPort: 4000
  selector:
    app: posts
EOF

sed "s|\$ECR_REGISTRY|$ECR_REGISTRY|g" posts-deployment-eks.yaml | kubectl apply -f -

# Deploy comments and frontend services (abbreviated for space)
# Similar pattern as above...

# Verify all deployments
kubectl get pods -n social-app
kubectl get svc -n social-app
kubectl get hpa -n social-app
```

## 🌐 AWS Load Balancer Integration

### Step 8: Install AWS Load Balancer Controller

```bash
# Create IAM service account for AWS Load Balancer Controller
eksctl create iamserviceaccount \
  --cluster=social-app-cluster \
  --namespace=kube-system \
  --name=aws-load-balancer-controller \
  --role-name AmazonEKSLoadBalancerControllerRole \
  --attach-policy-arn=arn:aws:iam::aws:policy/ElasticLoadBalancingFullAccess \
  --approve

# Install AWS Load Balancer Controller using Helm
helm repo add eks https://aws.github.io/eks-charts
helm repo update

helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
  -n kube-system \
  --set clusterName=social-app-cluster \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller

# Verify installation
kubectl get deployment -n kube-system aws-load-balancer-controller
```

### Step 9: Deploy Application Load Balancer

```bash
# Create ingress with ALB annotations
cat <<EOF > social-app-ingress-alb.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: social-app-ingress
  namespace: social-app
  annotations:
    kubernetes.io/ingress.class: alb
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTP": 80}]'
    alb.ingress.kubernetes.io/healthcheck-path: /health
    alb.ingress.kubernetes.io/healthcheck-interval-seconds: '30'
    alb.ingress.kubernetes.io/healthcheck-timeout-seconds: '5'
    alb.ingress.kubernetes.io/healthy-threshold-count: '2'
    alb.ingress.kubernetes.io/unhealthy-threshold-count: '3'
spec:
  rules:
  - http:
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

kubectl apply -f social-app-ingress-alb.yaml

# Wait for ALB to be provisioned (may take 2-3 minutes)
kubectl get ingress social-app-ingress -n social-app -w
```

## 🔐 Advanced RBAC with IAM Integration

### Step 10: Configure IAM Roles for Kubernetes

```bash
# Create IAM roles for different user types
cat <<EOF > developer-trust-policy.json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):root"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

# Create developer role
aws iam create-role \
  --role-name EKSDeveloperRole \
  --assume-role-policy-document file://developer-trust-policy.json

# Create operator role
aws iam create-role \
  --role-name EKSOperatorRole \
  --assume-role-policy-document file://developer-trust-policy.json

# Create viewer role
aws iam create-role \
  --role-name EKSViewerRole \
  --assume-role-policy-document file://developer-trust-policy.json
```

### Step 11: Map IAM Roles to Kubernetes RBAC

```bash
# Create Kubernetes roles and bindings
cat <<EOF > eks-rbac.yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: developer-role
rules:
- apiGroups: [""]
  resources: ["pods", "services", "configmaps", "secrets"]
  verbs: ["get", "list", "create", "update", "patch", "delete"]
- apiGroups: ["apps"]
  resources: ["deployments", "replicasets"]
  verbs: ["get", "list", "create", "update", "patch", "delete"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: operator-role
rules:
- apiGroups: ["*"]
  resources: ["*"]
  verbs: ["*"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: viewer-role
rules:
- apiGroups: [""]
  resources: ["pods", "services", "configmaps"]
  verbs: ["get", "list"]
- apiGroups: ["apps"]
  resources: ["deployments", "replicasets"]
  verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: developer-binding
  namespace: social-app
subjects:
- kind: User
  name: developer-user
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: developer-role
  apiGroup: rbac.authorization.k8s.io
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: operator-binding
  namespace: social-app
subjects:
- kind: User
  name: operator-user
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: operator-role
  apiGroup: rbac.authorization.k8s.io
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: viewer-binding
  namespace: social-app
subjects:
- kind: User
  name: viewer-user
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: viewer-role
  apiGroup: rbac.authorization.k8s.io
EOF

kubectl apply -f eks-rbac.yaml

# Update aws-auth ConfigMap to map IAM roles
kubectl patch configmap aws-auth -n kube-system --patch "$(cat <<EOF
data:
  mapRoles: |
    - rolearn: arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/EKSDeveloperRole
      username: developer-user
      groups:
      - system:authenticated
    - rolearn: arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/EKSOperatorRole
      username: operator-user
      groups:
      - system:authenticated
    - rolearn: arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/EKSViewerRole
      username: viewer-user
      groups:
      - system:authenticated
EOF
)"
```

## 📊 Comprehensive Monitoring Setup

### Step 12: Install Monitoring Stack

```bash
# Install Prometheus and Grafana
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --create-namespace \
  --set grafana.adminPassword=admin123 \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.podMonitorSelectorNilUsesHelmValues=false

# Wait for deployment
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=300s

# Install AWS CloudWatch agent
curl -O https://raw.githubusercontent.com/aws-samples/amazon-cloudwatch-container-insights/latest/k8s-deployment-manifest-templates/deployment-mode/daemonset/container-insights-monitoring/quickstart/cwagent-fluentd-quickstart.yaml

# Replace cluster name and region
sed -i 's/{{cluster_name}}/social-app-cluster/g' cwagent-fluentd-quickstart.yaml
sed -i 's/{{region_name}}/us-west-2/g' cwagent-fluentd-quickstart.yaml

kubectl apply -f cwagent-fluentd-quickstart.yaml

# Verify CloudWatch agent
kubectl get pods -n amazon-cloudwatch
```

### Step 13: Create Monitoring Ingress

```bash
# Create ingress for monitoring services
cat <<EOF > monitoring-ingress-alb.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: monitoring-ingress
  namespace: monitoring
  annotations:
    kubernetes.io/ingress.class: alb
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTP": 80}]'
spec:
  rules:
  - host: grafana.social-app.local
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: monitoring-grafana
            port:
              number: 80
  - host: prometheus.social-app.local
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

kubectl apply -f monitoring-ingress-alb.yaml

# Get ALB DNS names
kubectl get ingress -n monitoring
```

## 🧪 End-to-End Testing

### Step 14: Test Complete Application

```bash
# Get ALB URL
ALB_URL=$(kubectl get ingress social-app-ingress -n social-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Application URL: http://$ALB_URL"

# Test API endpoints
curl http://$ALB_URL/api/auth/health
curl http://$ALB_URL/api/posts/health
curl http://$ALB_URL/api/comments/health

# Test user registration and workflow
curl -X POST http://$ALB_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"eksuser","email":"eks@example.com","password":"password123"}'

TOKEN=$(curl -s -X POST http://$ALB_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"eksuser","password":"password123"}' | jq -r '.token')

curl -X POST http://$ALB_URL/api/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"EKS Post","body":"Posted from Amazon EKS cluster!"}'

curl http://$ALB_URL/api/posts | jq

# Test frontend
curl -I http://$ALB_URL
```

### Step 15: Load Testing and Scaling

```bash
# Install hey for load testing
wget https://hey-release.s3.us-east-2.amazonaws.com/hey_linux_amd64
chmod +x hey_linux_amd64
sudo mv hey_linux_amd64 /usr/local/bin/hey

# Load test the application
hey -n 1000 -c 10 http://$ALB_URL/api/auth/health

# Monitor HPA scaling
watch kubectl get hpa -n social-app

# Check CloudWatch metrics
echo "Check CloudWatch Container Insights for detailed metrics"
```

## 📊 Observability Validation

### Step 16: Access Monitoring Dashboards

```bash
# Port forward to Grafana (alternative to ingress)
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring &

# Port forward to Prometheus
kubectl port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 -n monitoring &

echo "Grafana: http://localhost:3000 (admin/admin123)"
echo "Prometheus: http://localhost:9090"
echo "CloudWatch: https://console.aws.amazon.com/cloudwatch/"

# Generate load for monitoring
for i in {1..100}; do
  curl -s http://$ALB_URL/api/posts > /dev/null
  curl -s http://$ALB_URL/api/auth/health > /dev/null
  sleep 0.5
done &

echo "Load generation started. Check monitoring dashboards for metrics."
```

## ✅ Verification Checklist

- [ ] EKS cluster deployed with Terraform
- [ ] All AWS add-ons operational
- [ ] ECR repositories created and images pushed
- [ ] Application deployed with EBS persistent storage
- [ ] AWS Load Balancer Controller installed
- [ ] Application Load Balancer provisioned
- [ ] IAM-integrated RBAC configured
- [ ] Comprehensive monitoring stack operational
- [ ] CloudWatch integration working
- [ ] End-to-end application testing successful
- [ ] Auto-scaling validated

## 🔄 EKS vs Self-Managed Comparison

| Aspect | Self-Managed (EC2) | EKS Managed |
|--------|-------------------|-------------|
| **Control Plane** | Manual setup/maintenance | AWS managed |
| **Upgrades** | Manual process | Automated options |
| **High Availability** | Manual configuration | Built-in |
| **Security Patches** | Manual application | Automatic |
| **Monitoring** | Custom setup | CloudWatch integration |
| **Networking** | Manual CNI setup | AWS VPC CNI |
| **Storage** | Manual CSI setup | EBS CSI included |
| **Load Balancing** | Manual integration | Native ALB/NLB |
| **Cost** | EC2 + management overhead | EKS fee + EC2 |
| **Complexity** | High | Medium |
| **Control** | Full control | AWS managed |

## 🧹 Cleanup

### Step 17: Cleanup Resources

```bash
# Delete application namespace
kubectl delete namespace social-app

# Delete monitoring
helm uninstall monitoring -n monitoring
kubectl delete namespace monitoring

# Delete AWS Load Balancer Controller
helm uninstall aws-load-balancer-controller -n kube-system

# Destroy Terraform infrastructure
cd ~/k8s-practice/terraform/eks
terraform destroy

# Clean up local files
rm -f *.yaml
rm -f developer-trust-policy.json
```

## 🎯 Key Takeaways

1. **Managed Benefits:**
   - AWS handles control plane management
   - Automatic security patches and updates
   - Native integration with AWS services
   - Simplified operations and maintenance

2. **Enterprise Features:**
   - IAM integration for authentication
   - CloudWatch for comprehensive monitoring
   - ALB/NLB for advanced load balancing
   - EBS CSI for persistent storage

3. **Production Readiness:**
   - High availability by default
   - Auto-scaling capabilities
   - Comprehensive logging and monitoring
   - Security best practices built-in

4. **Cost Considerations:**
   - EKS control plane fee (~$73/month)
   - Reduced operational overhead
   - Faster time to production
   - Lower total cost of ownership

## 📚 Additional Resources

- [Amazon EKS Documentation](https://docs.aws.amazon.com/eks/)
- [AWS Load Balancer Controller](https://kubernetes-sigs.github.io/aws-load-balancer-controller/)
- [EKS Best Practices Guide](https://aws.github.io/aws-eks-best-practices/)
- [Container Insights](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContainerInsights.html)

## 🎓 Course Completion

**Congratulations!** You've completed the comprehensive Kubernetes learning journey:

✅ **Mastered containerization** with Docker and Docker Compose  
✅ **Understood orchestration** concepts and challenges  
✅ **Deployed Kubernetes applications** from basics to advanced  
✅ **Implemented production clusters** on both self-managed and managed platforms  
✅ **Applied security, monitoring, and best practices**  

### Next Steps:
- **Certification**: Prepare for CKA, CKAD, or AWS certifications
- **Advanced Topics**: Service mesh, GitOps, multi-cluster management
- **Production Deployment**: Apply these skills to real-world projects
- **Community**: Join Kubernetes and cloud-native communities

### Skills Acquired:
- Container orchestration with Kubernetes
- Infrastructure as Code with Terraform
- AWS cloud-native services integration
- Production-ready security and monitoring
- Troubleshooting and operational skills

**You're now ready to deploy and manage production Kubernetes workloads!**