#cloud-config
# Rendered on the host by scripts/vm/invoke-provision.ps1 (__SSH_AUTHORIZED_KEY__ is replaced
# with the public key from ~/.ssh/dukaflow-vm.pub). Ubuntu 24.04 cloud image + NoCloud seed.
hostname: dukaflow-lab
fqdn: dukaflow-lab.local
manage_etc_hosts: true
preserve_hostname: false

users:
  - name: ubuntu
    gecos: DukaFlow Lab
    groups: [adm, sudo]
    shell: /bin/bash
    lock_passwd: true
    sudo: ['ALL=(ALL) NOPASSWD:ALL']
    ssh_authorized_keys:
      - __SSH_AUTHORIZED_KEY__

ssh_pwauth: false
disable_root: true

# cloud images ship no `universe` index, so it must be refreshed before installing anything that
# lives there — the guest agent this seed used to request failed for exactly that reason.
package_update: true
packages:
  - openssh-server

write_files:
  # The internal switch has no DHCP, so the guest address is fixed and NAT'd by the host.
  # `match: e*` covers both eth0 (Hyper-V synthetic) and ens*/enp* naming.
  - path: /etc/netplan/99-dukaflow-static.yaml
    owner: root:root
    permissions: '0600'
    content: |
      network:
        version: 2
        ethernets:
          uplink:
            match:
              name: "e*"
            dhcp4: false
            dhcp6: false
            addresses: [192.168.100.10/24]
            routes:
              - to: default
                via: 192.168.100.1
            nameservers:
              addresses: [1.1.1.1, 8.8.8.8]

runcmd:
  - [netplan, apply]
  - [systemctl, enable, --now, ssh]
# No guest agent to start: Hyper-V integration is the in-kernel hv_* VMBus driver set, and
# qemu-guest-agent is inert here (it needs a virtio-serial port Hyper-V does not provide).

final_message: 'dukaflow-lab ready: cloud-init finished after $UPTIME seconds'
