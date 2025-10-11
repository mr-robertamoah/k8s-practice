# Deploying Social Media Microservices on EC2 with kubeadm

This guide demonstrates deploying our social media application on a self-managed Kubernetes cluster using EC2 instances and kubeadm.

## Table of Contents

1. [Infrastructure Setup](#1-infrastructure-setup)
2. [Kubernetes Cluster Installation](#2-kubernetes-cluster-installation)
3. [Application Deployment](#3-application-deployment)
4. [LoadBalancer Configuration](#4-loadbalancer-configuration)
5. [RBAC vs ABAC Implementation](#5-rbac-vs-abac-implementation)
6. [Security and Best Practices](#6-security-and-best-practices)

---

## 1. Infrastructure Setup

### 1.1 EC2 Instance Requirements

**Minimum cluster setup:**
- 1 Control Plane node: t3.medium (2 vCPU, 4GB RAM)
- 2 Worker nodes: t3.small (2 vCPU, 2GB RAM)

### 1.2 Deployment Options

Choose one of the following approaches:

#### Option A: Terraform (Recommended)
#### Option B: Manual AWS CLI Setup

### 1.3 Option A: Terraform Deployment

**Prerequisites:**
```bash
# Install Terraform
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/

# Verify installation
terraform version

# Generate SSH key pair
ssh-keygen -t rsa -b 4096 -f ~/.ssh/id_rsa -N ""
```

**Deploy infrastructure:**
```bash
# Navigate to terraform directory
cd terraform/ec2-kubeadm

# Initialize Terraform
terraform init

# Review the plan
terraform plan

# Apply the configuration
terraform apply

# Get outputs
terraform output
```

**Connect to instances:**
```bash
# SSH to control plane
CONTROL_PLANE_IP=$(terraform output -raw control_plane_public_ip)
ssh -i ~/.ssh/id_rsa ubuntu@$CONTROL_PLANE_IP

# SSH to worker nodes
WORKER_IPS=($(terraform output -json worker_nodes_public_ips | jq -r '.[]'))
for ip in "${WORKER_IPS[@]}"; do
  echo "Worker node: $ip"
  ssh -i ~/.ssh/id_rsa ubuntu@$ip
done
```

### 1.4 Option B: Manual AWS CLI Setup

```bash
# Create security group
aws ec2 create-security-group \
  --group-name k8s-cluster-sg \
  --description "Kubernetes cluster security group"

# Get security group ID
SG_ID=$(aws ec2 describe-security-groups \
  --group-names k8s-cluster-sg \
  --query 'SecurityGroups[0].GroupId' \
  --output text)

# Configure security group rules
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 22 \
  --cidr 0.0.0.0/0

# Kubernetes API server
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 6443 \
  --source-group $SG_ID

# etcd server client API
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 2379-2380 \
  --source-group $SG_ID

# Kubelet API
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 10250 \
  --source-group $SG_ID

# NodePort services
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 30000-32767 \
  --cidr 0.0.0.0/0

# Pod network (Calico)
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 179 \
  --source-group $SG_ID

# HTTP/HTTPS for LoadBalancer
aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 80 \
  --cidr 0.0.0.0/0

aws ec2 authorize-security-group-ingress \
  --group-id $SG_ID \
  --protocol tcp \
  --port 443 \
  --cidr 0.0.0.0/0
```

### 1.3 Launch Instances

```bash
# Create key pair
aws ec2 create-key-pair \
  --key-name k8s-cluster-key \
  --query 'KeyMaterial' \
  --output text > k8s-cluster-key.pem

chmod 400 k8s-cluster-key.pem

# Launch control plane
CONTROL_PLANE_ID=$(aws ec2 run-instances \
  --image-id ami-0c02fb55956c7d316 \
  --count 1 \
  --instance-type t3.medium \
  --key-name k8s-cluster-key \
  --security-group-ids $SG_ID \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=k8s-control-plane},{Key=kubernetes.io/cluster/social-app,Value=owned}]' \
  --query 'Instances[0].InstanceId' \
  --output text)

# Launch worker nodes
for i in 1 2; do
  aws ec2 run-instances \
    --image-id ami-0c02fb55956c7d316 \
    --count 1 \
    --instance-type t3.small \
    --key-name k8s-cluster-key \
    --security-group-ids $SG_ID \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=k8s-worker-$i},{Key=kubernetes.io/cluster/social-app,Value=owned}]"
done

# Get instance IPs
aws ec2 describe-instances \
  --filters "Name=tag:Name,Values=k8s-*" \
  --query 'Reservations[].Instances[].[Tags[?Key==`Name`].Value|[0],PublicIpAddress,PrivateIpAddress]' \
  --output table
```

### 1.4 Configure IAM Roles

```bash
# Create IAM role for EC2 instances
cat <<EOF > k8s-node-trust-policy.json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ec2.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

aws iam create-role \
  --role-name K8sNodeRole \
  --assume-role-policy-document file://k8s-node-trust-policy.json

# Attach policies for cloud provider integration
aws iam attach-role-policy \
  --role-name K8sNodeRole \
  --policy-arn arn:aws:iam::aws:policy/AmazonEC2FullAccess

aws iam attach-role-policy \
  --role-name K8sNodeRole \
  --policy-arn arn:aws:iam::aws:policy/ElasticLoadBalancingFullAccess

# Create instance profile
aws iam create-instance-profile \
  --instance-profile-name K8sNodeInstanceProfile

aws iam add-role-to-instance-profile \
  --instance-profile-name K8sNodeInstanceProfile \
  --role-name K8sNodeRole

# Attach to instances
aws ec2 associate-iam-instance-profile \
  --instance-id $CONTROL_PLANE_ID \
  --iam-instance-profile Name=K8sNodeInstanceProfile
```

---

## 2. Kubernetes Cluster Installation

### 2.1 Prepare All Nodes

**Run on all nodes (control plane + workers):**

```bash
# SSH to each instance
ssh -i k8s-cluster-key.pem ubuntu@<INSTANCE_PUBLIC_IP>

# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
sudo apt install -y docker.io
sudo systemctl enable docker
sudo systemctl start docker
sudo usermod -aG docker ubuntu

# Install kubeadm, kubelet, kubectl
sudo apt update
sudo apt install -y apt-transport-https ca-certificates curl
curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-archive-keyring.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes-archive-keyring.gpg] https://apt.kubernetes.io/ kubernetes-xenial main" | sudo tee /etc/apt/sources.list.d/kubernetes.list

sudo apt update
sudo apt install -y kubelet kubeadm kubectl
sudo apt-mark hold kubelet kubeadm kubectl

# Configure Docker daemon
sudo mkdir -p /etc/docker
cat <<EOF | sudo tee /etc/docker/daemon.json
{
  "exec-opts": ["native.cgroupdriver=systemd"],
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "100m"
  },
  "storage-driver": "overlay2"
}
EOF

sudo systemctl restart docker
sudo systemctl enable docker

# Disable swap
sudo swapoff -a
sudo sed -i '/ swap / s/^\(.*\)$/#\1/g' /etc/fstab

# Configure kubelet
echo 'KUBELET_EXTRA_ARGS="--cloud-provider=aws"' | sudo tee /etc/default/kubelet
sudo systemctl restart kubelet
```

### 2.2 Initialize Control Plane

**On control plane node only:**

```bash
# Get private IP of control plane
PRIVATE_IP=$(curl -s http://169.254.169.254/latest/meta-data/local-ipv4)

# Initialize cluster
sudo kubeadm init \
  --apiserver-advertise-address=$PRIVATE_IP \
  --apiserver-cert-extra-sans=$PRIVATE_IP \
  --node-name=$(hostname -f) \
  --pod-network-cidr=192.168.0.0/16 \
  --cloud-provider=aws

# Configure kubectl
mkdir -p $HOME/.kube
sudo cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
sudo chown $(id -u):$(id -g) $HOME/.kube/config

# Save join command
kubeadm token create --print-join-command > join-command.txt
```

### 2.3 Install CNI Plugin

```bash
# Install Calico
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.26.1/manifests/calico.yaml

# Wait for Calico pods
kubectl wait --for=condition=ready pod -l k8s-app=calico-node -n kube-system --timeout=300s
```

### 2.4 Join Worker Nodes

**On each worker node:**

```bash
# Copy join command from control plane and run with sudo
sudo $(cat join-command.txt) --cloud-provider=aws

# Verify from control plane
kubectl get nodes
```

### 2.5 Install AWS Cloud Controller Manager

```bash
# Install AWS cloud controller manager
kubectl apply -f https://raw.githubusercontent.com/kubernetes/cloud-provider-aws/master/manifests/rbac.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/cloud-provider-aws/master/manifests/aws-cloud-controller-manager-daemonset.yaml

# Verify installation
kubectl get pods -n kube-system -l app=aws-cloud-controller-manager
```

---

## 3. Application Deployment

### 3.1 Build and Push Images

```bash
# Install Docker on local machine and build images
cd services/auth-service
docker build -t your-registry/auth-service:1.0 .
docker push your-registry/auth-service:1.0

cd ../posts-service
docker build -t your-registry/posts-service:1.0 .
docker push your-registry/posts-service:1.0

cd ../comments-service
docker build -t your-registry/comments-service:1.0 .
docker push your-registry/comments-service:1.0

cd ../frontend-service
docker build -t your-registry/frontend-service:1.0 .
docker push your-registry/frontend-service:1.0
```

### 3.2 Deploy Database

```bash
# Create namespace
kubectl create namespace social-app

# Deploy PostgreSQL
kubectl apply -f - <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: postgres-secret
  namespace: social-app
type: Opaque
data:
  password: cG9zdGdyZXM=  # base64 encoded 'postgres'
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: postgres-config
  namespace: social-app
data:
  POSTGRES_DB: postgres
  POSTGRES_USER: postgres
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
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: POSTGRES_DB
          valueFrom:
            configMapKeyRef:
              name: postgres-config
              key: POSTGRES_DB
        volumeMounts:
        - name: postgres-storage
          mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
  - metadata:
      name: postgres-storage
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 10Gi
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
```

### 3.3 Deploy Application Services

```bash
# Deploy auth service
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth
  namespace: social-app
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
        image: your-registry/auth-service:1.0
        ports:
        - containerPort: 4200
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: JWT_SECRET
          value: your-jwt-secret
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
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
EOF

# Deploy posts service
kubectl apply -f - <<EOF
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
        image: your-registry/posts-service:1.0
        ports:
        - containerPort: 4000
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: JWT_SECRET
          value: your-jwt-secret
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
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

# Deploy comments service
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: comments
  namespace: social-app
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
        image: your-registry/comments-service:1.0
        ports:
        - containerPort: 4100
        env:
        - name: DB_HOST
          value: postgres.social-app.svc.cluster.local
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        - name: JWT_SECRET
          value: your-jwt-secret
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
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
EOF
```

---

## 4. LoadBalancer Configuration

### 4.1 Deploy Frontend with LoadBalancer

```bash
# Deploy frontend service with LoadBalancer
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: frontend
  namespace: social-app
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
        image: your-registry/frontend-service:1.0
        ports:
        - containerPort: 3000
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
---
apiVersion: v1
kind: Service
metadata:
  name: frontend-lb
  namespace: social-app
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
    service.beta.kubernetes.io/aws-load-balancer-cross-zone-load-balancing-enabled: "true"
spec:
  type: LoadBalancer
  ports:
  - port: 80
    targetPort: 3000
  selector:
    app: frontend
EOF

# Get LoadBalancer URL
kubectl get svc frontend-lb -n social-app
# Wait for EXTERNAL-IP to be assigned
```

### 4.2 Configure Ingress for API Services

```bash
# Install NGINX Ingress Controller
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.8.2/deploy/static/provider/aws/deploy.yaml

# Wait for ingress controller
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

# Create ingress for API services
kubectl apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api-ingress
  namespace: social-app
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
    service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
spec:
  ingressClassName: nginx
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
EOF

# Get ingress LoadBalancer URL
kubectl get svc ingress-nginx-controller -n ingress-nginx
```

---

## 5. RBAC vs ABAC Implementation

### 5.1 Understanding RBAC vs ABAC

**RBAC (Role-Based Access Control):**
- Access based on user roles
- Simpler to implement and manage
- Good for most organizational structures
- Kubernetes native support

**ABAC (Attribute-Based Access Control):**
- Access based on attributes (user, resource, environment)
- More flexible and granular
- Complex to implement
- Better for dynamic environments

### 5.2 When to Use Which

| Scenario | Recommended | Reason |
|----------|-------------|---------|
| Team-based access | RBAC | Clear role boundaries |
| Multi-tenant environments | ABAC | Flexible attribute-based isolation |
| Simple permissions | RBAC | Easier to manage |
| Complex business rules | ABAC | Supports complex conditions |
| Kubernetes-native | RBAC | Built-in support |

### 5.3 RBAC Implementation

#### Create Service Accounts and Roles

```bash
# Create service accounts for different roles
kubectl create serviceaccount app-developer -n social-app
kubectl create serviceaccount app-operator -n social-app
kubectl create serviceaccount app-viewer -n social-app

# Create ClusterRole for developers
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
EOF

# Create Role for operators
kubectl apply -f - <<EOF
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: social-app
  name: operator-role
rules:
- apiGroups: [""]
  resources: ["*"]
  verbs: ["*"]
- apiGroups: ["apps"]
  resources: ["*"]
  verbs: ["*"]
- apiGroups: ["networking.k8s.io"]
  resources: ["*"]
  verbs: ["*"]
EOF

# Create Role for viewers
kubectl apply -f - <<EOF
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
EOF

# Bind roles to service accounts
kubectl create rolebinding developer-binding \
  --role=developer-role \
  --serviceaccount=social-app:app-developer \
  -n social-app

kubectl create rolebinding operator-binding \
  --role=operator-role \
  --serviceaccount=social-app:app-operator \
  -n social-app

kubectl create rolebinding viewer-binding \
  --role=viewer-role \
  --serviceaccount=social-app:app-viewer \
  -n social-app
```

#### Test RBAC

```bash
# Get service account tokens
DEV_TOKEN=$(kubectl create token app-developer -n social-app)
OPERATOR_TOKEN=$(kubectl create token app-operator -n social-app)
VIEWER_TOKEN=$(kubectl create token app-viewer -n social-app)

# Test developer permissions
kubectl --token=$DEV_TOKEN get pods -n social-app  # Should work
kubectl --token=$DEV_TOKEN delete pod postgres-0 -n social-app  # Should fail (StatefulSet)

# Test viewer permissions
kubectl --token=$VIEWER_TOKEN get pods -n social-app  # Should work
kubectl --token=$VIEWER_TOKEN delete pod auth-xxx -n social-app  # Should fail

# Test operator permissions
kubectl --token=$OPERATOR_TOKEN get pods -n social-app  # Should work
kubectl --token=$OPERATOR_TOKEN delete pod auth-xxx -n social-app  # Should work
```

### 5.4 ABAC Implementation

#### Enable ABAC

```bash
# Create ABAC policy file on control plane
sudo mkdir -p /etc/kubernetes/abac
sudo tee /etc/kubernetes/abac/policy.json <<EOF
{"apiVersion": "abac.authorization.kubernetes.io/v1beta1", "kind": "Policy", "spec": {"user": "alice", "namespace": "social-app", "resource": "pods", "readonly": true}}
{"apiVersion": "abac.authorization.kubernetes.io/v1beta1", "kind": "Policy", "spec": {"user": "bob", "namespace": "social-app", "resource": "*", "nonResourcePath": "*"}}
{"apiVersion": "abac.authorization.kubernetes.io/v1beta1", "kind": "Policy", "spec": {"group": "developers", "namespace": "social-app", "resource": "deployments", "readonly": false}}
{"apiVersion": "abac.authorization.kubernetes.io/v1beta1", "kind": "Policy", "spec": {"user": "*", "namespace": "social-app", "resource": "services", "readonly": true, "condition": {"StringEquals": {"environment": "production"}}}}
EOF

# Update kube-apiserver configuration
sudo cp /etc/kubernetes/manifests/kube-apiserver.yaml /etc/kubernetes/manifests/kube-apiserver.yaml.backup

# Add ABAC authorization mode
sudo sed -i 's/--authorization-mode=Node,RBAC/--authorization-mode=Node,RBAC,ABAC/' /etc/kubernetes/manifests/kube-apiserver.yaml

# Add ABAC policy file
sudo sed -i '/--authorization-mode/a\    - --authorization-policy-file=/etc/kubernetes/abac/policy.json' /etc/kubernetes/manifests/kube-apiserver.yaml

# Add volume mount
sudo sed -i '/volumeMounts:/a\    - mountPath: /etc/kubernetes/abac\n      name: abac-policy\n      readOnly: true' /etc/kubernetes/manifests/kube-apiserver.yaml

# Add volume
sudo sed -i '/volumes:/a\  - hostPath:\n      path: /etc/kubernetes/abac\n      type: DirectoryOrCreate\n    name: abac-policy' /etc/kubernetes/manifests/kube-apiserver.yaml

# Wait for API server to restart
sleep 30
kubectl get nodes
```

#### Create Users with Certificates

```bash
# Create user certificates
openssl genrsa -out alice.key 2048
openssl req -new -key alice.key -out alice.csr -subj "/CN=alice/O=developers"

# Sign certificate
sudo openssl x509 -req -in alice.csr -CA /etc/kubernetes/pki/ca.crt -CAkey /etc/kubernetes/pki/ca.key -CAcreateserial -out alice.crt -days 365

# Create kubeconfig for alice
kubectl config set-cluster kubernetes --certificate-authority=/etc/kubernetes/pki/ca.crt --server=https://$(hostname -I | awk '{print $1}'):6443 --kubeconfig=alice.kubeconfig

kubectl config set-credentials alice --client-certificate=alice.crt --client-key=alice.key --kubeconfig=alice.kubeconfig

kubectl config set-context alice-context --cluster=kubernetes --user=alice --namespace=social-app --kubeconfig=alice.kubeconfig

kubectl config use-context alice-context --kubeconfig=alice.kubeconfig
```

#### Test ABAC

```bash
# Test alice permissions (read-only pods)
kubectl --kubeconfig=alice.kubeconfig get pods -n social-app  # Should work
kubectl --kubeconfig=alice.kubeconfig delete pod auth-xxx -n social-app  # Should fail

# Test with environment attribute
kubectl --kubeconfig=alice.kubeconfig get services -n social-app  # May work based on environment
```

### 5.5 Application-Level RBAC

#### Implement JWT-based RBAC in Services

```javascript
// auth-service enhancement for role-based tokens
// Add to services/auth-service/server.js

const generateToken = (user, roles = ['user']) => {
  return jwt.sign(
    { 
      userId: user.id, 
      username: user.username,
      roles: roles,
      permissions: getRolePermissions(roles)
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
};

const getRolePermissions = (roles) => {
  const permissions = {
    admin: ['posts:create', 'posts:delete:any', 'comments:delete:any', 'users:manage'],
    moderator: ['posts:delete:own', 'comments:delete:any'],
    user: ['posts:create', 'posts:delete:own', 'comments:create', 'comments:delete:own']
  };
  
  return roles.flatMap(role => permissions[role] || []);
};

// Middleware for permission checking
const requirePermission = (permission) => {
  return (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'No token provided' });
    
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (!decoded.permissions.includes(permission)) {
        return res.status(403).json({ error: 'Insufficient permissions' });
      }
      req.user = decoded;
      next();
    } catch (error) {
      res.status(401).json({ error: 'Invalid token' });
    }
  };
};

// Usage in routes
app.delete('/posts/:id', requirePermission('posts:delete:own'), async (req, res) => {
  // Implementation
});
```

---

## 6. Security and Best Practices

### 6.1 Network Policies

```bash
# Create network policy to isolate database
kubectl apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: postgres-network-policy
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
```

### 6.2 Pod Security Standards

```bash
# Apply pod security standards
kubectl label namespace social-app pod-security.kubernetes.io/enforce=restricted
kubectl label namespace social-app pod-security.kubernetes.io/audit=restricted
kubectl label namespace social-app pod-security.kubernetes.io/warn=restricted
```

### 6.3 Resource Quotas

```bash
# Create resource quota
kubectl apply -f - <<EOF
apiVersion: v1
kind: ResourceQuota
metadata:
  name: social-app-quota
  namespace: social-app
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
```

### 6.4 Monitoring and Logging

```bash
# Deploy monitoring stack
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace

# Access Grafana
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring
# Login: admin/prom-operator
```

---

## Testing the Deployment

### Verify Application

```bash
# Get LoadBalancer URLs
FRONTEND_URL=$(kubectl get svc frontend-lb -n social-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
API_URL=$(kubectl get svc ingress-nginx-controller -n ingress-nginx -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Frontend: http://$FRONTEND_URL"
echo "API: http://$API_URL"

# Test API endpoints
curl http://$API_URL/api/auth/health
curl http://$API_URL/api/posts
curl http://$API_URL/api/comments?postId=1

# Test frontend
curl http://$FRONTEND_URL
```

### Load Testing

```bash
# Install hey for load testing
wget https://hey-release.s3.us-east-2.amazonaws.com/hey_linux_amd64
chmod +x hey_linux_amd64
sudo mv hey_linux_amd64 /usr/local/bin/hey

# Load test
hey -n 1000 -c 10 http://$API_URL/api/auth/health
```

---

## Cleanup

```bash
# Delete Kubernetes resources
kubectl delete namespace social-app
kubectl delete namespace monitoring

# Terminate EC2 instances
aws ec2 terminate-instances --instance-ids $(aws ec2 describe-instances --filters "Name=tag:Name,Values=k8s-*" --query 'Reservations[].Instances[].InstanceId' --output text)

# Delete security group
aws ec2 delete-security-group --group-id $SG_ID

# Delete IAM resources
aws iam remove-role-from-instance-profile --instance-profile-name K8sNodeInstanceProfile --role-name K8sNodeRole
aws iam delete-instance-profile --instance-profile-name K8sNodeInstanceProfile
aws iam detach-role-policy --role-name K8sNodeRole --policy-arn arn:aws:iam::aws:policy/AmazonEC2FullAccess
aws iam detach-role-policy --role-name K8sNodeRole --policy-arn arn:aws:iam::aws:policy/ElasticLoadBalancingFullAccess
aws iam delete-role --role-name K8sNodeRole

# Delete key pair
aws ec2 delete-key-pair --key-name k8s-cluster-key
rm k8s-cluster-key.pem
```

This guide provides a complete production-ready deployment of the social media microservices application on EC2 instances with kubeadm, including proper RBAC/ABAC implementation and AWS LoadBalancer integration.