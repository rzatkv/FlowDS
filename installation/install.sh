#!/usr/bin/env bash
# FlowDS installer / repair — Debian/Ubuntu + RHEL family (AlmaLinux/Rocky/CentOS/Fedora).
#
# One-line install:
#   curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh | sudo bash
# With a domain + free Let's Encrypt certificate:
#   curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh | sudo bash -s -- --domain flowds.example.com --email admin@example.com --ssl
# Update / repair (keeps database, env file, uploads; prunes upstream-deleted files):
#   sudo bash /opt/flowds/app/installation/install.sh --repair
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

REPAIR=0
DOMAIN="${FLOWDS_DOMAIN:-}"
EMAIL="${FLOWDS_EMAIL:-}"
WANT_SSL=0
ADMIN_USER="${FLOWDS_ADMIN_USER:-admin}"
ADMIN_EMAIL="${FLOWDS_ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${FLOWDS_ADMIN_PASSWORD:-}"

log()  { printf '\033[1;32m[FlowDS]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[FlowDS] هشدار:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[FlowDS] خطا:\033[0m %s\n' "$*" >&2; exit 1; }
trap 'die "نصب در خط ${LINENO} متوقف شد (کد خطا: $?). لاگ بالا علت را نشان می‌دهد."' ERR

usage() {
    cat <<'EOF'
FlowDS installer
  --repair              به‌روزرسانی/تعمیر: کد تازه، وابستگی‌ها، بیلد، migrate، ری‌استارت
  --domain <domain>     دامنه پنل (برای Nginx و گواهی SSL)
  --email <email>       ایمیل برای Let's Encrypt و ادمین اولیه
  --ssl                 گرفتن گواهی رایگان Let's Encrypt (نیازمند --domain و --email)
  --admin-user <name>   نام کاربری ادمین اولیه (پیش‌فرض: admin)
  --help                نمایش راهنما
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --repair) REPAIR=1; shift ;;
        --domain) DOMAIN="${2:-}"; shift 2 ;;
        --email) EMAIL="${2:-}"; shift 2 ;;
        --ssl) WANT_SSL=1; shift ;;
        --admin-user) ADMIN_USER="${2:-}"; shift 2 ;;
        --help|-h) usage; exit 0 ;;
        *) die "گزینه ناشناخته: $1 (راهنما: --help)" ;;
    esac
done

[ "$(id -u)" -eq 0 ] || die "این نصب‌کننده باید با root اجرا شود: sudo bash install.sh"
printf '%s' "${ADMIN_USER}" | grep -qE '^[A-Za-z0-9_.-]+$' || die "نام کاربری ادمین فقط می‌تواند حرف/عدد و _ . - داشته باشد."

# ---------------------------------------------------------------- OS detect
[ -r /etc/os-release ] || die "سیستم‌عامل شناسایی نشد (/etc/os-release نیست)."
# shellcheck disable=SC1091
. /etc/os-release
OS_ID="${ID:-}"
OS_LIKE="${ID_LIKE:-}"
FAMILY=""
case " ${OS_ID} ${OS_LIKE} " in
    *" debian "*|*" ubuntu "*) FAMILY="debian" ;;
    *" rhel "*|*" centos "*|*" fedora "*|*" almalinux "*|*" rocky "*) FAMILY="rhel" ;;
esac
[ -n "${FAMILY}" ] || die "سیستم‌عامل پشتیبانی نمی‌شود: ${OS_ID}. فقط Debian/Ubuntu و خانواده RHEL."
log "سیستم‌عامل: ${PRETTY_NAME:-$OS_ID} (خانواده: ${FAMILY})"

export DEBIAN_FRONTEND=noninteractive
pkg_update() {
    if [ "${FAMILY}" = "debian" ]; then
        apt-get update -y || warn "apt-get update ناموفق بود؛ با کش موجود ادامه می‌دهم."
    else
        dnf makecache -y || warn "dnf makecache ناموفق بود؛ با کش موجود ادامه می‌دهم."
    fi
}
pkg_install() {
    log "نصب بسته‌ها: $*"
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

pkg_update

# ------------------------------------------------------------ base packages
BASE_PKGS_DEBIAN="ca-certificates curl gnupg git rsync openssl build-essential pkg-config"
BASE_PKGS_RHEL="ca-certificates curl gnupg2 git rsync openssl gcc gcc-c++ make pkgconf-pkg-config"
MISSING=""
for cmd in curl git rsync openssl; do have "${cmd}" || MISSING="${MISSING} ${cmd}"; done
if [ -n "${MISSING}" ] || ! have gcc; then
    # shellcheck disable=SC2086 # package lists are intentionally word-split
    if [ "${FAMILY}" = "debian" ]; then pkg_install ${BASE_PKGS_DEBIAN}; else pkg_install ${BASE_PKGS_RHEL}; fi
fi
for cmd in curl git rsync openssl gcc; do have "${cmd}" || die "ابزار لازم نصب نشد: ${cmd}"; done

# ------------------------------------------------------------------- Python
PYTHON_BIN=""
for cand in python3.13 python3.12 python3; do
    if have "${cand}"; then
        ver="$("${cand}" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null || echo 0.0)"
        if version_ge "${ver}" "3.12"; then PYTHON_BIN="$(command -v "${cand}")"; break; fi
    fi
done
if [ -z "${PYTHON_BIN}" ]; then
    log "Python 3.12+ پیدا نشد؛ نصب می‌کنم…"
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
[ -n "${PYTHON_BIN}" ] || die "Python 3.12 یا بالاتر لازم است و روی این سیستم نصب نشد. دستی نصب کنید و دوباره اجرا کنید."
"${PYTHON_BIN}" -m venv --help >/dev/null 2>&1 || {
    if [ "${FAMILY}" = "debian" ]; then pkg_install python3-venv; fi
}
log "Python: $("${PYTHON_BIN}" --version 2>&1) (${PYTHON_BIN})"

# --------------------------------------------------------------------- Node
NODE_OK=0
if have node; then
    node_ver="$(node --version | sed 's/^v//')"
    version_ge "${node_ver}" "24.0.0" && NODE_OK=1
fi
if [ "${NODE_OK}" -eq 0 ]; then
    log "Node.js 24 پیدا نشد؛ از NodeSource نصب می‌کنم…"
    if [ "${FAMILY}" = "debian" ]; then
        curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
        pkg_install nodejs
    else
        curl -fsSL https://rpm.nodesource.com/setup_24.x | bash -
        pkg_install nodejs
    fi
fi
have node && have npm || die "Node.js/npm نصب نشد."
log "Node: $(node --version) / npm: $(npm --version)"

# -------------------------------------------------------------------- MySQL
mysql_major() {
    local out=""
    if have mysqld; then out="$(mysqld --version 2>/dev/null || true)"; fi
    if [ -z "${out}" ] && have mysql; then out="$(mysql --version 2>/dev/null || true)"; fi
    printf '%s' "${out}" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1 || true
}
MYSQL_VER="$(mysql_major)"
if [ -z "${MYSQL_VER}" ] || ! version_ge "${MYSQL_VER}" "9.0.0"; then
    log "MySQL 9 پیدا نشد (فعلی: ${MYSQL_VER:-هیچ})؛ نصب می‌کنم…"
    if [ "${FAMILY}" = "debian" ]; then
        if ! pkg_install mysql-server mysql-client 2>/dev/null; then
            # Official MySQL APT repository (MySQL 9 innovation series).
            tmpdeb="$(mktemp --suffix=.deb)"
            curl -fsSL -o "${tmpdeb}" https://dev.mysql.com/get/mysql-apt-config_0.8.36-1_all.deb \
                || die "دانلود مخزن رسمی MySQL ناموفق بود؛ اتصال اینترنت سرور را بررسی کنید."
            DEBIAN_FRONTEND=noninteractive dpkg -i "${tmpdeb}" || true
            rm -f "${tmpdeb}"
            pkg_update
            pkg_install mysql-server mysql-client
        fi
    else
        if ! pkg_install mysql-server mysql 2>/dev/null; then
            dnf install -y https://dev.mysql.com/get/mysql84-community-release-el9-1.noarch.rpm || true
            pkg_install mysql-community-server mysql-community-client
        fi
    fi
    MYSQL_VER="$(mysql_major)"
fi
[ -n "${MYSQL_VER}" ] || die "MySQL نصب نشد."
version_ge "${MYSQL_VER}" "9.0.0" || die "MySQL نصب‌شده نسخه ${MYSQL_VER} است؛ FlowDS به MySQL 9 یا بالاتر نیاز دارد. از مخزن رسمی MySQL نسخه 9 را نصب کنید و دوباره اجرا کنید."
log "MySQL: ${MYSQL_VER}"

# -------------------------------------------------------------------- Redis
if ! have redis-server; then
    log "Redis پیدا نشد؛ نصب می‌کنم…"
    if [ "${FAMILY}" = "debian" ]; then pkg_install redis-server; else pkg_install redis; fi
fi
have redis-server || die "Redis نصب نشد."
log "Redis: $(redis-server --version | grep -oE 'v=[0-9.]+' | head -n1)"

# -------------------------------------------------------------------- Nginx
if ! have nginx; then
    log "Nginx پیدا نشد؛ نصب می‌کنم…"
    pkg_install nginx
fi
have nginx || die "Nginx نصب نشد."
log "Nginx نصب است (نسخه در خروجی عمومی نمایش داده نمی‌شود)."

# -------------------------------------------------------------- user + dirs
if ! id "${APP_USER}" >/dev/null 2>&1; then
    useradd --system --home-dir "${BASE_DIR}" --shell /usr/sbin/nologin "${APP_USER}" 2>/dev/null \
        || useradd --system --home-dir "${BASE_DIR}" --shell /sbin/nologin "${APP_USER}"
    log "کاربر سیستمی ${APP_USER} ساخته شد."
fi
mkdir -p "${BASE_DIR}" "${APP_DIR}" "${WWW_ROOT}" "${STATIC_ROOT}" "${MEDIA_ROOT}" \
         "${ENV_DIR}" /var/log/flowds /var/lib/flowds
chown -R "${APP_USER}:${APP_USER}" "${BASE_DIR}" /var/log/flowds /var/lib/flowds
chmod 750 "${ENV_DIR}"

# ------------------------------------------------------------------- source
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_SRC=""
if [ -f "${SCRIPT_DIR}/../backend/manage.py" ] && [ -f "${SCRIPT_DIR}/../frontend/package.json" ]; then
    LOCAL_SRC="$(cd "${SCRIPT_DIR}/.." && pwd)"
fi
if [ -n "${LOCAL_SRC}" ] && [ "${LOCAL_SRC}" != "${APP_DIR}" ]; then
    log "سورس محلی استفاده می‌شود: ${LOCAL_SRC}"
    SRC_DIR="${LOCAL_SRC}"
else
    if [ -d "${REPO_DIR}/.git" ]; then
        log "به‌روزرسانی سورس از گیت‌هاب…"
        git -C "${REPO_DIR}" fetch --depth 1 origin main
        git -C "${REPO_DIR}" reset --hard origin/main
    else
        log "دریافت سورس از گیت‌هاب…"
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

# ---------------------------------------------------------------------- env
gen_secret() { openssl rand -hex 32; }
if [ ! -f "${ENV_FILE}" ]; then
    log "ساخت فایل تنظیمات و رازهای سرور (فقط روی همین سرور می‌مانند)…"
    DB_PASS="$(gen_secret)"
    REDIS_PASS="$(gen_secret)"
    SECRET_KEY="$(gen_secret)$(gen_secret)"
    ALLOWED="localhost,127.0.0.1"
    [ -n "${DOMAIN}" ] && ALLOWED="${DOMAIN},${ALLOWED}"
    umask 027
    cat > "${ENV_FILE}" <<EOF
FLOWDS_SECRET_KEY=${SECRET_KEY}
FLOWDS_DEBUG=0
FLOWDS_ALLOWED_HOSTS=${ALLOWED}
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
FLOWDS_COOKIE_SECURE=0
FLOWDS_HSTS_SECONDS=0
EOF
    umask 022
else
    log "فایل تنظیمات موجود حفظ شد (repair/نصب مجدد رازها را عوض نمی‌کند)."
    if [ -n "${DOMAIN}" ] && ! grep -q "^FLOWDS_ALLOWED_HOSTS=.*${DOMAIN}" "${ENV_FILE}"; then
        sed -i "s|^FLOWDS_ALLOWED_HOSTS=|FLOWDS_ALLOWED_HOSTS=${DOMAIN},|" "${ENV_FILE}"
    fi
fi
chown "root:${APP_USER}" "${ENV_FILE}"
chmod 640 "${ENV_FILE}"
# shellcheck disable=SC1090
set -a; . "${ENV_FILE}"; set +a
: "${FLOWDS_DB_PASSWORD:?رمز دیتابیس در ${ENV_FILE} نیست}"
REDIS_PASS="$(printf '%s' "${FLOWDS_REDIS_URL}" | sed -n 's|redis://:\([^@]*\)@.*|\1|p')"

# ------------------------------------------------------------- MySQL setup
systemctl enable mysql 2>/dev/null || systemctl enable mysqld 2>/dev/null || true
systemctl start mysql 2>/dev/null || systemctl start mysqld 2>/dev/null || true
for _ in $(seq 1 30); do
    mysqladmin --protocol=socket -u root ping >/dev/null 2>&1 && break
    sleep 2
done
mysqladmin --protocol=socket -u root ping >/dev/null 2>&1 \
    || die "MySQL بالا نیامد. وضعیت: systemctl status mysql (یا mysqld) را بررسی کنید."
log "ساخت دیتابیس و کاربر FlowDS در MySQL…"
mysql --protocol=socket -u root <<SQL
CREATE DATABASE IF NOT EXISTS flowds CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'flowds'@'127.0.0.1' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
CREATE USER IF NOT EXISTS 'flowds'@'localhost' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
ALTER USER 'flowds'@'127.0.0.1' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
ALTER USER 'flowds'@'localhost' IDENTIFIED BY '${FLOWDS_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON flowds.* TO 'flowds'@'127.0.0.1';
GRANT ALL PRIVILEGES ON flowds.* TO 'flowds'@'localhost';
FLUSH PRIVILEGES;
SQL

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
        || die "Redis بالا نیامد یا رمز آن اعمال نشد. وضعیت: systemctl status redis-server را بررسی کنید."
else
    redis-cli ping >/dev/null 2>&1 || die "Redis بالا نیامد."
fi
log "Redis آماده است (فقط localhost + رمز)."

# --------------------------------------------------------- backend install
log "ساخت محیط پایتون و نصب وابستگی‌های بک‌اند…"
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
        set -a; . "$1"; set +a; shift
        export DJANGO_SETTINGS_MODULE=flowds_prod_settings PYTHONDONTWRITEBYTECODE=1
        exec "$@"' _ "${ENV_FILE}" "${APP_DIR}/venv/bin/python" "${APP_DIR}/backend/manage.py" "$@"
}
log "اجرای migrate…"
manage migrate --noinput
log "جمع‌آوری فایل‌های استاتیک…"
manage collectstatic --noinput --clear >/dev/null
chown -R "${APP_USER}:${APP_USER}" "${STATIC_ROOT}" "${MEDIA_ROOT}"

# ------------------------------------------------------------- admin user
ADMIN_CREATED=0
if [ -z "${ADMIN_PASSWORD}" ]; then ADMIN_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=' | head -c 20)"; fi
ADMIN_EXISTS="$(manage shell -c "from django.contrib.auth import get_user_model; print('yes' if get_user_model().objects.filter(username='${ADMIN_USER}').exists() else 'no')" 2>/dev/null | tail -n1 || echo no)"
if [ "${ADMIN_EXISTS}" != "yes" ]; then
    export FLOWDS_NEW_ADMIN_USER="${ADMIN_USER}"
    export FLOWDS_NEW_ADMIN_EMAIL="${ADMIN_EMAIL:-${EMAIL}}"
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
    log "ادمین اولیه ساخته شد."
else
    log "ادمین «${ADMIN_USER}» از قبل هست؛ دست نخورد."
fi

# -------------------------------------------------------- frontend install
log "نصب وابستگی‌های فرانت‌اند و بیلد Angular…"
cd "${APP_DIR}/frontend"
runuser -u "${APP_USER}" -- npm ci --no-audit --no-fund
runuser -u "${APP_USER}" -- npx ng build --configuration production
DIST_DIR=""
for cand in "${APP_DIR}/frontend/dist/flowds/browser" "${APP_DIR}/frontend/dist/flowds" "${APP_DIR}/frontend/dist/browser" "${APP_DIR}/frontend/dist"; do
    if [ -f "${cand}/index.html" ]; then DIST_DIR="${cand}"; break; fi
done
[ -n "${DIST_DIR}" ] || die "خروجی بیلد فرانت‌اند پیدا نشد (frontend/dist)."
rsync -a --delete "${DIST_DIR}/" "${WWW_ROOT}/"
chown -R "${APP_USER}:${APP_USER}" "${WWW_ROOT}"
cd "${BASE_DIR}"

# ----------------------------------------------------------------- systemd
log "نصب سرویس‌های systemd…"
for unit in flowds-web flowds-celery flowds-celery-beat; do
    sed "s|__APP_DIR__|${APP_DIR}|g" "${APP_DIR}/deploy/systemd/${unit}.service" \
        > "/etc/systemd/system/${unit}.service"
    chmod 644 "/etc/systemd/system/${unit}.service"
done
systemctl daemon-reload
systemctl enable flowds-web flowds-celery flowds-celery-beat >/dev/null
systemctl restart flowds-web flowds-celery flowds-celery-beat

# ------------------------------------------------------------------- nginx
log "تنظیم Nginx…"
SERVER_NAME="${DOMAIN:-_}"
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
nginx -t
systemctl enable nginx >/dev/null 2>&1 || true
systemctl restart nginx

# --------------------------------------------------------------------- SSL
# On --repair the Nginx site is re-rendered, which would drop certbot's SSL
# block; if a certificate already exists for the domain, reinstall it.
if [ "${WANT_SSL}" -eq 0 ] && [ -n "${DOMAIN}" ] && [ -d "/etc/letsencrypt/live/${DOMAIN}" ] && have certbot; then
    WANT_SSL=1
    [ -n "${EMAIL}" ] || EMAIL="admin@${DOMAIN}"
fi
if [ "${WANT_SSL}" -eq 1 ]; then
    [ -n "${DOMAIN}" ] && [ -n "${EMAIL}" ] || die "برای SSL باید --domain و --email داده شود."
    if ! have certbot; then
        log "نصب certbot…"
        if [ "${FAMILY}" = "debian" ]; then pkg_install certbot python3-certbot-nginx; else pkg_install certbot python3-certbot-nginx; fi
    fi
    certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos -m "${EMAIL}" --redirect
    sed -i 's/^FLOWDS_COOKIE_SECURE=.*/FLOWDS_COOKIE_SECURE=1/' "${ENV_FILE}"
    sed -i 's/^FLOWDS_HSTS_SECONDS=.*/FLOWDS_HSTS_SECONDS=31536000/' "${ENV_FILE}"
    systemctl restart flowds-web
    log "گواهی SSL فعال شد: https://${DOMAIN}"
fi

# ------------------------------------------------------------------ verify
log "بررسی نهایی…"
for svc in flowds-web flowds-celery flowds-celery-beat nginx; do
    systemctl is-active --quiet "${svc}" || die "سرویس ${svc} فعال نیست: systemctl status ${svc}"
    log "سرویس ${svc}: فعال"
done
HEALTH=""
for _ in $(seq 1 20); do
    HEALTH="$(curl -fsS -H "Host: ${DOMAIN:-localhost}" "http://127.0.0.1:${WEB_PORT}/health/" 2>/dev/null || true)"
    [ -n "${HEALTH}" ] && break
    sleep 2
done
[ -n "${HEALTH}" ] || die "پاسخ health از بک‌اند گرفته نشد: journalctl -u flowds-web -n 50"
log "health بک‌اند: ${HEALTH}"
NGINX_HEALTH="$(curl -fsS -H "Host: ${DOMAIN:-localhost}" "http://127.0.0.1/health/" 2>/dev/null || true)"
[ -n "${NGINX_HEALTH}" ] || die "پاسخ health از Nginx گرفته نشد."
log "health از Nginx: ${NGINX_HEALTH}"
SERVER_HDR="$(curl -sI -H "Host: ${DOMAIN:-localhost}" "http://127.0.0.1/" | grep -i '^server:' || true)"
case "${SERVER_HDR}" in
    *[0-9]*.[0-9]*|*Ubuntu*|*Debian*|*CentOS*|*AlmaLinux*)
        warn "هدر Server هنوز اطلاعات نسخه/سیستم‌عامل دارد: ${SERVER_HDR}" ;;
    *) log "هدر Server بدون نسخه و نام سیستم‌عامل است: ${SERVER_HDR:-<حذف‌شده>}" ;;
esac

echo
log "نصب FlowDS کامل شد ✅"
if [ -n "${DOMAIN}" ]; then
    if [ "${WANT_SSL}" -eq 1 ]; then echo "  آدرس پنل: https://${DOMAIN}"; else echo "  آدرس پنل: http://${DOMAIN}"; fi
else
    echo "  آدرس پنل: http://<IP-سرور>/  (برای دامنه و SSL: install.sh --domain ... --email ... --ssl)"
fi
if [ "${ADMIN_CREATED}" -eq 1 ]; then
    echo "  نام کاربری ادمین: ${ADMIN_USER}"
    echo "  رمز عبور ادمین (فقط همین یک بار نمایش داده می‌شود): ${ADMIN_PASSWORD}"
    echo "  بعد از اولین ورود، رمز را از داخل پنل عوض کنید."
fi
echo "  فایروال: پورت‌های 80 و 443 را باز کنید (ufw allow 80,443/tcp یا firewall-cmd --add-service=http --add-service=https --permanent)."
echo "  به‌روزرسانی/تعمیر: sudo bash ${APP_DIR}/installation/install.sh --repair"
[ "${REPAIR}" -eq 1 ] && log "حالت repair انجام شد؛ دیتابیس، تنظیمات و فایل‌های آپلودی حفظ شدند."
exit 0
