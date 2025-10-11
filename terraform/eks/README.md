# EKS Terraform Configuration

This Terraform configuration creates a production-ready Amazon EKS cluster with all necessary AWS integrations.

## Architecture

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

## Resources Created

### Networking
- **VPC**: Custom VPC with DNS support
- **Subnets**: 2 public + 2 private subnets across AZs
- **NAT Gateways**: For private subnet internet access
- **Route Tables**: Proper routing configuration

### EKS Cluster
- **EKS Cluster**: Managed Kubernetes control plane
- **Node Group**: Managed worker nodes in private subnets
- **IAM Roles**: Cluster and node group service roles
- **Security Groups**: Automatic EKS security groups

### Add-ons
- **VPC CNI**: Pod networking
- **CoreDNS**: Cluster DNS
- **kube-proxy**: Network proxy
- **EBS CSI Driver**: Persistent volume support

### Container Registry
- **ECR Repositories**: For application images

## Prerequisites

1. **AWS CLI configured** with appropriate permissions
2. **Terraform installed** (>= 1.0)
3. **kubectl installed** for cluster management

## Usage

### 1. Deploy Infrastructure

```bash
# Navigate to terraform directory
cd terraform/eks

# Initialize Terraform
terraform init

# Review the plan
terraform plan

# Deploy the cluster
terraform apply
```

### 2. Configure kubectl

```bash
# Update kubeconfig
aws eks update-kubeconfig --region us-west-2 --name social-app-cluster

# Verify cluster access
kubectl get nodes
kubectl get pods -A
```

### 3. Build and Push Images

```bash
# Get ECR repository URLs
terraform output ecr_repository_urls

# Login to ECR
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin $(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com

# Build and push images (example for auth service)
ECR_REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-west-2.amazonaws.com
cd ../../services/auth-service
docker build -t $ECR_REGISTRY/social-app/auth-service:1.0 .
docker push $ECR_REGISTRY/social-app/auth-service:1.0
```

### 4. Deploy Applications

Follow the application deployment steps from the main EKS guide.

### 5. Cleanup

```bash
# Destroy all resources
terraform destroy
```

## Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `aws_region` | AWS region | `us-west-2` |
| `cluster_name` | EKS cluster name | `social-app-cluster` |
| `kubernetes_version` | Kubernetes version | `1.28` |
| `vpc_cidr` | VPC CIDR block | `10.0.0.0/16` |
| `node_instance_type` | Node instance type | `t3.medium` |
| `desired_capacity` | Desired number of nodes | `3` |
| `max_capacity` | Maximum number of nodes | `6` |
| `min_capacity` | Minimum number of nodes | `2` |

## Outputs

| Output | Description |
|--------|-------------|
| `cluster_endpoint` | EKS cluster endpoint |
| `cluster_name` | EKS cluster name |
| `cluster_arn` | EKS cluster ARN |
| `ecr_repository_urls` | ECR repository URLs |
| `kubectl_config_command` | kubectl configuration command |

## Features

### High Availability
- Multi-AZ deployment
- Managed control plane
- Auto Scaling Groups

### Security
- Private worker nodes
- IAM roles for service accounts (IRSA)
- VPC security groups
- Network isolation

### Monitoring
- CloudWatch logging enabled
- Container Insights ready
- Prometheus/Grafana compatible

### Scalability
- Horizontal Pod Autoscaler support
- Cluster Autoscaler ready
- Managed node groups

## Cost Estimation

Approximate monthly costs (us-west-2):
- EKS cluster: ~$73
- Worker nodes (3x t3.medium): ~$95
- NAT Gateways (2x): ~$45
- EBS volumes: ~$10
- **Total**: ~$223/month

## Add-ons Installation

After cluster creation, install additional components:

```bash
# AWS Load Balancer Controller
helm repo add eks https://aws.github.io/eks-charts
helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
  -n kube-system \
  --set clusterName=social-app-cluster

# Cluster Autoscaler
kubectl apply -f https://raw.githubusercontent.com/kubernetes/autoscaler/master/cluster-autoscaler/cloudprovider/aws/examples/cluster-autoscaler-autodiscover.yaml

# Metrics Server (if not already installed)
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

## Troubleshooting

### Common Issues

1. **Node group creation fails**
   ```bash
   # Check IAM permissions
   aws iam get-role --role-name social-app-cluster-node-role
   ```

2. **Pods stuck in pending**
   ```bash
   # Check node capacity
   kubectl describe nodes
   kubectl get pods -o wide
   ```

3. **ECR access denied**
   ```bash
   # Verify ECR permissions
   aws ecr describe-repositories
   ```

### Useful Commands

```bash
# Check cluster status
aws eks describe-cluster --name social-app-cluster

# View node group details
aws eks describe-nodegroup --cluster-name social-app-cluster --nodegroup-name social-app-cluster-nodes

# Check add-on status
aws eks list-addons --cluster-name social-app-cluster
```