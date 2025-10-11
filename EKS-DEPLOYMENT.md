# Deploying Social Media Microservices on Amazon EKS

This guide demonstrates deploying our social media application on Amazon Elastic Kubernetes Service (EKS) with full AWS integration.

## Table of Contents

1. [Prerequisites and Setup](#1-prerequisites-and-setup)
2. [EKS Cluster Creation](#2-eks-cluster-creation)
3. [Application Deployment](#3-application-deployment)
4. [AWS LoadBalancer Integration](#4-aws-loadbalancer-integration)
5. [RBAC vs ABAC Implementation](#5-rbac-vs-abac-implementation)
6. [AWS-Specific Features](#6-aws-specific-features)
7. [Monitoring and Observability](#7-monitoring-and-observability)

---

## 1. Prerequisites and Setup

### 1.1 Install Required Tools

```bash
# Install AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Install eksctl
curl --silent --location "https://github.com/weaveworks/eksctl/releases/latest/download/eksctl_$(uname -s)_amd64.tar.gz" | tar xz -C /tmp
sudo mv /tmp/eksctl /usr/local/bin

# Install kubectl
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
chmod +x kubectl
sudo mv kubectl /usr/local/bin/

# Install Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Verify installations
aws --version
eksctl version
kubectl version --client
helm version
```

### 1.2 Configure AWS Credentials

```bash
# Configure AWS CLI
aws configure
# Enter your AWS Access Key ID, Secret Access Key, Region (e.g., us-west-2), and output format (json)

# Verify configuration
aws sts get-caller-identity
```

### 1.3 Create ECR Repository

```bash
# Create ECR repositories for our images
aws ecr create-repository --repository-name social-app/auth-service --region us-west-2
aws ecr create-repository --repository-name social-app/posts-service --region us-west-2
aws ecr create-repository --repository-name social-app/comments-service --region us-west-2
aws ecr create-repository --repository-name social-app/frontend-service --region us-west-2

# Get ECR login token
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com
```

### 1.4 Build and Push Images

```bash
# Set ECR registry URL
ECR_REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

# Build and push auth service
cd services/auth-service
docker build -t $ECR_REGISTRY/social-app/auth-service:1.0 .
docker push $ECR_REGISTRY/social-app/auth-service:1.0

# Build and push posts service
cd ../posts-service
docker build -t $ECR_REGISTRY/social-app/posts-service:1.0 .
docker push $ECR_REGISTRY/social-app/posts-service:1.0

# Build and push comments service
cd ../comments-service
docker build -t $ECR_REGISTRY/social-app/comments-service:1.0 .
docker push $ECR_REGISTRY/social-app/comments-service:1.0

# Build and push frontend service
cd ../frontend-service
docker build -t $ECR_REGISTRY/social-app/frontend-service:1.0 .
docker push $ECR_REGISTRY/social-app/frontend-service:1.0

cd ../..
```

---

## 2. EKS Cluster Creation

### 2.1 Deployment Options

Choose one of the following approaches:

#### Option A: Terraform (Recommended)
#### Option B: eksctl

### 2.2 Option A: Terraform Deployment

**Prerequisites:**
```bash
# Install Terraform
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/

# Verify installation
terraform version
```

**Deploy EKS cluster:**
```bash
# Navigate to terraform directory
cd terraform/eks

# Initialize Terraform
terraform init

# Review the plan
terraform plan

# Apply the configuration
terraform apply

# Configure kubectl
aws eks update-kubeconfig --region us-west-2 --name social-app-cluster

# Verify cluster
kubectl get nodes
kubectl get pods -A
```

**Get ECR repository URLs:**
```bash
# Get ECR URLs for image pushing
terraform output ecr_repository_urls

# Login to ECR
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com
```

### 2.3 Option B: eksctl Deployment

```bash
# Create cluster configuration
cat <<EOF > eks-cluster-config.yaml
apiVersion: eksctl.io/v1alpha5
kind: ClusterConfig

metadata:
  name: social-app-cluster
  region: us-west-2
  version: "1.28"

iam:
  withOIDC: true

managedNodeGroups:
  - name: social-app-nodes
    instanceType: t3.medium
    minSize: 2
    maxSize: 6
    desiredCapacity: 3
    volumeSize: 20
    ssh:
      allow: true
    iam:
      withAddonPolicies:
        imageBuilder: true
        autoScaler: true
        externalDNS: true
        certManager: true
        appMesh: true
        ebs: true
        fsx: true
        efs: true
        awsLoadBalancerController: true
        xRay: true
        cloudWatch: true

addons:
  - name: vpc-cni
    version: latest
  - name: coredns
    version: latest
  - name: kube-proxy
    version: latest
  - name: aws-ebs-csi-driver
    version: latest

cloudWatch:
  clusterLogging:
    enable: ["audit", "authenticator", "controllerManager"]
EOF

# Create the cluster
eksctl create cluster -f eks-cluster-config.yaml

# Verify cluster creation
kubectl get nodes
kubectl get pods -A
```

### 2.2 Install AWS Load Balancer Controller

```bash
# Create IAM service account for AWS Load Balancer Controller
eksctl create iamserviceaccount \
  --cluster=social-app-cluster \
  --namespace=kube-system \
  --name=aws-load-balancer-controller \
  --role-name AmazonEKSLoadBalancerControllerRole \
  --attach-policy-arn=arn:aws:iam::aws:policy/ElasticLoadBalancingFullAccess \
  --approve

# Install AWS Load Balancer Controller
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

### 2.3 Install EBS CSI Driver

```bash
# Create IAM service account for EBS CSI driver
eksctl create iamserviceaccount \
  --name ebs-csi-controller-sa \
  --namespace kube-system \
  --cluster social-app-cluster \
  --role-name AmazonEKS_EBS_CSI_DriverRole \
  --attach-policy-arn arn:aws:iam::aws:policy/service-role/AmazonEBSCSIDriverPolicy \
  --approve

# Install EBS CSI driver addon
eksctl create addon --name aws-ebs-csi-driver --cluster social-app-cluster --service-account-role-arn arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/AmazonEKS_EBS_CSI_DriverRole --force

# Verify installation
kubectl get pods -n kube-system -l app=ebs-csi-controller
```

---

## 3. Application Deployment

### 3.1 Create Namespace and Secrets

```bash
# Create namespace
kubectl create namespace social-app

# Create secrets
kubectl create secret generic postgres-secret \
  --from-literal=password=postgres \
  -n social-app

kubectl create secret generic jwt-secret \
  --from-literal=secret=your-super-secret-jwt-key \
  -n social-app

# Create ECR pull secret (if using private ECR)
kubectl create secret docker-registry ecr-secret \
  --docker-server=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com \
  --docker-username=AWS \
  --docker-password=$(aws ecr get-login-password --region us-west-2) \
  -n social-app
```

### 3.2 Deploy PostgreSQL with EBS Storage

```bash
# Create storage class for EBS
kubectl apply -f - <<EOF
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

# Deploy PostgreSQL StatefulSet
kubectl apply -f - <<EOF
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

# Wait for PostgreSQL to be ready
kubectl wait --for=condition=ready pod postgres-0 -n social-app --timeout=300s
```

### 3.3 Initialize Database

```bash
# Create database initialization job
kubectl apply -f - <<EOF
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
          # Wait for PostgreSQL to be ready
          until pg_isready -h postgres -U postgres; do
            echo "Waiting for PostgreSQL..."
            sleep 2
          done
          
          # Create databases
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS authdb;"
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS postsdb;"
          psql -h postgres -U postgres -c "CREATE DATABASE IF NOT EXISTS commentsdb;"
          
          echo "Databases created successfully"
      restartPolicy: Never
  backoffLimit: 3
EOF

# Wait for initialization to complete
kubectl wait --for=condition=complete job/postgres-init -n social-app --timeout=120s
```

### 3.4 Deploy Application Services

```bash
# Set ECR registry for deployments
ECR_REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

# Deploy auth service
kubectl apply -f - <<EOF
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

# Deploy posts service
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: posts
  namespace: social-app
  labels:
    app: posts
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
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: posts-hpa
  namespace: social-app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: posts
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

# Deploy comments service
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: comments
  namespace: social-app
  labels:
    app: comments
spec:
  replicas: 2
  selector:
    matchLabels:
      app: comments
  template:
    metadata:
      labels:
        app: comments
    spec:
      containers:
      - name: comments
        image: $ECR_REGISTRY/social-app/comments-service:1.0
        ports:
        - containerPort: 4100
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_NAME
          value: commentsdb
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
        - name: POSTS_SERVICE_URL
          value: http://posts.social-app.svc.cluster.local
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
            port: 4100
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 4100
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: comments
  namespace: social-app
spec:
  ports:
  - port: 80
    targetPort: 4100
  selector:
    app: comments
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: comments-hpa
  namespace: social-app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: comments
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

# Verify deployments
kubectl get pods -n social-app
kubectl get svc -n social-app
kubectl get hpa -n social-app
```

---

## 4. AWS LoadBalancer Integration

### 4.1 Deploy Frontend with Application Load Balancer

```bash
# Deploy frontend service
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: frontend
  namespace: social-app
  labels:
    app: frontend
spec:
  replicas: 2
  selector:
    matchLabels:
      app: frontend
  template:
    metadata:
      labels:
        app: frontend
    spec:
      containers:
      - name: frontend
        image: $ECR_REGISTRY/social-app/frontend-service:1.0
        ports:
        - containerPort: 3000
        env:
        - name: REACT_APP_API_URL
          value: /api
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
        livenessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: frontend
  namespace: social-app
spec:
  ports:
  - port: 80
    targetPort: 3000
  selector:
    app: frontend
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: frontend-hpa
  namespace: social-app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: frontend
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
```

### 4.2 Create Application Load Balancer with Ingress

```bash
# Create ingress with ALB annotations
kubectl apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: social-app-ingress
  namespace: social-app
  annotations:
    kubernetes.io/ingress.class: alb
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTP": 80}, {"HTTPS": 443}]'
    alb.ingress.kubernetes.io/ssl-redirect: '443'
    alb.ingress.kubernetes.io/certificate-arn: arn:aws:acm:us-west-2:$(aws sts get-caller-identity --query Account --output text):certificate/your-certificate-id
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

# Get ALB URL
kubectl get ingress social-app-ingress -n social-app
# Wait for ADDRESS to be populated
```

### 4.3 Configure SSL Certificate (Optional)

```bash
# Request SSL certificate from ACM
aws acm request-certificate \
  --domain-name social-app.yourdomain.com \
  --validation-method DNS \
  --region us-west-2

# Get certificate ARN
CERT_ARN=$(aws acm list-certificates --query 'CertificateSummaryList[?DomainName==`social-app.yourdomain.com`].CertificateArn' --output text)

# Update ingress with certificate
kubectl patch ingress social-app-ingress -n social-app -p '{"metadata":{"annotations":{"alb.ingress.kubernetes.io/certificate-arn":"'$CERT_ARN'"}}}'
```

---

## 5. RBAC vs ABAC Implementation

### 5.1 Understanding RBAC vs ABAC in EKS Context

**RBAC in EKS:**
- Integrates with AWS IAM
- Uses IAM roles and policies
- Good for AWS-native permissions
- Simpler for cloud-native applications

**ABAC in EKS:**
- More complex attribute-based decisions
- Can integrate with external identity providers
- Better for fine-grained access control
- Requires additional configuration

### 5.2 EKS RBAC Implementation

#### Create IAM Roles for Different User Types

```bash
# Create developer role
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

#### Map IAM Roles to Kubernetes RBAC

```bash
# Create Kubernetes roles and bindings
kubectl apply -f - <<EOF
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
- apiGroups: [""]
  resources: ["pods/log", "pods/exec"]
  verbs: ["get", "create"]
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
- apiGroups: [""]
  resources: ["pods/log"]
  verbs: ["get"]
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
```

#### Update aws-auth ConfigMap

```bash
# Get current aws-auth configmap
kubectl get configmap aws-auth -n kube-system -o yaml > aws-auth.yaml

# Add IAM role mappings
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

#### Test RBAC with Different Roles

```bash
# Assume developer role
aws sts assume-role \
  --role-arn arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/EKSDeveloperRole \
  --role-session-name developer-session

# Update kubeconfig with role credentials
aws eks update-kubeconfig \
  --region us-west-2 \
  --name social-app-cluster \
  --role-arn arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/EKSDeveloperRole

# Test permissions
kubectl get pods -n social-app  # Should work
kubectl delete statefulset postgres -n social-app  # Should fail
```

### 5.3 ABAC Implementation with OPA Gatekeeper

```bash
# Install OPA Gatekeeper
kubectl apply -f https://raw.githubusercontent.com/open-policy-agent/gatekeeper/release-3.14/deploy/gatekeeper.yaml

# Wait for Gatekeeper to be ready
kubectl wait --for=condition=ready pod -l control-plane=controller-manager -n gatekeeper-system --timeout=120s

# Create constraint template for resource limits
kubectl apply -f - <<EOF
apiVersion: templates.gatekeeper.sh/v1beta1
kind: ConstraintTemplate
metadata:
  name: k8srequiredresources
spec:
  crd:
    spec:
      names:
        kind: K8sRequiredResources
      validation:
        openAPIV3Schema:
          type: object
          properties:
            exemptImages:
              type: array
              items:
                type: string
  targets:
    - target: admission.k8s.gatekeeper.sh
      rego: |
        package k8srequiredresources
        
        violation[{"msg": msg}] {
          container := input.review.object.spec.containers[_]
          not container.resources.requests.memory
          msg := "Container must have memory requests"
        }
        
        violation[{"msg": msg}] {
          container := input.review.object.spec.containers[_]
          not container.resources.requests.cpu
          msg := "Container must have CPU requests"
        }
EOF

# Create constraint
kubectl apply -f - <<EOF
apiVersion: constraints.gatekeeper.sh/v1beta1
kind: K8sRequiredResources
metadata:
  name: must-have-resources
spec:
  match:
    kinds:
      - apiGroups: ["apps"]
        kinds: ["Deployment"]
    namespaces: ["social-app"]
EOF

# Test ABAC policy
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: test-deployment
  namespace: social-app
spec:
  replicas: 1
  selector:
    matchLabels:
      app: test
  template:
    metadata:
      labels:
        app: test
    spec:
      containers:
      - name: test
        image: nginx
        # Missing resources - should be rejected
EOF
```

### 5.4 Application-Level RBAC with AWS Cognito

```bash
# Create Cognito User Pool
aws cognito-idp create-user-pool \
  --pool-name social-app-users \
  --policies PasswordPolicy='{MinimumLength=8,RequireUppercase=true,RequireLowercase=true,RequireNumbers=true}' \
  --auto-verified-attributes email

# Get User Pool ID
USER_POOL_ID=$(aws cognito-idp list-user-pools --max-items 10 --query 'UserPools[?Name==`social-app-users`].Id' --output text)

# Create User Pool Client
aws cognito-idp create-user-pool-client \
  --user-pool-id $USER_POOL_ID \
  --client-name social-app-client \
  --generate-secret

# Create user groups
aws cognito-idp create-group \
  --group-name admin \
  --user-pool-id $USER_POOL_ID \
  --description "Administrator users"

aws cognito-idp create-group \
  --group-name moderator \
  --user-pool-id $USER_POOL_ID \
  --description "Moderator users"

aws cognito-idp create-group \
  --group-name user \
  --user-pool-id $USER_POOL_ID \
  --description "Regular users"
```

---

## 6. AWS-Specific Features

### 6.1 AWS Secrets Manager Integration

```bash
# Install AWS Secrets Store CSI Driver
helm repo add secrets-store-csi-driver https://kubernetes-sigs.github.io/secrets-store-csi-driver/charts
helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver --namespace kube-system

# Install AWS provider
kubectl apply -f https://raw.githubusercontent.com/aws/secrets-store-csi-driver-provider-aws/main/deployment/aws-provider-installer.yaml

# Create secret in AWS Secrets Manager
aws secretsmanager create-secret \
  --name social-app/database \
  --description "Database credentials for social app" \
  --secret-string '{"username":"postgres","password":"postgres"}'

# Create IAM policy for secrets access
cat <<EOF > secrets-policy.json
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "secretsmanager:GetSecretValue",
                "secretsmanager:DescribeSecret"
            ],
            "Resource": "arn:aws:secretsmanager:us-west-2:$(aws sts get-caller-identity --query Account --output text):secret:social-app/*"
        }
    ]
}
EOF

aws iam create-policy \
  --policy-name SecretsManagerPolicy \
  --policy-document file://secrets-policy.json

# Create service account with IAM role
eksctl create iamserviceaccount \
  --name secrets-manager-sa \
  --namespace social-app \
  --cluster social-app-cluster \
  --attach-policy-arn arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):policy/SecretsManagerPolicy \
  --approve

# Create SecretProviderClass
kubectl apply -f - <<EOF
apiVersion: secrets-store.csi.x-k8s.io/v1
kind: SecretProviderClass
metadata:
  name: social-app-secrets
  namespace: social-app
spec:
  provider: aws
  parameters:
    objects: |
      - objectName: "social-app/database"
        objectType: "secretsmanager"
        jmesPath:
          - path: "username"
            objectAlias: "db-username"
          - path: "password"
            objectAlias: "db-password"
EOF
```

### 6.2 AWS CloudWatch Integration

```bash
# Install CloudWatch agent
curl -O https://raw.githubusercontent.com/aws-samples/amazon-cloudwatch-container-insights/latest/k8s-deployment-manifest-templates/deployment-mode/daemonset/container-insights-monitoring/quickstart/cwagent-fluentd-quickstart.yaml

# Replace cluster name and region
sed -i 's/{{cluster_name}}/social-app-cluster/g' cwagent-fluentd-quickstart.yaml
sed -i 's/{{region_name}}/us-west-2/g' cwagent-fluentd-quickstart.yaml

kubectl apply -f cwagent-fluentd-quickstart.yaml

# Verify CloudWatch agent
kubectl get pods -n amazon-cloudwatch
```

### 6.3 AWS X-Ray Tracing

```bash
# Install X-Ray daemon
kubectl apply -f https://eksworkshop.com/intermediate/245_x-ray/daemonset.files/xray-k8s-daemonset.yaml

# Create service account for X-Ray
eksctl create iamserviceaccount \
  --name xray-daemon \
  --namespace default \
  --cluster social-app-cluster \
  --attach-policy-arn arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess \
  --approve
```

---

## 7. Monitoring and Observability

### 7.1 Install Prometheus and Grafana

```bash
# Add Prometheus Helm repository
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# Install Prometheus stack
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --create-namespace \
  --set grafana.adminPassword=admin123 \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.podMonitorSelectorNilUsesHelmValues=false

# Wait for deployment
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=300s
```

### 7.2 Configure Service Monitors

```bash
# Create service monitor for application services
kubectl apply -f - <<EOF
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: social-app-monitor
  namespace: monitoring
  labels:
    app: social-app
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
    - social-app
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
    - social-app
---
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: comments-monitor
  namespace: monitoring
spec:
  selector:
    matchLabels:
      app: comments
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
  namespaceSelector:
    matchNames:
    - social-app
EOF
```

### 7.3 Access Monitoring Services

```bash
# Port forward to Grafana
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring &

# Port forward to Prometheus
kubectl port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 -n monitoring &

echo "Grafana: http://localhost:3000 (admin/admin123)"
echo "Prometheus: http://localhost:9090"
```

---

## Testing and Validation

### 8.1 Test Application Functionality

```bash
# Get ALB URL
ALB_URL=$(kubectl get ingress social-app-ingress -n social-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Application URL: http://$ALB_URL"

# Test API endpoints
curl http://$ALB_URL/api/auth/health
curl http://$ALB_URL/api/posts/health
curl http://$ALB_URL/api/comments/health

# Test user registration
curl -X POST http://$ALB_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","email":"test@example.com","password":"password123"}'

# Test user login
TOKEN=$(curl -s -X POST http://$ALB_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' | jq -r '.token')

# Create a post
curl -X POST http://$ALB_URL/api/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Test Post","body":"This is a test post from EKS"}'

# Get posts
curl http://$ALB_URL/api/posts
```

### 8.2 Load Testing

```bash
# Install hey for load testing
wget https://hey-release.s3.us-east-2.amazonaws.com/hey_linux_amd64
chmod +x hey_linux_amd64
sudo mv hey_linux_amd64 /usr/local/bin/hey

# Load test the application
hey -n 1000 -c 10 http://$ALB_URL/api/auth/health

# Monitor HPA scaling
watch kubectl get hpa -n social-app
```

---

## Cleanup

### 9.1 Delete Application Resources

```bash
# Delete application namespace
kubectl delete namespace social-app

# Delete monitoring
helm uninstall monitoring -n monitoring
kubectl delete namespace monitoring

# Delete ingress controller
kubectl delete -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.8.2/deploy/static/provider/aws/deploy.yaml
```

### 9.2 Delete EKS Cluster

```bash
# Delete the cluster
eksctl delete cluster --name social-app-cluster --region us-west-2

# Delete ECR repositories
aws ecr delete-repository --repository-name social-app/auth-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/posts-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/comments-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/frontend-service --force --region us-west-2

# Delete IAM roles
aws iam delete-role --role-name EKSDeveloperRole
aws iam delete-role --role-name EKSOperatorRole
aws iam delete-role --role-name EKSViewerRole

# Delete Secrets Manager secret
aws secretsmanager delete-secret --secret-id social-app/database --force-delete-without-recovery

# Delete Cognito User Pool
aws cognito-idp delete-user-pool --user-pool-id $USER_POOL_ID
```

This comprehensive guide provides a production-ready deployment of the social media microservices application on Amazon EKS with full AWS integration, including LoadBalancer, RBAC/ABAC, monitoring, and observability features.