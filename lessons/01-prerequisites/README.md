# Lesson 01: Prerequisites Setup

**Duration:** 2 hours  
**Difficulty:** Beginner

## 🎯 Learning Objectives

- Install and configure Git
- Install Docker and Docker Compose
- Set up development environment
- Clone and explore the project repository

## 📋 Prerequisites

- Ubuntu 20.04+ (or similar Linux distribution)
- Internet connection
- Basic command line knowledge

## 🛠️ Setup Instructions

### Step 1: Update System

```bash
# Update package list
sudo apt update && sudo apt upgrade -y

# Install essential tools
sudo apt install -y curl wget git vim tree
```

### Step 2: Install Git

```bash
# Install Git
sudo apt install -y git

# Configure Git (replace with your details)
git config --global user.name "Your Name"
git config --global user.email "your.email@example.com"

# Verify installation
git --version
```

### Step 3: Install Docker

```bash
# Remove old Docker versions
sudo apt remove -y docker docker-engine docker.io containerd runc

# Install dependencies
sudo apt install -y apt-transport-https ca-certificates curl gnupg lsb-release

# Add Docker GPG key
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg

# Add Docker repository
echo "deb [arch=amd64 signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# Install Docker
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io

# Add user to docker group
sudo usermod -aG docker $USER

# Start and enable Docker
sudo systemctl start docker
sudo systemctl enable docker
```

### Step 4: Install Docker Compose

```bash
# Download Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/download/v2.21.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose

# Make executable
sudo chmod +x /usr/local/bin/docker-compose

# Create symlink for compatibility
sudo ln -sf /usr/local/bin/docker-compose /usr/bin/docker-compose
```

### Step 5: Verify Installations

```bash
# Log out and back in (or restart terminal)
# This ensures docker group membership takes effect

# Verify Git
git --version

# Verify Docker
docker --version
docker run hello-world

# Verify Docker Compose
docker-compose --version
```

### Step 6: Clone Repository

```bash
# Clone the project repository
git clone https://github.com/your-username/k8s-practice.git
cd k8s-practice

# Explore project structure
tree -L 2
```

## 📁 Project Structure Overview

```
k8s-practice/
├── services/                 # Microservices source code
│   ├── auth-service/        # Authentication service
│   ├── posts-service/       # Posts management service
│   ├── comments-service/    # Comments service
│   └── frontend-service/    # React frontend
├── k8s/                     # Kubernetes manifests
├── terraform/               # Infrastructure as Code
├── lessons/                 # Learning materials
├── docker-compose.yml       # Local development setup
└── README.md               # Project documentation
```

## 🧪 Hands-on Exercise

### Exercise 1: Verify Docker Installation

```bash
# Test Docker functionality
docker run --rm alpine:latest echo "Docker is working!"

# Check Docker system info
docker system info

# List Docker images
docker images
```

### Exercise 2: Test Docker Compose

```bash
# Create a simple test compose file
cat <<EOF > test-compose.yml
version: '3.8'
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
EOF

# Start the service
docker-compose -f test-compose.yml up -d

# Test the service
curl http://localhost:8080

# Stop and clean up
docker-compose -f test-compose.yml down
rm test-compose.yml
```

### Exercise 3: Explore Project Services

```bash
# Navigate to services directory
cd services

# Examine each service structure
for service in auth-service posts-service comments-service frontend-service; do
  echo "=== $service ==="
  ls -la $service/
  echo
done

# Return to project root
cd ..
```

## ✅ Verification Checklist

- [ ] Git installed and configured
- [ ] Docker installed and running
- [ ] Docker Compose installed
- [ ] User added to docker group
- [ ] Repository cloned successfully
- [ ] Project structure explored
- [ ] Docker hello-world test passed
- [ ] Docker Compose test passed

## 🔧 Troubleshooting

### Docker Permission Denied

```bash
# If you get permission denied errors:
sudo usermod -aG docker $USER
# Log out and back in, then test:
docker run hello-world
```

### Docker Service Not Running

```bash
# Start Docker service
sudo systemctl start docker

# Check Docker status
sudo systemctl status docker
```

### Docker Compose Command Not Found

```bash
# Check if docker-compose is in PATH
which docker-compose

# If not found, create symlink
sudo ln -sf /usr/local/bin/docker-compose /usr/bin/docker-compose
```

## 📚 Additional Resources

- [Git Documentation](https://git-scm.com/doc)
- [Docker Documentation](https://docs.docker.com/)
- [Docker Compose Documentation](https://docs.docker.com/compose/)

## ➡️ Next Steps

Once you've completed this lesson and verified all installations:

```bash
cd ../02-local-development
cat README.md
```

Continue to **Lesson 02: Local Development** to start working with the social media application.