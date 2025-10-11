# EC2 Kubeadm Terraform Configuration

This Terraform configuration creates a self-managed Kubernetes cluster on EC2 instances using kubeadm.

## Architecture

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

## Resources Created

- **VPC**: Custom VPC with DNS support
- **Subnets**: 2 public subnets across AZs
- **Internet Gateway**: For internet access
- **Security Group**: Kubernetes-specific ports
- **EC2 Instances**: 1 control plane + 2 worker nodes
- **IAM Roles**: For cloud provider integration
- **Key Pair**: For SSH access

## Prerequisites

1. **AWS CLI configured** with appropriate permissions
2. **Terraform installed** (>= 1.0)
3. **SSH key pair** generated

```bash
# Generate SSH key pair
ssh-keygen -t rsa -b 4096 -f ~/.ssh/id_rsa -N ""
```

## Usage

### 1. Initialize and Deploy

```bash
# Clone and navigate
cd terraform/ec2-kubeadm

# Initialize Terraform
terraform init

# Review plan
terraform plan

# Deploy infrastructure
terraform apply
```

### 2. Configure Cluster

After Terraform completes, manually configure Kubernetes:

```bash
# Get instance IPs
CONTROL_PLANE_IP=$(terraform output -raw control_plane_public_ip)
WORKER_IPS=($(terraform output -json worker_nodes_public_ips | jq -r '.[]'))

# SSH to control plane
ssh -i ~/.ssh/id_rsa ubuntu@$CONTROL_PLANE_IP

# Follow the manual kubeadm setup from the main guide
```

### 3. Cleanup

```bash
# Destroy all resources
terraform destroy
```

## Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `aws_region` | AWS region | `us-west-2` |
| `cluster_name` | Cluster name | `social-app-cluster` |
| `vpc_cidr` | VPC CIDR block | `10.0.0.0/16` |
| `control_plane_instance_type` | Control plane instance type | `t3.medium` |
| `worker_node_instance_type` | Worker node instance type | `t3.small` |
| `worker_node_count` | Number of worker nodes | `2` |
| `public_key_path` | Path to SSH public key | `~/.ssh/id_rsa.pub` |

## Outputs

| Output | Description |
|--------|-------------|
| `control_plane_public_ip` | Control plane public IP |
| `worker_nodes_public_ips` | Worker nodes public IPs |
| `ssh_command_control_plane` | SSH command for control plane |

## Security Groups

The configuration creates security groups with the following ports:

- **22**: SSH access
- **6443**: Kubernetes API server
- **2379-2380**: etcd server client API
- **10250**: Kubelet API
- **30000-32767**: NodePort services
- **80/443**: HTTP/HTTPS for load balancer

## Cost Estimation

Approximate monthly costs (us-west-2):
- Control plane (t3.medium): ~$30
- Worker nodes (2x t3.small): ~$30
- EBS volumes (3x 20GB): ~$6
- **Total**: ~$66/month

## Troubleshooting

### Common Issues

1. **SSH key not found**
   ```bash
   # Ensure SSH key exists
   ls -la ~/.ssh/id_rsa.pub
   ```

2. **AWS permissions**
   ```bash
   # Verify AWS credentials
   aws sts get-caller-identity
   ```

3. **Instance launch failures**
   ```bash
   # Check AWS service limits
   aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
   ```

### Terraform State

- State is stored locally by default
- For production, use remote state (S3 + DynamoDB)
- Never commit `.tfstate` files to version control