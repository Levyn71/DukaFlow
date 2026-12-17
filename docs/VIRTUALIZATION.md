# Linux virtualization on this workstation (Hyper-V)

Assessment task: *set up a Linux VM with KVM or another hypervisor, reachable over SSH, with
sensible resource allocation.* This host runs **Hyper-V**, so that is the hypervisor used; the guest
is **Ubuntu 24.04 LTS**, provisioned unattended with cloud-init.

Everything is reproducible from `scripts/vm/` — no manual clicking in Hyper-V Manager.

---

## 1. Why Hyper-V on this machine

| Requirement | Reality on the host | Consequence |
| --- | --- | --- |
| A hypervisor | Hyper-V role installed; `vmms` running; `HypervisorPresent=True`; VBS/HVCI active | nothing to install, no reboot |
| CPU virtualization | i5-8265U, 4C/8T, VT-x + EPT already in use by the running hypervisor | 2 vCPU guests are comfortable |
| Memory | 15.9 GB RAM | a 2–4 GB dynamic guest leaves plenty |
| Disk | single C: volume, **very tight** (see below) | VM uses the image disk as-is |
| Elevation | account is an administrator but the shell is UAC-filtered | one elevated session per build step |

WMI reports `VirtualizationFirmwareEnabled=False` / `SLAT=False`. When a hypervisor is already
running (VBS/Credential Guard), those flags are unreliable — the running hypervisor is the proof.

---

## 2. Guest specification

| Resource | Value | Reasoning |
| --- | --- | --- |
| vCPU | **2** of 8 threads | enough for SSH workloads, leaves 6 threads to Windows |
| Memory | **dynamic: 1024 MB minimum, 2048 MB startup, 4096 MB maximum**, 20 % buffer | boots at 2 GB, can grow to 4 GB; the 1 GB floor is a safety net, not a target |
| Disk | **3.5 GB** VHD from the Ubuntu cloud image (2.4 GB filesystem, ~600 MB free) | the host could not spare the 1.9 GB needed to copy it into a growable 12 GB VHDX |
| Firmware | **Generation 1 (BIOS)** | the image is hybrid (GPT + 106 MB ESP + 4 MB BIOS-boot partition); Gen 2/UEFI power-cycled on this host, Gen 1 boots reliably |
| Network | internal vSwitch `dukaflow-nat` + `New-NetNat`, guest static **192.168.100.10/24** | deterministic SSH target; outbound via host NAT so `apt` works |
| Integration | `openssh-server` + the in-kernel VMBus drivers (`hv_vmbus`, `hv_netvsc`, `hv_storvsc`, `hv_balloon`, `hv_utils`) | SSH, plus paravirtual disk/network through VMBus — no userspace agent is needed (see §7 on `qemu-guest-agent`) |
| Checkpoint | `baseline` | demonstrates the snapshot feature |

### Disk constraints (honest)

One 237 GB volume, which was down to ~4 GB free. `disk-reclaim.ps1` (Docker VHDX compaction, temp,
Windows Update cache) restored ~5 GB, but `pagefile.sys` then grew to **12 GB** under memory
pressure and left ~0.4 GB. Therefore:

- the VM runs on the cloud image's own 3.5 GB disk rather than a 12 GB VHDX;
- the guest filesystem is 2.4 GB with ~600 MB free (741 MB before the APT indexes were refreshed) —
  enough to demonstrate the VM, not to install a heavy workload.

Growing the disk later (needs ~2 GB free):

```powershell
# elevated
Convert-VHD -Path C:\ProgramData\dukaflow-vm\dukaflow-lab.vhd `
            -DestinationPath C:\ProgramData\dukaflow-vm\dukaflow-lab.vhdx -VHDType Dynamic
Resize-VHD -Path C:\ProgramData\dukaflow-vm\dukaflow-lab.vhdx -SizeBytes 12GB
# then swap the disk on the VM and, inside the guest:
#   sudo growpart /dev/sda 1 && sudo resize2fs /dev/sda1
```

Shrinking the 12 GB pagefile (System Properties → Advanced → Performance → Virtual memory) frees
roughly 8 GB after a reboot.

---

## 3. How it is built

```powershell
npm run vm:preflight                       # read-only: is the host ready?
# elevated PowerShell (one UAC approval per script):
.\scripts\vm\disk-reclaim.ps1              # optional: free space
.\scripts\vm\provision-elevated.ps1        # prepare disk, create switch/NAT/seed, create + start the VM
```

Order of operations inside `invoke-provision.ps1`:

1. **System disk** — reuse an existing VHDX, or an existing VHD produced once with
   `VBoxManage clonemedium <cloud.img> <out.vhd> --format VHD` (VirtualBox reads qcow2 offline), or a
   qemu-img conversion when QEMU happens to be installed;
2. **Network** — internal switch, host address `192.168.100.1/24`, `New-NetNat` for outbound;
3. **Seed** — renders `cloud-init/user-data.tpl` with the project's SSH public key and writes a
   **CIDATA** VHD (NoCloud seed), so SSH is configured without touching a console;
4. **VM** — Generation 1, created *diskless* (`-NoVHD`), then the system disk and seed are attached,
   2 vCPU / dynamic memory applied, BIOS boot order `IDE → network → floppy`;
5. **Verify** — waits for the guest to report `192.168.100.10`, then runs the SSH inventory.

### Cloud-init seed

| File | Purpose |
| --- | --- |
| `scripts/vm/cloud-init/user-data.tpl` | user `ubuntu`, `__SSH_AUTHORIZED_KEY__`, `package_update: true`, `openssh-server`, static netplan |
| `scripts/vm/cloud-init/meta-data` | `instance-id` / hostname |
| `C:\ProgramData\dukaflow-vm\user-data` | rendered seed (public key only) |

The seed volume is FAT (FAT16) labelled `CIDATA`: cloud-init only requires a vfat volume with that
label, and FAT32 refuses to format volumes this small.

---

## 4. Verified state (2026-12-17)

```
$ ssh -i ~/.ssh/dukaflow-vm ubuntu@192.168.100.10
ubuntu@dukaflow-lab
Ubuntu 24.04.5 LTS
6.8.0-155-generic

nproc               -> 2
free -m             -> Mem: 1902 MB total            # startup 2048 MB, Hyper-V overhead
df -h /             -> /dev/sda1 2.4G, 598M available
systemd-detect-virt -> microsoft                     # a Hyper-V guest, not a container
lsmod | grep ^hv_   -> hv_balloon hv_storvsc hv_netvsc hv_utils hv_vmbus
ls /dev/vmbus       -> hv_kvp hv_vss                 # VMBus channels the host exposes
```

| Check | Result |
| --- | --- |
| VM state | `Running` — proven by a live SSH session and `ping`, not by `Get-VM` (that needs elevation, below) |
| vCPU | 2 |
| Memory | dynamic, minimum 1024 MB / startup 2048 MB / maximum 4096 MB (20 % buffer) |
| SSH | key-based login as `ubuntu`, password auth disabled |
| Guest OS | Ubuntu 24.04.5 LTS, kernel 6.8.0-155-generic |
| Virtualization | `systemd-detect-virt` = `microsoft`; VMBus drivers loaded; `/dev/vmbus/{hv_kvp,hv_vss}` present |
| Checkpoint | `baseline` (differencing `.avhd` next to the base VHD) |
| Host | `vmms` + `vmcompute` running; base VHD, seed VHDX and `.avhd` under `C:\ProgramData\dukaflow-vm` |

`Get-VM` needs an elevated token (see §7), so `npm run vm:status` is the command that prints state,
vCPU, memory range, IP, disks and checkpoints in one go. From a non-elevated shell the Hyper-V WMI
namespace `root\virtualization\v2` shows only the host object, so the guest-side numbers above
(`nproc`, `free -m`) are what an un-elevated check can rely on.

Three findings were diagnosed and fixed, which is why the build looks the way it does:

- `[13002] A new virtual machine 'dukaflow-lab' was created` followed two seconds later by
  `[13003] ... was deleted` whenever `New-VM -VHDPath` was used → create diskless, then
  `Add-VMHardDiskDrive`.
- A Generation 2 guest powered off at boot although the disk has a valid EFI System Partition →
  boot as Generation 1 (the cloud image is hybrid).
- cloud-init logged *"The following packages were not found by APT"* — the cloud image ships no
  `universe` index and `package_update: false` skipped `apt-get update`, so the seed now refreshes
  package lists first. The agent named in the original seed was also the wrong one for this
  hypervisor; see §7.

---

## 5. Day-to-day use

```powershell
npm run vm:status                 # state, vCPU, memory range, IP, disks, checkpoints
npm run vm:ssh                    # interactive shell
.\scripts\vm\vm-ssh.ps1 -Command 'uptime; free -m'
Start-VM   -Name dukaflow-lab     # after a host reboot
Stop-VM    -Name dukaflow-lab
Checkpoint-VM -Name dukaflow-lab -SnapshotName before-upgrade
Restore-VMSnapshot -VMName dukaflow-lab -Name baseline
```

The switch and NAT rule survive a host reboot; the VM must be started again. If networking looks
wrong, re-run `provision-elevated.ps1` — it is idempotent and re-asserts switch, NAT and seed.

## 6. Teardown

```powershell
.\scripts\vm\vm-teardown.ps1                        # delete the VM, keep the disks
.\scripts\vm\vm-teardown.ps1 -DeleteDisks -DeleteNetwork
```

---

## 7. Troubleshooting (from building this)

| Symptom | Cause / fix |
| --- | --- |
| `Get-VM` → *You do not have the required permission* | shell is not elevated; Hyper-V cmdlets need an administrator token. The WMI namespace is filtered the same way — un-elevated, `root\virtualization\v2` only lists the host object |
| VM is created then disappears | `New-VM -VHDPath` was used; create with `-NoVHD` and attach disks explicitly |
| Gen 2 VM powers off at boot | use `-Generation 1`; this image/host combination needs BIOS |
| Guest has no IP | the internal switch has **no DHCP** — cloud-init must apply the static netplan. Verify the seed was rebuilt, then `systemctl status cloud-init` in the guest |
| VMMS cannot open the VHD | keep disks out of `C:\Users\...`; use `C:\ProgramData\dukaflow-vm` and grant `NT VIRTUAL MACHINE\Virtual Machines` read access |
| Serial console is empty | Hyper-V's firmware does not mirror to COM1 and the cloud image has no `console=ttyS0`; use `vmconnect.exe` |
| Guest disk is small | it is the image's 3.5 GB; see "Disk constraints" |
| `qemu-guest-agent` installs but stays `inactive` | it is a **QEMU/KVM** agent — it needs `/dev/virtio-ports/org.qemu.guest_agent.0`, which Hyper-V does not expose (the whole directory is absent). Removed from the guest and from the seed. Hyper-V integration comes from the in-kernel `hv_*` VMBus drivers instead |
| `npm run vm:preflight` says the VM "does not exist yet" while it is running | un-elevated `Get-VM` throws a permission error, which the old `catch` read as "not found"; the check now reports `unknown (needs an elevated shell)` |
| No `hv_kvp_daemon` / `hv_vss_daemon` in the guest | `hyperv-daemons` is not packaged for noble, so nothing serves `/dev/vmbus/hv_kvp` and `hv_vss`. Heartbeat and graceful shutdown still work through the kernel `hv_utils`; KVP/VSS/FCOPY do not |
| cloud-init: *packages were not found by APT* | cloud images ship no `universe` index and `package_update: false` skips the refresh; set `package_update: true` in the seed |
| First `apt-get update` takes ~2 minutes with no output | `archive.ubuntu.com` resolves AAAA-first while the host NAT is IPv4-only, so the guest waits on IPv6 timeouts; `-o Acquire::ForceIPv4=true` skips them |

## 8. Honest limitations

- Single host, no clustering or live migration — a lab VM, not HA.
- 3.5 GB guest disk (host is pagefile-constrained); growing it to 12 GB is documented, not done.
- `192.168.100.10` is static by design; there is no DHCP on the internal switch.
- Generation 1 (BIOS) instead of Gen 2/UEFI, for the reason recorded above.
- No userspace Hyper-V agent: `hyperv-daemons` does not exist for noble, so KVP (host IP injection),
  VSS (backup freeze) and FCOPY are unavailable. Disk/network paravirtualisation and heartbeat still
  work, because they are handled inside the kernel's `hv_*` drivers.
- The 2.4 GB guest filesystem is shared with whatever `apt` pulls in: refreshing the package indexes
  cost ~140 MB (741 MB → 598 MB free), and it has to be repeated on a rebuilt guest.
