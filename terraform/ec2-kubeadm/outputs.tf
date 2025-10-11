output "control_plane_public_ip" {
  description = "Public IP of control plane"
  value       = aws_instance.control_plane.public_ip
}

output "control_plane_private_ip" {
  description = "Private IP of control plane"
  value       = aws_instance.control_plane.private_ip
}

output "worker_nodes_public_ips" {
  description = "Public IPs of worker nodes"
  value       = aws_instance.worker_nodes[*].public_ip
}

output "worker_nodes_private_ips" {
  description = "Private IPs of worker nodes"
  value       = aws_instance.worker_nodes[*].private_ip
}

output "ssh_command_control_plane" {
  description = "SSH command for control plane"
  value       = "ssh -i ~/.ssh/id_rsa ubuntu@${aws_instance.control_plane.public_ip}"
}

output "ssh_commands_workers" {
  description = "SSH commands for worker nodes"
  value       = [for ip in aws_instance.worker_nodes[*].public_ip : "ssh -i ~/.ssh/id_rsa ubuntu@${ip}"]
}