#!/usr/bin/env bash
# FlowDS local installer / repair — Debian/Ubuntu + RHEL family (AlmaLinux/Rocky/CentOS/Fedora).
#
# Local VPS install: HTTPS on port 443 with a self-signed local CA
# generated on this server (no public CA involved); port 80 redirects to
# HTTPS. The panel domain defaults to flowds.dpco.local (override with
# --domain); point that name at the VPS IP in local DNS or the hosts file,
# and import the printed CA certificate into the Windows trusted roots.
# Panel: https://flowds.dpco.local/
#
# One-line install:
#   curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install-local.sh | sudo bash
# Update / repair (keeps database, env file, uploads; prunes upstream-deleted files):
#   curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install-local.sh -o /tmp/flowds-install-local.sh && sudo bash /tmp/flowds-install-local.sh --repair
#
# Clock: every install/repair sets the server time zone to Asia/Tehran
# and enables NTP synchronization (chrony/systemd-timesyncd), so the
# panel clock and the system clock are the same Tehran time.
#
# Security: secrets are generated on the server and stored only in
# /etc/flowds/flowds.env (0640 root:flowds). They are never printed, except the
# initial admin credentials, printed once when the admin is first created.
set -Eeuo pipefail

REPO_URL="https://github.com/rzatkv/FlowDS.git"
BASE_DIR="/opt/flowds"
APP_DIR="${BASE_DIR}/app"
REPO_DIR="${BASE_DIR}/repo"
WWW_ROOT="${BASE_DIR}/www"
STATIC_ROOT="${BASE_DIR}/static"
MEDIA_ROOT="/var/lib/flowds/media"
ENV_DIR="/etc/flowds"
ENV_FILE="${ENV_DIR}/flowds.env"
APP_USER="flowds"
WEB_PORT="8001"
FLOWDS_TZ="Asia/Tehran"
CLOCK_SYNCED=0

REPAIR=0
DOMAIN="${FLOWDS_DOMAIN:-flowds.dpco.local}"
ADMIN_USER="${FLOWDS_ADMIN_USER:-admin}"
ADMIN_EMAIL="${FLOWDS_ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${FLOWDS_ADMIN_PASSWORD:-}"

# Terminal UI is English only, virtualizer-installer style: OS info + steps
# with ticks. Every command's own output (apt/dnf/npm/pip/git/...) goes to
# the install log, never to the terminal.
INSTALL_LOG="/var/log/flowds-install.log"
mkdir -p "$(dirname "${INSTALL_LOG}")" 2>/dev/null || INSTALL_LOG="/tmp/flowds-install.log"
: > "${INSTALL_LOG}" 2>/dev/null || INSTALL_LOG="/tmp/flowds-install.log"
exec 3>&1
exec >>"${INSTALL_LOG}" 2>&1
CURRENT_STEP="starting"
say()  { printf '%s\n' "$*" >&3; }
step() { CURRENT_STEP="$*"; printf '  [ ] %s ... ' "$*" >&3; }
tick() { printf '\r  \033[1;32m[\xe2\x9c\x93]\033[0m %s\n' "${CURRENT_STEP}" >&3; }
log()  { :; }
warn() { printf '\n  \033[1;33m[!]\033[0m %s\n' "$*" >&3; }
die()  {
    printf '\n  \033[1;31m[x]\033[0m %s\n' "$*" >&3
    printf '  Failed step: %s\n  Full log: %s (last lines below)\n' "${CURRENT_STEP}" "${INSTALL_LOG}" >&3
    tail -n 25 "${INSTALL_LOG}" >&3 2>/dev/null || true
    exit 1
}
trap 'die "Installation stopped at line ${LINENO} (exit code $?)."' ERR

usage() {
    cat >&3 <<'EOF'
FlowDS local installer (HTTPS with self-signed local CA, port 80 redirects)
  --repair              Update/repair: fresh code, dependencies, build, migrate, restart
  --domain <domain>     Local panel domain (default: flowds.dpco.local)
  --admin-user <name>   Initial admin username (default: admin)
  --help                Show this help
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --repair) REPAIR=1; shift ;;
        --domain) DOMAIN="${2:-}"; shift 2 ;;
        --admin-user) ADMIN_USER="${2:-}"; shift 2 ;;
        --help|-h) usage; exit 0 ;;
        *) die "Unknown option: $1 (see --help)" ;;
    esac
done

[ "$(id -u)" -eq 0 ] || die "This installer must run as root: sudo bash install.sh"
printf '%s' "${ADMIN_USER}" | grep -qE '^[A-Za-z0-9_.-]+$' || die "Admin username may only contain letters, digits and _ . -"
printf '%s' "${DOMAIN}" | grep -qE '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$' || die "Invalid local domain: ${DOMAIN}"

# ---------------------------------------------------------------- OS detect
[ -r /etc/os-release ] || die "Operating system not detected (/etc/os-release missing)."
# shellcheck disable=SC1091
. /etc/os-release
OS_ID="${ID:-}"
OS_LIKE="${ID_LIKE:-}"
FAMILY=""
case " ${OS_ID} ${OS_LIKE} " in
    *" debian "*|*" ubuntu "*) FAMILY="debian" ;;
    *" rhel "*|*" centos "*|*" fedora "*|*" almalinux "*|*" rocky "*) FAMILY="rhel" ;;
esac
[ -n "${FAMILY}" ] || die "Unsupported operating system: ${OS_ID}. Only Debian/Ubuntu and the RHEL family."
say ""
say "  FlowDS local installer (HTTPS, self-signed local CA)"
say "  ----------------------------------------"
say "  Operating system : ${PRETTY_NAME:-$OS_ID}"
say "  Family           : ${FAMILY}"
say "  Mode             : $([ "${REPAIR}" -eq 1 ] && echo repair || echo install)"
say "  Domain           : ${DOMAIN}"
say "  Log file         : ${INSTALL_LOG}"
say ""
step "Checking operating system"; tick

export DEBIAN_FRONTEND=noninteractive
pkg_update() {
    if [ "${FAMILY}" = "debian" ]; then
        apt-get update -y || warn "apt-get update failed; continuing with the existing cache."
    else
        dnf makecache -y || warn "dnf makecache failed; continuing with the existing cache."
    fi
}
pkg_install() {
    log "Installing packages: $*"
    if [ "${FAMILY}" = "debian" ]; then
        apt-get install -y --no-install-recommends "$@"
    else
        dnf install -y "$@"
    fi
}
have() { command -v "$1" >/dev/null 2>&1; }
version_ge() { # version_ge <have> <want>
    [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]
}

# True only when the kernel/chrony actually report synchronization.
clock_is_ntp_synced() {
    local synced=""
    if have timedatectl; then
        synced="$(timedatectl show -p NTPSynchronized --value 2>/dev/null || true)"
        [ "${synced}" = "yes" ] && return 0
    fi
    if have chronyc; then
        local tracking
        tracking="$(chronyc tracking 2>/dev/null || true)"
        # Leap Normal alone can linger; require a real reference/stratum too.
        if printf '%s\n' "${tracking}" | grep -q '^Leap status *: Normal' \
            && ! printf '%s\n' "${tracking}" | grep -q '^Stratum *: 0' \
            && ! printf '%s\n' "${tracking}" | grep -q '^Reference ID *: 00000000'; then
            return 0
        fi
    fi
    return 1
}

# Echo a label when the clock is provably managed by the host/hypervisor
# (container, VMware Tools time sync, or chrony locked to a host PHC).
# Merely running in a VM is NOT proof, so it is never enough on its own.
host_managed_clock() {
    local virt="" container=""
    if have systemd-detect-virt; then
        container="$(systemd-detect-virt --container 2>/dev/null || true)"
        virt="$(systemd-detect-virt 2>/dev/null || true)"
    fi
    if [ -n "${container}" ] && [ "${container}" != "none" ]; then
        printf 'container host (%s)' "${container}"; return 0
    fi
    if [ -f /.dockerenv ] || [ -f /run/.containerenv ]; then
        printf 'container host'; return 0
    fi
    if [ "${virt}" = "vmware" ] && have vmware-toolbox-cmd \
        && vmware-toolbox-cmd timesync status 2>/dev/null | grep -qi '^Enabled'; then
        printf 'VMware host time sync'; return 0
    fi
    if have chronyc && chronyc tracking 2>/dev/null | grep -qi '^Reference ID *:.*(PHC'; then
        printf 'hypervisor PTP host clock'; return 0
    fi
    return 1
}

# Median (remote - local) offset in seconds from the Date headers of
# several HTTPS endpoints (certificates verified, never -k). Echoes
# nothing when fewer than two endpoints answer. This is only a fallback
# proof/correction when UDP NTP is blocked; NTP stays the primary sync.
https_clock_offset() {
    have curl || return 1
    local offsets="" url start end hdr remote mid off count
    for url in https://www.microsoft.com/ https://www.cloudflare.com/ \
               https://www.google.com/ https://github.com/; do
        start="$(date +%s 2>/dev/null || echo 0)"
        hdr="$(curl -fsSI --max-time 8 "${url}" 2>/dev/null \
            | tr -d '\r' | grep -i '^date:' | head -n1 | cut -d' ' -f2- || true)"
        end="$(date +%s 2>/dev/null || echo 0)"
        [ -n "${hdr}" ] || continue
        remote="$(date -u -d "${hdr}" +%s 2>/dev/null || true)"
        [ -n "${remote}" ] || continue
        mid=$(( (start + end) / 2 ))
        off=$(( remote - mid ))
        offsets="${offsets}${off}
"
    done
    count="$(printf '%s' "${offsets}" | grep -c . || true)"
    [ "${count}" -ge 2 ] || return 1
    printf '%s' "${offsets}" | sort -n | sed -n "$(( (count + 1) / 2 ))p"
}

# Set the server zone to Asia/Tehran and make the clock synchronized.
# Runs on install AND repair, before MySQL/services start, so everything
# picks the zone up. Never fatal: the app and panel are pinned to Tehran
# regardless. No warning is shown when synchronization is proven by NTP,
# by a host-managed clock, or by HTTPS Date verification/correction.
sync_server_clock() {
    if [ ! -f "/usr/share/zoneinfo/${FLOWDS_TZ}" ]; then
        pkg_install tzdata || true
    fi
    if have timedatectl; then
        timedatectl set-timezone "${FLOWDS_TZ}" || true
    fi
    local cur=""
    if have timedatectl; then
        cur="$(timedatectl show -p Timezone --value 2>/dev/null || true)"
    fi
    if [ "${cur}" != "${FLOWDS_TZ}" ] && [ -f "/usr/share/zoneinfo/${FLOWDS_TZ}" ]; then
        # No systemd/dbus answer (container, minimal image): set it directly.
        ln -sf "/usr/share/zoneinfo/${FLOWDS_TZ}" /etc/localtime || true
        printf '%s\n' "${FLOWDS_TZ}" 2>/dev/null > /etc/timezone || true
        cur="$(readlink /etc/localtime 2>/dev/null | sed 's|.*/zoneinfo/||' || true)"
    fi
    if [ "${cur}" = "${FLOWDS_TZ}" ]; then
        log "Server time zone set to ${FLOWDS_TZ}."
    else
        warn "Could not set the server time zone to ${FLOWDS_TZ} (now: ${cur:-unknown}); the panel still shows Tehran time."
    fi
    # NTP: enable synchronization and make sure a sync daemon really runs
    # (chronyd on RHEL family, chrony/systemd-timesyncd on Debian family).
    if have timedatectl; then
        timedatectl set-ntp true || true
    fi
    local ntp_svc="" svc
    for svc in chronyd chrony systemd-timesyncd; do
        if systemctl cat "${svc}" >/dev/null 2>&1; then ntp_svc="${svc}"; break; fi
    done
    if [ -z "${ntp_svc}" ]; then
        pkg_install chrony || true
        for svc in chronyd chrony; do
            if systemctl cat "${svc}" >/dev/null 2>&1; then ntp_svc="${svc}"; break; fi
        done
    fi
    if [ -n "${ntp_svc}" ]; then
        # Microsoft's time.windows.com first (preferred): it is the most
        # complete/reliable source and the one Windows itself uses.
        # chrony reads *.sources from its sourcedir on both families
        # (/etc/chrony.d on RHEL, /etc/chrony/sources.d on Debian).
        local sources src_dir src_file changed=0
        sources='server time.windows.com iburst prefer
pool pool.ntp.org iburst
server time.cloudflare.com iburst
server time.google.com iburst
'
        for src_dir in /etc/chrony.d /etc/chrony/sources.d; do
            if [ -d "${src_dir}" ]; then
                src_file="${src_dir}/flowds.sources"
                if [ ! -f "${src_file}" ] || [ "$(cat "${src_file}" 2>/dev/null)" != "$(printf '%s' "${sources}")" ]; then
                    printf '%s' "${sources}" > "${src_file}" || true
                    changed=1
                fi
                break
            fi
        done
        systemctl enable "${ntp_svc}" >/dev/null 2>&1 || true
        if systemctl is-active --quiet "${ntp_svc}" 2>/dev/null; then
            # Never restart an already-synchronized daemon on repair: that
            # threw away a good sync and then warned while it re-converged.
            if [ "${changed}" -eq 1 ] && have chronyc; then
                chronyc reload sources >/dev/null 2>&1 \
                    || systemctl restart "${ntp_svc}" >/dev/null 2>&1 || true
            fi
        else
            systemctl start "${ntp_svc}" >/dev/null 2>&1 || true
        fi
        log "NTP synchronization service: ${ntp_svc}"
    else
        warn "No NTP synchronization service (chrony/systemd-timesyncd) could be installed."
    fi
    if clock_is_ntp_synced; then
        CLOCK_SYNCED=1
        log "Clock is NTP-synchronized: $(date '+%Y-%m-%d %H:%M:%S %Z %z' 2>/dev/null || true)"
        return 0
    fi
    if have chronyc; then
        # Burst a few measurements, wait for chronyd to select a source,
        # then step the clock if it is off instead of slewing for hours.
        chronyc online >/dev/null 2>&1 || true
        chronyc burst 4/4 >/dev/null 2>&1 || true
        chronyc waitsync 15 0 0 2 >/dev/null 2>&1 || true
        chronyc makestep >/dev/null 2>&1 || true
    fi
    local i
    for i in $(seq 1 20); do
        if clock_is_ntp_synced; then
            CLOCK_SYNCED=1
            log "Clock is NTP-synchronized: $(date '+%Y-%m-%d %H:%M:%S %Z %z' 2>/dev/null || true)"
            return 0
        fi
        sleep 1
    done
    # UDP NTP blocked (common on VPS networks): prove or correct the
    # clock over HTTPS instead of warning about a clock that is right.
    local offset="" abs_offset=0
    offset="$(https_clock_offset || true)"
    if [ -n "${offset}" ]; then
        abs_offset="${offset#-}"
        if [ "${abs_offset}" -gt 2 ]; then
            # Step to the verified HTTPS time, then re-measure.
            date -u -s "@$(( $(date +%s) + offset ))" >/dev/null 2>&1 || true
            offset="$(https_clock_offset || true)"
            [ -n "${offset}" ] && abs_offset="${offset#-}" || abs_offset=999
        fi
        if [ "${abs_offset}" -le 2 ]; then
            CLOCK_SYNCED=2
            log "Clock verified against HTTPS time (offset ${offset}s); NTP daemon stays enabled for ongoing sync."
            return 0
        fi
    fi
    # Host-managed clock (container / VMware / hypervisor PTP): the guest
    # cannot NTP-sync independently, so do not warn about it.
    local host_label=""
    if host_label="$(host_managed_clock)"; then
        CLOCK_SYNCED=2
        log "Clock is managed by the ${host_label}; no guest NTP warning."
        return 0
    fi
    warn "Clock is not NTP-synchronized yet ($(date '+%Y-%m-%d %H:%M:%S %Z %z' 2>/dev/null || echo unknown)); check: timedatectl status / chronyc tracking. Installation continues."
}

step "Updating package lists"
pkg_update
tick

step "Installing base packages"
# ------------------------------------------------------------ base packages
BASE_PKGS_DEBIAN="ca-certificates curl gnupg git rsync openssl build-essential pkg-config"
BASE_PKGS_RHEL="ca-certificates curl gnupg2 git rsync openssl gcc gcc-c++ make pkgconf-pkg-config"
MISSING=""
for cmd in curl git rsync openssl; do have "${cmd}" || MISSING="${MISSING} ${cmd}"; done
if [ -n "${MISSING}" ] || ! have gcc; then
    # shellcheck disable=SC2086 # package lists are intentionally word-split
    if [ "${FAMILY}" = "debian" ]; then pkg_install ${BASE_PKGS_DEBIAN}; else pkg_install ${BASE_PKGS_RHEL}; fi
fi
for cmd in curl git rsync openssl gcc; do have "${cmd}" || die "Required tool was not installed: ${cmd}"; done

tick
step "Setting time zone (Asia/Tehran) and NTP synchronization"
sync_server_clock
tick
step "Checking Python 3.12+"
# ------------------------------------------------------------------- Python
PYTHON_BIN=""
for cand in python3.13 python3.12 python3; do
    if have "${cand}"; then
        ver="$("${cand}" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null || echo 0.0)"
        if version_ge "${ver}" "3.12"; then PYTHON_BIN="$(command -v "${cand}")"; break; fi
    fi
done
if [ -z "${PYTHON_BIN}" ]; then
    log "Python 3.12+ not found; installing"
    if [ "${FAMILY}" = "debian" ]; then
        pkg_install python3 python3-venv python3-pip python3-dev || true
        # Older Debian/Ubuntu: try the versioned packages too.
        pkg_install python3.12 python3.12-venv python3.12-dev 2>/dev/null || true
    else
        pkg_install python3.12 python3.12-devel || pkg_install python3 python3-devel
    fi
    for cand in python3.13 python3.12 python3; do
        if have "${cand}"; then
            ver="$("${cand}" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null || echo 0.0)"
            if version_ge "${ver}" "3.12"; then PYTHON_BIN="$(command -v "${cand}")"; break; fi
        fi
    done
fi
[ -n "${PYTHON_BIN}" ] || die "Python 3.12 or newer is required and could not be installed. Install it manually and re-run."
"${PYTHON_BIN}" -m venv --help >/dev/null 2>&1 || {
    if [ "${FAMILY}" = "debian" ]; then pkg_install python3-venv; fi
}
log "Python: $("${PYTHON_BIN}" --version 2>&1) (${PYTHON_BIN})"

tick
step "Checking Node.js 24"
# --------------------------------------------------------------------- Node
NODE_OK=0
if have node; then
    node_ver="$(node --version | sed 's/^v//')"
    version_ge "${node_ver}" "24.0.0" && NODE_OK=1
fi
if [ "${NODE_OK}" -eq 0 ]; then
    log "Node.js 24 not found; installing from NodeSource"
    if [ "${FAMILY}" = "debian" ]; then
        curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
        pkg_install nodejs
    else
        curl -fsSL https://rpm.nodesource.com/setup_24.x | bash -
        pkg_install nodejs
    fi
fi
have node && have npm || die "Node.js/npm was not installed."
log "Node: $(node --version) / npm: $(npm --version)"

tick
step "Checking MySQL 9"
# -------------------------------------------------------------------- MySQL
mysql_major() {
    local out=""
    if have mysqld; then out="$(mysqld --version 2>/dev/null || true)"; fi
    if [ -z "${out}" ] && have mysql; then out="$(mysql --version 2>/dev/null || true)"; fi
    printf '%s' "${out}" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1 || true
}
MYSQL_VER="$(mysql_major)"
if [ -z "${MYSQL_VER}" ] || ! version_ge "${MYSQL_VER}" "9.0.0"; then
    log "MySQL 9 not found (current: ${MYSQL_VER:-none}); installing from the official MySQL repository"
    # Distro packages ship MySQL 8.0, so always use the official MySQL
    # repository and its innovation (9.x) series.
    if [ "${FAMILY}" = "debian" ]; then
        tmpdeb="$(mktemp --suffix=.deb)"
        curl -fsSL -o "${tmpdeb}" https://dev.mysql.com/get/mysql-apt-config_0.8.36-1_all.deb \
            || die "Downloading the official MySQL repository failed; check the server internet connection."
        echo "mysql-apt-config mysql-apt-config/select-server select mysql-innovation" | debconf-set-selections || true
        DEBIAN_FRONTEND=noninteractive dpkg -i "${tmpdeb}" || true
        rm -f "${tmpdeb}"
        pkg_update
        pkg_install mysql-server mysql-client
    else
        dnf module disable -y mysql >/dev/null 2>&1 || true
        dnf install -y https://dev.mysql.com/get/mysql84-community-release-el9-1.noarch.rpm || true
        if have dnf; then
            dnf config-manager --disable mysql-8.4-lts-community >/dev/null 2>&1 || true
            dnf config-manager --enable mysql-innovation-community >/dev/null 2>&1 || true
        fi
        pkg_install mysql-community-server mysql-community-client
    fi
    MYSQL_VER="$(mysql_major)"
fi
[ -n "${MYSQL_VER}" ] || die "MySQL was not installed."
version_ge "${MYSQL_VER}" "9.0.0" || die "Installed MySQL is ${MYSQL_VER}; FlowDS needs MySQL 9 or newer."
log "MySQL: ${MYSQL_VER}"

tick
step "Checking Redis"
# -------------------------------------------------------------------- Redis
if ! have redis-server; then
    log "Redis not found; installing"
    if [ "${FAMILY}" = "debian" ]; then pkg_install redis-server; else pkg_install redis; fi
fi
have redis-server || die "Redis was not installed."
log "Redis: $(redis-server --version | grep -oE 'v=[0-9.]+' | head -n1)"

tick
step "Checking Nginx"
# -------------------------------------------------------------------- Nginx
if ! have nginx; then
    log "Nginx not found; installing"
    pkg_install nginx
fi
have nginx || die "Nginx was not installed."
log "Nginx installed."

tick
step "Creating system user and directories"
# -------------------------------------------------------------- user + dirs
if ! id "${APP_USER}" >/dev/null 2>&1; then
    useradd --system --home-dir "${BASE_DIR}" --shell /usr/sbin/nologin "${APP_USER}" 2>/dev/null \
        || useradd --system --home-dir "${BASE_DIR}" --shell /sbin/nologin "${APP_USER}"
    log "System user ${APP_USER} created."
fi
mkdir -p "${BASE_DIR}" "${APP_DIR}" "${WWW_ROOT}" "${STATIC_ROOT}" "${MEDIA_ROOT}" \
         "${ENV_DIR}" /var/log/flowds /var/lib/flowds
chown -R "${APP_USER}:${APP_USER}" "${BASE_DIR}" /var/log/flowds /var/lib/flowds
# The env file is 0640 root:flowds, but that is useless if the app user
# cannot traverse its directory: /etc/flowds must be group-owned by the
# app user too, or sourcing the env file (worker verification) fails
# with "Permission denied" even though systemd services start fine
# (systemd reads EnvironmentFile as root before dropping privileges).
chown "root:${APP_USER}" "${ENV_DIR}"
chmod 750 "${ENV_DIR}"

tick
step "Downloading FlowDS source"
# ------------------------------------------------------------------- source
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || echo /tmp)"
LOCAL_SRC=""
if [ -f "${SCRIPT_DIR}/../backend/manage.py" ] && [ -f "${SCRIPT_DIR}/../frontend/package.json" ]; then
    LOCAL_SRC="$(cd "${SCRIPT_DIR}/.." && pwd)"
fi
if [ -n "${LOCAL_SRC}" ] && [ "${LOCAL_SRC}" != "${APP_DIR}" ]; then
    log "Using local source: ${LOCAL_SRC}"
    SRC_DIR="${LOCAL_SRC}"
else
    if [ -d "${REPO_DIR}/.git" ]; then
        log "Updating source from GitHub"
        git -c safe.directory="${REPO_DIR}" -C "${REPO_DIR}" fetch --depth 1 origin main
        git -c safe.directory="${REPO_DIR}" -C "${REPO_DIR}" reset --hard origin/main
    else
        log "Downloading source from GitHub"
        rm -rf "${REPO_DIR}"
        git clone --depth 1 "${REPO_URL}" "${REPO_DIR}"
    fi
    SRC_DIR="${REPO_DIR}"
fi
# Sync runtime files only: no tests, no screenshots, no VCS, no AI/skill traces.
# --delete prunes files removed upstream; env/DB/uploads live outside APP_DIR.
rsync -a --delete \
    --exclude '.git/' \
    --exclude 'backend/tests/' \
    --exclude 'backend/.venv/' \
    --exclude 'frontend/node_modules/' \
    --exclude 'frontend/dist/' \
    --exclude 'frontend/screenshots/' \
    --exclude 'frontend/.angular/' \
    --exclude '__pycache__/' \
    --exclude '*.pyc' \
    --exclude 'venv/' \
    --exclude 'SPEC.md' \
    --exclude 'CONTRACT.md' \
    "${SRC_DIR}/" "${APP_DIR}/"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

tick
step "Preparing configuration"
# ---------------------------------------------------------------------- env
gen_secret() { openssl rand -hex 32; }
gen_password() { printf 'Aa1!%s' "$(openssl rand -hex 20)"; }
if [ ! -f "${ENV_FILE}" ]; then
    log "Creating config file and server secrets (kept only on this server)"
    DB_PASS="$(gen_password)"
    REDIS_PASS="$(gen_secret)"
    SECRET_KEY="$(gen_secret)$(gen_secret)"
    # Django must accept the local domain (and IP/localhost as fallback).
    ALLOWED="${DOMAIN},localhost,127.0.0.1,*"
    umask 027
    cat > "${ENV_FILE}" <<EOF
FLOWDS_SECRET_KEY=${SECRET_KEY}
FLOWDS_DEBUG=0
FLOWDS_ALLOWED_HOSTS=${ALLOWED}
FLOWDS_DOMAIN=${DOMAIN}
FLOWDS_DB_NAME=flowds
FLOWDS_DB_USER=flowds
FLOWDS_DB_PASSWORD=${DB_PASS}
FLOWDS_DB_HOST=127.0.0.1
FLOWDS_DB_PORT=3306
FLOWDS_REDIS_URL=redis://:${REDIS_PASS}@127.0.0.1:6379/0
FLOWDS_CELERY_BROKER_URL=redis://:${REDIS_PASS}@127.0.0.1:6379/1
FLOWDS_CELERY_RESULT_BACKEND=redis://:${REDIS_PASS}@127.0.0.1:6379/2
FLOWDS_STATIC_ROOT=${STATIC_ROOT}
FLOWDS_MEDIA_ROOT=${MEDIA_ROOT}
FLOWDS_COOKIE_SECURE=1
FLOWDS_HSTS_SECONDS=0
FLOWDS_TIME_ZONE=${FLOWDS_TZ}
TZ=${FLOWDS_TZ}
EOF
    umask 022
else
    log "Existing config file kept (repair/reinstall does not change secrets)."
    # Local install serves HTTPS for the local domain: accept that Host
    # (IP/localhost fallback included) and mark cookies Secure.
    for kv in "FLOWDS_ALLOWED_HOSTS=${DOMAIN},localhost,127.0.0.1,*" "FLOWDS_DOMAIN=${DOMAIN}" "FLOWDS_COOKIE_SECURE=1" "FLOWDS_HSTS_SECONDS=0"; do
        key="${kv%%=*}"
        if grep -q "^${key}=" "${ENV_FILE}"; then
            sed -i "s|^${key}=.*|${kv}|" "${ENV_FILE}"
        else
            printf '%s\n' "${kv}" >> "${ENV_FILE}"
        fi
    done
fi
# Self-heal the clock settings in an existing env file too (repair):
# the app, Celery and every child process run in Tehran time.
for kv in "FLOWDS_TIME_ZONE=${FLOWDS_TZ}" "TZ=${FLOWDS_TZ}"; do
    key="${kv%%=*}"
    if grep -q "^${key}=" "${ENV_FILE}"; then
        sed -i "s|^${key}=.*|${kv}|" "${ENV_FILE}"
    else
        printf '%s\n' "${kv}" >> "${ENV_FILE}"
    fi
done
chown "root:${APP_USER}" "${ENV_FILE}"
chmod 640 "${ENV_FILE}"
# shellcheck disable=SC1090
set -a; . "${ENV_FILE}"; set +a
: "${FLOWDS_DB_PASSWORD:?database password missing in ${ENV_FILE}}"
REDIS_PASS="$(printf '%s' "${FLOWDS_REDIS_URL}" | sed -n 's|redis://:\([^@]*\)@.*|\1|p')"

# MySQL password policy needs upper/lower/digit/special; rotate a weak
# database password left by an earlier installer run.
case "${FLOWDS_DB_PASSWORD}" in
    *[!a-z0-9]*[A-Z]*|*[A-Z]*[!a-z0-9]*) : ;;
    *)
        FLOWDS_DB_PASSWORD="$(gen_password)"
        sed -i "s|^FLOWDS_DB_PASSWORD=.*|FLOWDS_DB_PASSWORD=${FLOWDS_DB_PASSWORD}|" "${ENV_FILE}"
        export FLOWDS_DB_PASSWORD
        ;;
esac
tick
step "Setting up MySQL database"
# ------------------------------------------------------------- MySQL setup
systemctl enable mysql 2>/dev/null || systemctl enable mysqld 2>/dev/null || true
systemctl start mysql 2>/dev/null || systemctl start mysqld 2>/dev/null || true
for _ in $(seq 1 30); do
    mysqladmin --protocol=socket -u root ping >/dev/null 2>&1 && break
    sleep 2
done
mysqladmin --protocol=socket -u root ping >/dev/null 2>&1 \
    || die "MySQL did not start. Check: systemctl status mysql (or mysqld)."
# Root auth: distro MySQL allows socket auth; official MySQL generates a
# temporary root password in /var/log/mysqld.log that must be changed first.
MYSQL_ROOT=(mysql --protocol=socket -u root)
if [ -n "${FLOWDS_MYSQL_ROOT_PASSWORD:-}" ]; then
    MYSQL_ROOT+=("-p${FLOWDS_MYSQL_ROOT_PASSWORD}")
fi
if ! "${MYSQL_ROOT[@]}" -e "SELECT 1" >/dev/null 2>&1; then
    TEMP_PASS="$(grep -h "temporary password" /var/log/mysqld.log 2>/dev/null | tail -n1 | awk '{print $NF}')"
    [ -n "${TEMP_PASS}" ] || die "MySQL root login failed and no temporary password was found in /var/log/mysqld.log."
    ROOT_PASS="$(gen_password)"
    mysql --protocol=socket -u root --connect-expired-password -p"${TEMP_PASS}" \
        -e "ALTER USER 'root'@'localhost' IDENTIFIED BY '${ROOT_PASS}';" \
        || die "Changing the temporary MySQL root password failed."
    printf 'FLOWDS_MYSQL_ROOT_PASSWORD=%s\n' "${ROOT_PASS}" >> "${ENV_FILE}"
    MYSQL_ROOT=(mysql --protocol=socket -u root "-p${ROOT_PASS}")
fi
log "Creating FlowDS database and user in MySQL"
"${MYSQL_ROOT[@]}" <<SQL
CREATE DATABASE IF NOT EXISTS flowds CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'flowds'@'127.0.0.1' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
CREATE USER IF NOT EXISTS 'flowds'@'localhost' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
ALTER USER 'flowds'@'127.0.0.1' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
ALTER USER 'flowds'@'localhost' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON flowds.* TO 'flowds'@'127.0.0.1';
GRANT ALL PRIVILEGES ON flowds.* TO 'flowds'@'localhost';
FLUSH PRIVILEGES;
SQL
# MySQL clock in the same zone: load the named-zone tables, and only
# persist default-time-zone after CONVERT_TZ proves they really work
# (a named zone without tables would stop MySQL from starting).
if have mysql_tzinfo_to_sql && [ -f "/usr/share/zoneinfo/${FLOWDS_TZ}" ]; then
    # Load Tehran AND UTC: CONVERT_TZ with a named zone needs BOTH zones
    # in the tables, so loading Tehran alone made the check below return
    # NULL and the installer wrongly reported the tables as unloadable.
    # Errors go to the install log (stdout is already redirected there).
    { mysql_tzinfo_to_sql "/usr/share/zoneinfo/${FLOWDS_TZ}" "${FLOWDS_TZ}"
      mysql_tzinfo_to_sql /usr/share/zoneinfo/UTC UTC
    } | "${MYSQL_ROOT[@]}" --force mysql || true
fi
MYSQL_TZ_OK="$("${MYSQL_ROOT[@]}" -N -e "SELECT CONVERT_TZ('2026-01-01 12:00:00','+00:00','${FLOWDS_TZ}') IS NOT NULL" 2>/dev/null || echo 0)"
if [ "${MYSQL_TZ_OK}" != "1" ] && have mysql_tzinfo_to_sql && [ -d /usr/share/zoneinfo ]; then
    # Fallback: load the whole zoneinfo tree (the documented full load).
    mysql_tzinfo_to_sql /usr/share/zoneinfo | "${MYSQL_ROOT[@]}" --force mysql || true
    MYSQL_TZ_OK="$("${MYSQL_ROOT[@]}" -N -e "SELECT CONVERT_TZ('2026-01-01 12:00:00','+00:00','${FLOWDS_TZ}') IS NOT NULL" 2>/dev/null || echo 0)"
fi
if [ "${MYSQL_TZ_OK}" = "1" ]; then
    "${MYSQL_ROOT[@]}" -e "SET GLOBAL time_zone = '${FLOWDS_TZ}';" || true
    for cnf_dir in /etc/mysql/conf.d /etc/my.cnf.d; do
        if [ -d "${cnf_dir}" ]; then
            printf '[mysqld]\ndefault-time-zone = %s\n' "${FLOWDS_TZ}" \
                > "${cnf_dir}/flowds-timezone.cnf" || true
            break
        fi
    done
    log "MySQL time zone set to ${FLOWDS_TZ}."
else
    warn "MySQL time zone tables could not be loaded; database clock left as-is (the app stores UTC and displays Tehran time)."
fi

tick
step "Setting up Redis"
# ------------------------------------------------------------- Redis setup
REDIS_CONF=""
for cand in /etc/redis/redis.conf /etc/redis.conf /etc/redis/redis-server.conf; do
    [ -f "${cand}" ] && REDIS_CONF="${cand}" && break
done
if [ -n "${REDIS_CONF}" ] && [ -n "${REDIS_PASS}" ]; then
    cp -a "${REDIS_CONF}" "${REDIS_CONF}.flowds.bak" 2>/dev/null || true
    sed -i \
        -e 's/^bind .*/bind 127.0.0.1 ::1/' \
        -e 's/^protected-mode .*/protected-mode yes/' \
        -e '/^requirepass /d' \
        "${REDIS_CONF}"
    printf 'requirepass %s\n' "${REDIS_PASS}" >> "${REDIS_CONF}"
    chmod 640 "${REDIS_CONF}" 2>/dev/null || true
    if id redis >/dev/null 2>&1; then chown root:redis "${REDIS_CONF}" 2>/dev/null || true; fi
fi
systemctl enable redis-server 2>/dev/null || systemctl enable redis 2>/dev/null || true
systemctl restart redis-server 2>/dev/null || systemctl restart redis 2>/dev/null || true
if [ -n "${REDIS_PASS}" ]; then
    redis-cli -a "${REDIS_PASS}" --no-auth-warning ping >/dev/null 2>&1 \
        || die "Redis did not start or its password was not applied. Check: systemctl status redis-server."
else
    redis-cli ping >/dev/null 2>&1 || die "Redis did not start."
fi
log "Redis ready (localhost only, password protected)."

tick
step "Installing backend and running migrations"
# --------------------------------------------------------- backend install
log "Creating Python environment and installing backend dependencies"
if [ ! -x "${APP_DIR}/venv/bin/python" ]; then
    runuser -u "${APP_USER}" -- "${PYTHON_BIN}" -m venv "${APP_DIR}/venv"
fi
runuser -u "${APP_USER}" -- "${APP_DIR}/venv/bin/python" -m pip install --upgrade pip --quiet
runuser -u "${APP_USER}" -- "${APP_DIR}/venv/bin/python" -m pip install --quiet -r "${APP_DIR}/backend/requirements.txt"
cp "${APP_DIR}/deploy/flowds_prod_settings.py" "${APP_DIR}/backend/flowds_prod_settings.py"
chown "${APP_USER}:${APP_USER}" "${APP_DIR}/backend/flowds_prod_settings.py"

manage() {
    # Read the env file as the app user (0640 root:flowds) so secrets never
    # pass through the root shell's exported environment.
    runuser -u "${APP_USER}" -- bash -c '
        set -a; . "$1" || exit 1; set +a; shift
        export DJANGO_SETTINGS_MODULE=flowds_prod_settings PYTHONDONTWRITEBYTECODE=1
        exec "$@"' _ "${ENV_FILE}" "${APP_DIR}/venv/bin/python" "${APP_DIR}/backend/manage.py" "$@"
}
log "Running migrations"
manage migrate --noinput
log "Collecting static files"
manage collectstatic --noinput --clear >/dev/null
chown -R "${APP_USER}:${APP_USER}" "${STATIC_ROOT}" "${MEDIA_ROOT}"

tick
step "Creating initial admin"
# ------------------------------------------------------------- admin user
ADMIN_CREATED=0
if [ -z "${ADMIN_PASSWORD}" ]; then ADMIN_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=' | head -c 20)"; fi
ADMIN_EXISTS="$(manage shell -c "from django.contrib.auth import get_user_model; print('yes' if get_user_model().objects.filter(username='${ADMIN_USER}').exists() else 'no')" 2>/dev/null | tail -n1 || echo no)"
if [ "${ADMIN_EXISTS}" != "yes" ]; then
    export FLOWDS_NEW_ADMIN_USER="${ADMIN_USER}"
    export FLOWDS_NEW_ADMIN_EMAIL="${ADMIN_EMAIL}"
    export FLOWDS_NEW_ADMIN_PASSWORD="${ADMIN_PASSWORD}"
    manage shell -c "
import os
from django.contrib.auth import get_user_model
U = get_user_model()
u = U(username=os.environ['FLOWDS_NEW_ADMIN_USER'], email=os.environ.get('FLOWDS_NEW_ADMIN_EMAIL',''), is_staff=True, is_superuser=True, is_active=True)
u.set_password(os.environ['FLOWDS_NEW_ADMIN_PASSWORD'])
u.save()
print('created')
" >/dev/null
    ADMIN_CREATED=1
    log "Initial admin created."
else
    log "Admin ${ADMIN_USER} already exists; left untouched."
fi

tick
step "Building frontend"
# -------------------------------------------------------- frontend install
log "Installing frontend dependencies and building Angular"
cd "${APP_DIR}/frontend"
runuser -u "${APP_USER}" -- npm ci --no-audit --no-fund
# npm run build (NOT npx ng build): the prebuild script materialises the
# PWA PNG icons from their .b64 sources; bypassing it shipped a manifest
# whose icons 404ed, so the app could never be installed.
runuser -u "${APP_USER}" -- npm run build -- --configuration production
DIST_DIR=""
for cand in "${APP_DIR}/frontend/dist/flowds/browser" "${APP_DIR}/frontend/dist/flowds" "${APP_DIR}/frontend/dist/browser" "${APP_DIR}/frontend/dist"; do
    if [ -f "${cand}/index.html" ]; then DIST_DIR="${cand}"; break; fi
done
[ -n "${DIST_DIR}" ] || die "Frontend build output not found (frontend/dist)."
# PWA must really be live: manifest, service worker and install icons.
for pwa_file in manifest.webmanifest ngsw-worker.js ngsw.json icons/icon-192.png icons/icon-512.png icons/icon-maskable-512.png icons/apple-touch-icon.png; do
    [ -s "${DIST_DIR}/${pwa_file}" ] || die "PWA file missing from build output: ${pwa_file}"
done
log "PWA manifest, service worker and install icons present in build output."
rsync -a --delete "${DIST_DIR}/" "${WWW_ROOT}/"
# ngsw-worker.js is byte-identical across Angular builds, so browsers see
# no service-worker update after a repair and keep serving the old panel.
# Stamp it per repair: the changed script forces a fresh worker install,
# which prefetches the new shell/assets and claims open clients.
printf '\n/* FlowDS build %s */\n' "$(date +%s)" >> "${WWW_ROOT}/ngsw-worker.js"
chown -R "${APP_USER}:${APP_USER}" "${WWW_ROOT}"
cd "${BASE_DIR}"

tick
step "Installing services"
# ----------------------------------------------------------------- systemd
log "Installing systemd services"
for unit in flowds-web flowds-celery flowds-scheduler flowds-alerts flowds-celery-beat; do
    sed "s|__APP_DIR__|${APP_DIR}|g" "${APP_DIR}/deploy/systemd/${unit}.service" \
        > "/etc/systemd/system/${unit}.service"
    chmod 644 "/etc/systemd/system/${unit}.service"
done
systemctl daemon-reload
systemctl enable flowds-web flowds-celery flowds-scheduler flowds-alerts flowds-celery-beat >/dev/null
# Drop Celery beat's persistent schedule: it can keep an old tick interval
# alive across repairs, which made collection run at the wrong period.
rm -f /var/lib/flowds/celerybeat-schedule /var/lib/flowds/celerybeat-schedule.db \
      /var/lib/flowds/celerybeat-schedule.dat /var/lib/flowds/celerybeat-schedule.bak \
      /var/lib/flowds/celerybeat-schedule.dir
systemctl restart flowds-web flowds-celery flowds-scheduler flowds-alerts flowds-celery-beat

tick
step "Configuring Nginx"
# ------------------------------------------------------------------- nginx
log "Configuring Nginx"
SERVER_NAME="${DOMAIN}"
# Global fingerprint hiding (http level): no version, no OS.
mkdir -p /etc/nginx/conf.d
{
    echo "# FlowDS: hide web-server identity everywhere."
    echo "server_tokens off;"
    if nginx -V 2>&1 | grep -q 'headers-more'; then
        echo "more_clear_headers Server;"
        echo "more_clear_headers X-Powered-By;"
    fi
} > /etc/nginx/conf.d/flowds-fingerprint.conf
sed -e "s|__SERVER_NAME__|${SERVER_NAME}|g" \
    -e "s|__WWW_ROOT__|${WWW_ROOT}|g" \
    -e "s|__STATIC_ROOT__|${STATIC_ROOT}|g" \
    -e "s|__MEDIA_ROOT__|${MEDIA_ROOT}|g" \
    "${APP_DIR}/deploy/nginx/flowds.conf" > /etc/nginx/flowds-site.conf
if [ -d /etc/nginx/sites-available ]; then
    cp /etc/nginx/flowds-site.conf /etc/nginx/sites-available/flowds
    ln -sf /etc/nginx/sites-available/flowds /etc/nginx/sites-enabled/flowds
    rm -f /etc/nginx/flowds-site.conf
else
    mv /etc/nginx/flowds-site.conf /etc/nginx/conf.d/flowds.conf
fi
# Self-signed local CA + server certificate for the local domain.
# Existing CA/certificate are kept on repair so client trust stays valid;
# they are only created when missing.
SSL_DIR="/etc/flowds/ssl"
CA_CRT="${SSL_DIR}/flowds-local-ca.crt"
CA_KEY="${SSL_DIR}/flowds-local-ca.key"
SERVER_CRT="${SSL_DIR}/flowds-server.crt"
SERVER_KEY="${SSL_DIR}/flowds-server.key"
mkdir -p "${SSL_DIR}"
chmod 755 "${SSL_DIR}"
if [ ! -s "${CA_CRT}" ] || [ ! -s "${CA_KEY}" ]; then
    log "Generating local CA certificate"
    openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 -nodes \
        -keyout "${CA_KEY}" -out "${CA_CRT}" \
        -subj "/CN=FlowDS Local CA" \
        -addext "basicConstraints=critical,CA:TRUE" \
        -addext "keyUsage=critical,keyCertSign,cRLSign"
fi
if [ ! -s "${SERVER_CRT}" ] || [ ! -s "${SERVER_KEY}" ]; then
    log "Generating server certificate for ${DOMAIN}"
    openssl req -newkey rsa:2048 -sha256 -nodes \
        -keyout "${SERVER_KEY}" -out "${SSL_DIR}/flowds-server.csr" \
        -subj "/CN=${DOMAIN}"
    printf 'subjectAltName=DNS:%s,DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' "${DOMAIN}" \
        > "${SSL_DIR}/flowds-server.ext"
    openssl x509 -req -in "${SSL_DIR}/flowds-server.csr" \
        -CA "${CA_CRT}" -CAkey "${CA_KEY}" -CAcreateserial \
        -days 3650 -sha256 -out "${SERVER_CRT}" \
        -extfile "${SSL_DIR}/flowds-server.ext"
    rm -f "${SSL_DIR}/flowds-server.csr" "${SSL_DIR}/flowds-server.ext" "${SSL_DIR}/flowds-local-ca.srl"
fi
chmod 600 "${CA_KEY}" "${SERVER_KEY}"
chmod 644 "${CA_CRT}" "${SERVER_CRT}"
# Turn the rendered HTTP site into HTTPS + HTTP redirect. The template
# itself stays shared with the main installer; only this local copy of
# the rendered file is adjusted.
if [ -d /etc/nginx/sites-available ]; then
    SITE_CONF="/etc/nginx/sites-available/flowds"
else
    SITE_CONF="/etc/nginx/conf.d/flowds.conf"
fi
sed -i \
    -e 's|^    listen 80;|    listen 443 ssl;|' \
    -e 's|^    listen \[::\]:80;|    listen [::]:443 ssl;|' \
    -e "/^    server_name /a\\    ssl_certificate ${SERVER_CRT};\n    ssl_certificate_key ${SERVER_KEY};\n    ssl_protocols TLSv1.2 TLSv1.3;" \
    "${SITE_CONF}"
cat >> "${SITE_CONF}" <<EOF

# Local installer: plain HTTP only redirects to HTTPS.
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};
    server_tokens off;
    return 301 https://\$host\$request_uri;
}
EOF
if have getenforce && [ "$(getenforce 2>/dev/null)" = "Enforcing" ] && have setsebool; then
    setsebool -P httpd_can_network_connect 1 || true
    log "SELinux: allowed Nginx proxy connections"
fi
nginx -t
systemctl enable nginx >/dev/null 2>&1 || true
systemctl restart nginx

tick
step "Verifying installation"
# ------------------------------------------------------------------ verify
log "Final verification"
# A crash-looping service can look "active" in the instant right after
# restart (RestartSec=5): that is how a dead scheduler/collect worker
# passed verification while collection silently never ran. So snapshot
# every MainPID, prove each Celery worker answers a live ping, wait,
# then require the same PIDs still active.
VERIFY_SERVICES="flowds-web flowds-celery flowds-scheduler flowds-alerts flowds-celery-beat nginx"
declare -A SERVICE_PIDS=()
# shellcheck disable=SC2086 # service list is intentionally word-split
for svc in ${VERIFY_SERVICES}; do
    systemctl is-active --quiet "${svc}" \
        || die "Service ${svc} is not active after restart. Check: systemctl status ${svc} ; journalctl -u ${svc} -n 50 --no-pager"
    SERVICE_PIDS["${svc}"]="$(systemctl show -p MainPID --value "${svc}" 2>/dev/null || echo 0)"
    log "Service ${svc}: active (PID ${SERVICE_PIDS[${svc}]})"
done
# Live worker check: each worker has its own Celery hostname
# (collect@/scheduler@/alerts@), so a pong from each proves that exact
# worker is connected to the broker and consuming its queue, not merely
# that systemd started a process. Retry while workers finish starting,
# then fail clearly naming the worker that never answered.
celery_ping() {
    runuser -u "${APP_USER}" -- bash -c '
        set -a; . "$1" || exit 1; set +a
        export DJANGO_SETTINGS_MODULE=flowds_prod_settings PYTHONDONTWRITEBYTECODE=1
        cd "$2/backend" || exit 1
        exec "$2/venv/bin/celery" -A config.celery:app inspect ping --timeout=5' \
        _ "${ENV_FILE}" "${APP_DIR}" 2>&1 || true
}
PING_OUT=""
MISSING_WORKERS=""
for _ in $(seq 1 10); do
    PING_OUT="$(celery_ping)"
    MISSING_WORKERS=""
    for worker in collect scheduler alerts; do
        # Celery prints "->  collect@host: OK" (two spaces after ->).
        printf '%s\n' "${PING_OUT}" | grep -Eq "^->[[:space:]]+${worker}@" \
            || MISSING_WORKERS="${MISSING_WORKERS} ${worker}"
    done
    [ -z "${MISSING_WORKERS}" ] && break
    sleep 5
done
printf '%s\n' "${PING_OUT}"
[ -z "${MISSING_WORKERS}" ] \
    || die "Celery worker(s) not responding to ping:${MISSING_WORKERS} (collect=flowds-celery, scheduler=flowds-scheduler, alerts=flowds-alerts); traffic collection would not run. Check: systemctl status flowds-celery flowds-scheduler flowds-alerts ; journalctl -u flowds-scheduler -n 50 --no-pager"
log "Celery workers collect, scheduler and alerts all answered ping."
sleep 10
# shellcheck disable=SC2086 # service list is intentionally word-split
for svc in ${VERIFY_SERVICES}; do
    systemctl is-active --quiet "${svc}" \
        || die "Service ${svc} stopped during verification (crash loop?). Check: systemctl status ${svc} ; journalctl -u ${svc} -n 50 --no-pager"
    NOW_PID="$(systemctl show -p MainPID --value "${svc}" 2>/dev/null || echo 0)"
    if [ "${NOW_PID}" != "${SERVICE_PIDS[${svc}]}" ] || [ "${NOW_PID}" = "0" ]; then
        die "Service ${svc} restarted during verification (PID ${SERVICE_PIDS[${svc}]} -> ${NOW_PID}); it is crash-looping. Check: journalctl -u ${svc} -n 50 --no-pager"
    fi
    log "Service ${svc}: still active, same PID ${NOW_PID}"
done
HEALTH=""
for _ in $(seq 1 20); do
    HEALTH="$(curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1:${WEB_PORT}/health/" 2>/dev/null || true)"
    [ -n "${HEALTH}" ] && break
    sleep 2
done
[ -n "${HEALTH}" ] || die "No health response from the backend: journalctl -u flowds-web -n 50"
log "Backend health: ${HEALTH}"
NGINX_HEALTH="$(curl -fsS --cacert "${CA_CRT}" --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/health/" 2>/dev/null || true)"
[ -n "${NGINX_HEALTH}" ] || die "No health response from Nginx."
log "Nginx health: ${NGINX_HEALTH}"
for pwa_path in /manifest.webmanifest /ngsw-worker.js /ngsw.json /icons/icon-192.png /icons/icon-512.png /icons/icon-maskable-512.png /icons/apple-touch-icon.png; do
    [ -s "${WWW_ROOT}${pwa_path}" ] || die "PWA file missing from web root: ${pwa_path}"
    curl -fsS --cacert "${CA_CRT}" --resolve "${DOMAIN}:443:127.0.0.1" -o /dev/null "https://${DOMAIN}${pwa_path}" \
        || die "PWA file not served by Nginx: ${pwa_path}"
done
log "PWA manifest, service worker and icons are served by Nginx."
# The shell must reference CSS/JS that Nginx actually serves with the
# right content type; a stale shell or missing hashed asset renders an
# unstyled/broken dashboard even though the build itself succeeded.
SHELL_HTML="$(cat "${WWW_ROOT}/index.html")"
for asset in $(printf '%s' "${SHELL_HTML}" | grep -oE '(href|src)="[^"]+\.(css|js)"' | sed -E 's/^(href|src)="//; s/"$//' | sort -u); do
    [ -s "${WWW_ROOT}/${asset}" ] || die "Build asset missing from web root: ${asset}"
    ASSET_HDRS="$(curl -fsSI --cacert "${CA_CRT}" --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/${asset}" 2>/dev/null || true)"
    case "${asset}" in
        *.css) printf '%s' "${ASSET_HDRS}" | grep -qi '^content-type:.*text/css' || die "CSS asset not served as text/css: ${asset}" ;;
        *.js) printf '%s' "${ASSET_HDRS}" | grep -qiE '^content-type:.*(javascript|ecmascript)' || die "JS asset not served as JavaScript: ${asset}" ;;
    esac
done
log "Shell CSS/JS assets are served by Nginx with correct content types."
SERVER_HDR="$(curl -sI --cacert "${CA_CRT}" --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/" | grep -i '^server:' || true)"
case "${SERVER_HDR}" in
    *[0-9]*.[0-9]*|*Ubuntu*|*Debian*|*CentOS*|*AlmaLinux*)
        warn "Server header still exposes version/OS: ${SERVER_HDR}" ;;
    *) log "Server header has no version or OS name: ${SERVER_HDR:-<removed>}" ;;
esac

tick
SERVER_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
[ -n "${SERVER_IP}" ] || SERVER_IP="<server-IP>"
say ""
say "  FlowDS installation completed successfully."
say "  Panel URL        : https://${DOMAIN}/"
say "  CA certificate   : ${CA_CRT}"
say "  Copy that CA file to Windows and import it into"
say "  Trusted Root Certification Authorities, then the browser trusts the panel."
say "  Point ${DOMAIN} to ${SERVER_IP} in local DNS or the hosts file."
if [ "${ADMIN_CREATED}" -eq 1 ]; then
    say "  Admin username   : ${ADMIN_USER}"
    say "  Admin password   : ${ADMIN_PASSWORD}  (shown only once)"
    say "  Change the password from inside the panel after first login."
fi
case "${CLOCK_SYNCED}" in
    1) CLOCK_STATE="NTP synchronized (time.windows.com preferred)" ;;
    2) CLOCK_STATE="clock verified (host/HTTPS), NTP enabled" ;;
    *) CLOCK_STATE="NTP enabled, sync pending" ;;
esac
say "  Time zone        : ${FLOWDS_TZ} (server, database and panel; ${CLOCK_STATE})"
say "  Firewall         : open ports 80 and 443 (ufw allow 80,443/tcp or firewall-cmd --add-service=http --add-service=https --permanent)."
say "  Update / repair  : curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install-local.sh -o /tmp/flowds-install-local.sh && sudo bash /tmp/flowds-install-local.sh --repair"
[ "${REPAIR}" -eq 1 ] && say "  Repair mode: database, settings and uploads were kept."
say ""
exit 0
