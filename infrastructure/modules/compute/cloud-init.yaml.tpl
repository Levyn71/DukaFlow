#cloud-config
# Installs Nginx, serves the DukaFlow landing page, and hardens SSH.

package_update: true
package_upgrade: false

packages:
  - nginx
  - ufw
  - fail2ban
  - unattended-upgrades

write_files:
  - path: /var/www/html/index.html
    owner: root:root
    permissions: '0644'
    encoding: b64
    content: ${landing_page}

  - path: /etc/ssh/sshd_config.d/99-dukaflow.conf
    owner: root:root
    permissions: '0644'
    content: |
      Port 22
      Port 443
      PasswordAuthentication no
      KbdInteractiveAuthentication no
      PermitRootLogin no

  - path: /etc/fail2ban/jail.d/dukaflow.local
    owner: root:root
    permissions: '0644'
    content: |
      [sshd]
      enabled = true

runcmd:
  - systemctl enable --now nginx
  - ufw --force reset
  - ufw default deny incoming
  - ufw default allow outgoing
  - ufw allow 22/tcp
  - ufw allow 443/tcp
  - ufw allow 80/tcp
  - ufw allow 8080/tcp
  - ufw --force enable
  # Ubuntu 24.04 defaults to socket activation, which ignores extra Port directives.
  - systemctl disable --now ssh.socket
  - systemctl enable ssh.service
  - systemctl restart ssh.service
  - systemctl enable --now fail2ban
  - dpkg-reconfigure -f noninteractive unattended-upgrades
  - echo "dukaflow cloud-init complete $(date -u +%FT%TZ)" > /var/log/dukaflow-init.status

final_message: 'DukaFlow VM ready: ${project} (cloud-init finished)'
