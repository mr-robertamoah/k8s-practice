# Lesson 07: EC2 Self-Managed Kubernetes Deployment

**Duration:** 4 hours  
**Difficulty:** Advanced  
**Prerequisites:** Lesson 06 completed, AWS account

## 🎯 Learning Objectives

- Deploy self-managed Kubernetes cluster on EC2 using Terraform
- Understand kubeadm cluster initialization process
- Implement AWS cloud provider integration
- Configure LoadBalancer services with AWS ELB
- Apply RBAC and security best practices
- Deploy the social media application in production

## 📋 Topics Covered

This lesson implements the EC2-KUBEADM-DEPLOYMENT.md using Terraform:
- Infrastructure as Code with Terraform
- Self-managed Kubernetes with kubeadm
- AWS cloud provider integration
- Production security and monitoring

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        AWS VPC (10.0.0.0/16)                   │
│                                                                 │
│  ┌─────────────────┐              ┌─────────────────────────────┐ │
│  │  Public Subnet  │              │     Public Subnet           │ │
│  │  10.0.1.0/24    │              │     10.0.2.0/24             │ │
│  │                 │              │                             │ │
│  │ ┌─────────────┐ │              │ ┌─────────────┐             │ │
│  │ │Control Plane│ │              │ │ Worker Node │             │ │
│  │ │   t3.medium │ │              │ │  t3.small   │             │ │
│  │ └─────────────┘ │              │ └─────────────┘             │ │
│  └─────────────────┘              │ ┌─────────────┐             │ │
│                                   │ │ Worker Node │             │ │
│                                   │ │  t3.small   │             │ │
│                                   │ └─────────────┘             │ │
│                                   └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

## 🛠️ Prerequisites Setup

### Install Terraform

```bash
# Install Terraform
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/

# Verify installation
terraform version
```

### Configure AWS Credentials

```bash
# Install AWS CLI (if not already installed)
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Configure AWS credentials
aws configure
# Enter your AWS Access Key ID, Secret Access Key, Region (us-west-2), and output format (json)

# Verify configuration
aws sts get-caller-identity
```

### Generate SSH Key Pair

```bash
# Generate SSH key pair for EC2 access
ssh-keygen -t rsa -b 4096 -f ~/.ssh/k8s-cluster -N ""

# Verify key creation
ls -la ~/.ssh/k8s-cluster*
```

## 🚀 Infrastructure Deployment

### Step 1: Deploy Infrastructure with Terraform

```bash
# Navigate to terraform directory
cd ~/k8s-practice/terraform/ec2-kubeadm

# Initialize Terraform
terraform init

# Review the planned infrastructure
terraform plan

# Deploy infrastructure
terraform apply

# Note the outputs
terraform output
```

### Step 2: Connect to Instances

```bash
# Get instance IPs from Terraform output
CONTROL_PLANE_IP=$(terraform output -raw control_plane_public_ip)
WORKER_IPS=($(terraform output -json worker_nodes_public_ips | jq -r '.[]'))

echo "Control Plane: $CONTROL_PLANE_IP"
echo "Worker Nodes: ${WORKER_IPS[@]}"

# Test SSH connectivity
ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP "echo 'Control plane accessible'"
```

## ⚙️ Kubernetes Cluster Setup

### Step 3: Prepare All Nodes

**Run on all nodes (control plane + workers):**

```bash
# Create setup script
cat <<'EOF' > setup-node.sh
#!/bin/bash
set -e

echo "=== Updating system ==="
sudo apt update && sudo apt upgrade -y

echo "=== Installing Docker ==="
sudo apt install -y docker.io
sudo systemctl enable docker
sudo systemctl start docker
sudo usermod -aG docker ubuntu

echo "=== Installing Kubernetes components ==="
sudo apt update
sudo apt install -y apt-transport-https ca-certificates curl
curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-archive-keyring.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes-archive-keyring.gpg] https://apt.kubernetes.io/ kubernetes-xenial main" | sudo tee /etc/apt/sources.list.d/kubernetes.list

sudo apt update
sudo apt install -y kubelet kubeadm kubectl
sudo apt-mark hold kubelet kubeadm kubectl

echo "=== Configuring Docker daemon ==="
sudo mkdir -p /etc/docker
cat <<EOD | sudo tee /etc/docker/daemon.json
{
  "exec-opts": ["native.cgroupdriver=systemd"],
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "100m"
  },
  "storage-driver": "overlay2"
}
EOD

sudo systemctl restart docker
sudo systemctl enable docker

echo "=== Disabling swap ==="
sudo swapoff -a
sudo sed -i '/ swap / s/^\(.*\)$/#\1/g' /etc/fstab

echo "=== Configuring kubelet ==="
echo 'KUBELET_EXTRA_ARGS="--cloud-provider=aws"' | sudo tee /etc/default/kubelet
sudo systemctl restart kubelet

echo "=== Node setup complete ==="
EOF

chmod +x setup-node.sh

# Copy and run on control plane
scp -i ~/.ssh/k8s-cluster setup-node.sh ubuntu@$CONTROL_PLANE_IP:~/
ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP "bash setup-node.sh"

# Copy and run on worker nodes
for ip in "${WORKER_IPS[@]}"; do
  echo "Setting up worker node: $ip"
  scp -i ~/.ssh/k8s-cluster setup-node.sh ubuntu@$ip:~/
  ssh -i ~/.ssh/k8s-cluster ubuntu@$ip "bash setup-node.sh"
done
```

### Step 4: Initialize Control Plane

```bash
# SSH to control plane
ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP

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
cat join-command.txt

# Install Calico CNI
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.26.1/manifests/calico.yaml

# Wait for Calico pods
kubectl wait --for=condition=ready pod -l k8s-app=calico-node -n kube-system --timeout=300s

# Verify control plane
kubectl get nodes
kubectl get pods -n kube-system
```

### Step 5: Join Worker Nodes

```bash
# Get join command from control plane
JOIN_COMMAND=$(ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP "cat join-command.txt")

# Join each worker node
for ip in "${WORKER_IPS[@]}"; do
  echo "Joining worker node: $ip"
  ssh -i ~/.ssh/k8s-cluster ubuntu@$ip "sudo $JOIN_COMMAND --cloud-provider=aws"
done

# Verify from control plane
ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP "kubectl get nodes"
```

### Step 6: Install AWS Cloud Controller Manager

```bash
# SSH to control plane
ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP

# Install AWS cloud controller manager
kubectl apply -f https://raw.githubusercontent.com/kubernetes/cloud-provider-aws/master/manifests/rbac.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/cloud-provider-aws/master/manifests/aws-cloud-controller-manager-daemonset.yaml

# Verify installation
kubectl get pods -n kube-system -l app=aws-cloud-controller-manager

# Wait for all nodes to be ready
kubectl wait --for=condition=ready nodes --all --timeout=300s
```

## 📦 Application Deployment

### Step 7: Copy kubeconfig Locally

```bash
# Copy kubeconfig from control plane to local machine
scp -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP:~/.kube/config ~/.kube/config-ec2

# Update kubeconfig to use public IP
sed -i "s/$(ssh -i ~/.ssh/k8s-cluster ubuntu@$CONTROL_PLANE_IP "curl -s http://169.254.169.254/latest/meta-data/local-ipv4")/$CONTROL_PLANE_IP/g" ~/.kube/config-ec2

# Set KUBECONFIG
export KUBECONFIG=~/.kube/config-ec2

# Verify connection
kubectl get nodes
```

### Step 8: Build and Push Images

```bash
# Create ECR repositories
aws ecr create-repository --repository-name social-app/auth-service --region us-west-2
aws ecr create-repository --repository-name social-app/posts-service --region us-west-2
aws ecr create-repository --repository-name social-app/comments-service --region us-west-2
aws ecr create-repository --repository-name social-app/frontend-service --region us-west-2

# Get ECR login token
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

# Build and push images
ECR_REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

cd ~/k8s-practice

for service in auth posts comments frontend; do
  echo "Building ${service}-service..."
  cd services/${service}-service
  docker build -t $ECR_REGISTRY/social-app/${service}-service:1.0 .
  docker push $ECR_REGISTRY/social-app/${service}-service:1.0
  cd ../..
done
```

### Step 9: Deploy Application

```bash
# Create namespace
kubectl create namespace social-app

# Update image references in manifests
find k8s/ -name "*.yaml" -exec sed -i "s|auth-service:1.0|$ECR_REGISTRY/social-app/auth-service:1.0|g" {} \;
find k8s/ -name "*.yaml" -exec sed -i "s|posts-service:1.0|$ECR_REGISTRY/social-app/posts-service:1.0|g" {} \;
find k8s/ -name "*.yaml" -exec sed -i "s|comments-service:1.0|$ECR_REGISTRY/social-app/comments-service:1.0|g" {} \;
find k8s/ -name "*.yaml" -exec sed -i "s|frontend-service:1.0|$ECR_REGISTRY/social-app/frontend-service:1.0|g" {} \;

# Deploy PostgreSQL
kubectl apply -f k8s/postgres-secrets.yaml -n social-app
kubectl apply -f k8s/jwt-secret.yaml -n social-app
kubectl apply -f k8s/postgres-service.yaml -n social-app
kubectl apply -f k8s/postgres-statefulset.yaml -n social-app

# Wait for PostgreSQL
kubectl wait --for=condition=ready pod postgres-0 -n social-app --timeout=300s

# Initialize database
kubectl apply -f k8s/postgres-init-job.yaml -n social-app
kubectl wait --for=condition=complete job/postgres-init -n social-app --timeout=120s

# Deploy application services
kubectl apply -f k8s/auth-deployment.yaml -n social-app
kubectl apply -f k8s/auth-service.yaml -n social-app
kubectl apply -f k8s/posts-deployment.yaml -n social-app
kubectl apply -f k8s/posts-service.yaml -n social-app
kubectl apply -f k8s/comments-deployment.yaml -n social-app
kubectl apply -f k8s/comments-service.yaml -n social-app
kubectl apply -f k8s/frontend-deployment.yaml -n social-app
kubectl apply -f k8s/frontend-service.yaml -n social-app

# Verify deployments
kubectl get pods -n social-app
kubectl get svc -n social-app
```

## 🌐 LoadBalancer Configuration

### Step 10: Deploy Frontend with LoadBalancer

```bash
# Create LoadBalancer service for frontend
cat <<EOF > frontend-lb.yaml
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

kubectl apply -f frontend-lb.yaml

# Wait for LoadBalancer to be provisioned
kubectl get svc frontend-lb -n social-app -w
# Wait for EXTERNAL-IP to be assigned (may take 2-3 minutes)
```

### Step 11: Install NGINX Ingress Controller

```bash
# Install NGINX Ingress Controller
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.8.2/deploy/static/provider/aws/deploy.yaml

# Wait for ingress controller
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

# Create ingress for API services
cat <<EOF > api-ingress.yaml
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

kubectl apply -f api-ingress.yaml

# Get ingress LoadBalancer URL
kubectl get svc ingress-nginx-controller -n ingress-nginx
```

## 🔐 Security Implementation

### Step 12: Implement RBAC

```bash
# Create service accounts for different roles
kubectl create serviceaccount app-developer -n social-app
kubectl create serviceaccount app-operator -n social-app
kubectl create serviceaccount app-viewer -n social-app

# Create roles
cat <<EOF > rbac-roles.yaml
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
EOF

kubectl apply -f rbac-roles.yaml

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

### Step 13: Test RBAC

```bash
# Get service account tokens
DEV_TOKEN=$(kubectl create token app-developer -n social-app)
OPERATOR_TOKEN=$(kubectl create token app-operator -n social-app)
VIEWER_TOKEN=$(kubectl create token app-viewer -n social-app)

# Test developer permissions
kubectl --token=$DEV_TOKEN get pods -n social-app  # Should work
kubectl --token=$DEV_TOKEN delete statefulset postgres -n social-app 2>/dev/null || echo "Access denied (expected)"

# Test viewer permissions
kubectl --token=$VIEWER_TOKEN get pods -n social-app  # Should work
kubectl --token=$VIEWER_TOKEN delete pod -l app=auth -n social-app 2>/dev/null || echo "Access denied (expected)"

# Test operator permissions
kubectl --token=$OPERATOR_TOKEN get pods -n social-app  # Should work
kubectl --token=$OPERATOR_TOKEN get secrets -n social-app  # Should work
```

## 🧪 Testing and Validation

### Step 14: Test Application Functionality

```bash
# Get LoadBalancer URLs
FRONTEND_URL=$(kubectl get svc frontend-lb -n social-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
API_URL=$(kubectl get svc ingress-nginx-controller -n ingress-nginx -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Frontend: http://$FRONTEND_URL"
echo "API: http://$API_URL"

# Test API endpoints
curl http://$API_URL/api/auth/health
curl http://$API_URL/api/posts/health
curl http://$API_URL/api/comments/health

# Test user registration
curl -X POST http://$API_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","email":"test@example.com","password":"password123"}'

# Test user login
TOKEN=$(curl -s -X POST http://$API_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' | jq -r '.token')

# Create a post
curl -X POST http://$API_URL/api/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"EC2 K8s Post","body":"Posted from EC2 Kubernetes cluster!"}'

# Get posts
curl http://$API_URL/api/posts | jq

# Test frontend
curl -I http://$FRONTEND_URL
```

### Step 15: Load Testing

```bash
# Install hey for load testing
wget https://hey-release.s3.us-east-2.amazonaws.com/hey_linux_amd64
chmod +x hey_linux_amd64
sudo mv hey_linux_amd64 /usr/local/bin/hey

# Load test the application
hey -n 1000 -c 10 http://$API_URL/api/auth/health

# Monitor cluster during load test
kubectl top nodes
kubectl top pods -n social-app
```

## 📊 Monitoring Setup

### Step 16: Install Monitoring Stack

```bash
# Install Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Add Prometheus Helm repo
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# Install Prometheus stack
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --create-namespace \
  --set grafana.adminPassword=admin123

# Wait for deployment
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=300s

# Port forward to access Grafana
kubectl port-forward svc/monitoring-grafana 3000:80 -n monitoring &

echo "Grafana: http://localhost:3000 (admin/admin123)"
```

## ✅ Verification Checklist

- [ ] Terraform infrastructure deployed successfully
- [ ] Kubernetes cluster initialized with kubeadm
- [ ] All nodes joined and ready
- [ ] AWS cloud provider integration working
- [ ] Application deployed with ECR images
- [ ] LoadBalancer services provisioned
- [ ] RBAC implemented and tested
- [ ] Monitoring stack operational
- [ ] Load testing completed successfully

## 🧹 Cleanup

### Step 17: Cleanup Resources

```bash
# Delete Kubernetes resources
kubectl delete namespace social-app
kubectl delete namespace monitoring
helm uninstall monitoring -n monitoring 2>/dev/null || true

# Destroy Terraform infrastructure
cd ~/k8s-practice/terraform/ec2-kubeadm
terraform destroy

# Delete ECR repositories
aws ecr delete-repository --repository-name social-app/auth-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/posts-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/comments-service --force --region us-west-2
aws ecr delete-repository --repository-name social-app/frontend-service --force --region us-west-2

# Clean up local files
rm -f ~/.kube/config-ec2
rm -f ~/k8s-practice/terraform/ec2-kubeadm/*.yaml
```

## 🎯 Key Takeaways

1. **Infrastructure as Code:**
   - Terraform provides reproducible infrastructure
   - Version control for infrastructure changes
   - Consistent environments across teams

2. **Self-managed Kubernetes:**
   - Full control over cluster configuration
   - Understanding of Kubernetes internals
   - Custom networking and security policies

3. **AWS Integration:**
   - Cloud provider enables LoadBalancer services
   - IAM roles provide secure access to AWS services
   - ECR provides secure container registry

4. **Production Considerations:**
   - RBAC provides security boundaries
   - Monitoring enables operational visibility
   - Load testing validates performance

## 📚 Additional Resources

- [Terraform AWS Provider](https://registry.terraform.io/providers/hashicorp/aws/latest/docs)
- [kubeadm Documentation](https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/)
- [AWS Cloud Provider](https://kubernetes.io/docs/concepts/cluster-administration/cloud-providers/)

## ➡️ Next Steps

You've successfully deployed a production-ready self-managed Kubernetes cluster! 

**Compare with managed approach:**

```bash
cd ../08-eks-deployment
cat README.md
```

**Lesson 08: EKS Deployment** will show you how AWS EKS simplifies cluster management while providing enterprise features.