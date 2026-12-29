import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

/**
 * Demo mode (GitHub Pages): when the panel is served from
 * rzatkv.github.io (or under the /FlowDS/ base path), every /api/v1/
 * request is answered in the browser from seeded mock data shaped
 * exactly like the real Django API responses. The live panel never
 * matches this check, so production behaviour is untouched.
 */
export const isDemo: boolean =
  typeof location !== 'undefined' &&
  (location.hostname.endsWith('.github.io') || location.pathname.startsWith('/FlowDS/'));

const GiB = 1024 ** 3;
/** Same display rule as the panel: >=1 GiB GiB/TiB, <1 GiB MiB, <1 MiB bytes. */
function demoDisplay(b: number): { value: number; unit: string } {
  const abs = Math.abs(b);
  if (abs < 1024 ** 2) return { value: Math.trunc(b), unit: 'B' };
  if (abs < GiB) return { value: Math.round(b / 1024 ** 2 * 100) / 100, unit: 'MiB' };
  const unit = abs >= 1024 ** 4 ? 'TiB' : 'GiB';
  return { value: Math.round(b / (unit === 'TiB' ? 1024 ** 4 : GiB) * 100) / 100, unit };
}
function demoTraffic(b: number): string {
  const d = demoDisplay(b);
  return `${d.value} ${d.unit}`;
}
const now = (): string => new Date().toISOString();
const daysAgo = (d: number, h = 0): string =>
  new Date(Date.now() - d * 86400000 - h * 3600000).toISOString();

type Row = Record<string, unknown> & { id: number };

const user: Row = {
  id: 1, username: 'demo', email: 'demo@flowds.example', phone: '09120000000',
  first_name: 'مدیر', last_name: 'دمو', full_name: 'مدیر دمو',
  two_factor_enabled: false, language: 'fa', is_active: true,
  roles: [1], role_names: ['مدیر کل'],
};

const settings: Record<string, unknown> = {
  captcha_google_enabled: false, captcha_custom_enabled: false,
  google_site_key: '', has_google_secret: false, google_client_id: '',
  google_login_enabled: false, telegram_bot_username: '',
  telegram_login_enabled: false, has_telegram_bot_token: false,
  sms_provider: 'ippanel', sms_username: '', has_sms_password: false,
  has_sms_api_key: false, sms_sender: '3000505',
  sms_template: 'مشتری گرامی، ترافیک سرویس شما به %percent% درصد رسید.',
  language: 'fa', panel_name_fa: 'FlowDS', panel_name_en: 'FlowDS',
  email_host: '', email_port: 587, email_username: '', has_email_password: false,
  email_from_address: '', email_from_name: '', email_security: 'tls', email_timeout: 15,
  session_hours: 168, terminal_enabled: true, terminal_device_ids: [1, 2],
};

const customers: Row[] = [
  { id: 1, customer_code: 'C-1001', full_name: 'Alireza Nowruzi', company_name: null, email: 'alireza@example.com', phone: '09121111111' },
  { id: 2, customer_code: 'C-1002', full_name: 'Sara Mohammadi', company_name: 'شرکت داده‌پرداز پارس', email: 'sara@example.com', phone: '09122222222' },
  { id: 3, customer_code: 'C-1003', full_name: 'Reza Karimi', company_name: null, email: 'reza@example.com', phone: '09123333333' },
  { id: 4, customer_code: 'C-1004', full_name: 'Maryam Ahmadi', company_name: 'هاستینگ ابری آریا', email: 'maryam@example.com', phone: '09124444444' },
  { id: 5, customer_code: 'C-1005', full_name: 'Hossein Rahimi', company_name: null, email: 'hossein@example.com', phone: '09125555555' },
  { id: 6, customer_code: 'C-1006', full_name: 'Fatemeh Zahra Hosseini', company_name: 'شبکه‌گستر تهران', email: 'fatemeh@example.com', phone: '09126666666' },
];

const devices: Row[] = [
  { id: 1, name: 'Nexus-9000v-Core', ip: '172.16.1.1', ssh_port: 22, username: 'admin', has_password: true, model: 'Nexus9000v', hostname: 'NX-CORE-01', os_version: 'NX-OS 10.4(2)', terminal_enabled: true, created_at: daysAgo(60), updated_at: daysAgo(1) },
  { id: 2, name: 'Cisco-7606-Edge', ip: '172.16.1.233', ssh_port: 22, username: 'admin', has_password: true, model: 'Cisco 7606', hostname: 'IDC-7606', os_version: 'IOS 15.5(3)S', terminal_enabled: true, created_at: daysAgo(90), updated_at: daysAgo(2) },
  { id: 3, name: 'Nexus-9300-Agg', ip: '172.16.1.2', ssh_port: 22, username: 'netops', has_password: true, model: 'Nexus9300', hostname: 'NX-AGG-01', os_version: 'NX-OS 10.3(4)', terminal_enabled: false, created_at: daysAgo(30), updated_at: daysAgo(3) },
];

const monitors: Row[] = [
  { id: 1, device_name: 'NetFlow-Collector-01', nfsen_ip: '172.16.1.234', nfsen_domain: 'https://netflow.example.ir/nfsen-api', has_api_key: true, collect_interval_minutes: 3, last_test_ok: true, last_test_at: daysAgo(0, 1), last_collected_at: daysAgo(0, 0), collect_degraded: false, degraded_since: null, degraded_reason: '', last_gap_started_at: daysAgo(2, 3), last_gap_ended_at: daysAgo(2, 1), disk_used_percent: 42.5, disk_critical: false },
  { id: 2, device_name: 'NetFlow-Collector-02', nfsen_ip: '172.16.1.235', nfsen_domain: 'https://netflow2.example.ir/nfsen-api', has_api_key: true, collect_interval_minutes: 5, last_test_ok: true, last_test_at: daysAgo(0, 2), last_collected_at: daysAgo(0, 3), collect_degraded: true, degraded_since: daysAgo(0, 3), degraded_reason: 'دیسک سرور NfSen در وضعیت بحرانی است (97.5٪)', last_gap_started_at: daysAgo(0, 3), last_gap_ended_at: null, disk_used_percent: 97.5, disk_critical: true },
];

const monitorInterfaces: Record<number, Record<string, unknown>[]> = {
  1: [
    { router: 'Cisco7606', router_name: 'Cisco7606', ifindex: 60, interface: 'Port-channel2.1351', interface_name: 'Port-channel2.1351', ifname: 'Port-channel2.1351', description: 'RESPINA-IXP', label: 'Port-channel2.1351 (RESPINA-IXP)' },
    { router: 'Cisco7606', router_name: 'Cisco7606', ifindex: 84, interface: 'Port-channel2.2026', interface_name: 'Port-channel2.2026', ifname: 'Port-channel2.2026', description: 'Customer-A', label: 'Port-channel2.2026 (Customer-A)' },
    { router: 'Cisco7606', router_name: 'Cisco7606', ifindex: 101, interface: 'Port-channel2.101', interface_name: 'Port-channel2.101', ifname: 'Port-channel2.101', description: '', label: 'Port-channel2.101' },
  ],
  2: [
    { router: 'Nexus9000v', router_name: 'Nexus9000v', ifindex: 25, interface: 'Port-channel1.2008', interface_name: 'Port-channel1.2008', ifname: 'Port-channel1.2008', description: 'Uplink-Main', label: 'Port-channel1.2008 (Uplink-Main)' },
    { router: 'Nexus9000v', router_name: 'Nexus9000v', ifindex: 40, interface: 'Ethernet1/40', interface_name: 'Ethernet1/40', ifname: 'Ethernet1/40', description: '', label: 'Ethernet1/40' },
  ],
};

function service(id: number, code: string, server: string, customer: number, totalGiB: number, usedGiB: number, status: string, bw: number, iface: string): Row {
  const c = customers.find((x) => x.id === customer);
  return {
    id, service_code: code, server_name: server,
    ip_addresses: `89.33.129.${192 + id}/29`, interface_type: 'Port-channel',
    interface_name: iface, bandwidth_mbps: bw,
    monthly_traffic_bytes: Math.round(totalGiB * GiB), monthly_traffic_gb: totalGiB,
    used_gb: usedGiB, remaining_gb: Math.max(0, totalGiB - usedGiB),
    traffic_calc: 'total', device: 2, device_name: 'Cisco-7606-Edge',
    monitor: 1, monitor_name: 'NetFlow-Collector-01',
    customer, customer_name: c?.['full_name'] ?? null, customer_code: c?.['customer_code'] ?? null,
    reset_monthly: true, reset_mode: 'jalali_monthly',
    starts_at: daysAgo(10), ends_at: daysAgo(-20),
    next_starts_at: null, next_ends_at: null, expiry_blocked: false, status,
    used_bytes: Math.round(usedGiB * GiB),
    remaining_bytes: Math.max(0, Math.round((totalGiB - usedGiB) * GiB)),
    percent_used: totalGiB ? Math.round((usedGiB / totalGiB) * 1000) / 10 : 0,
    initial_execution: null, created_at: daysAgo(20 - id), updated_at: daysAgo(0, id),
  };
}

const services: Row[] = [
  service(1, 'S-2001', 'srv-nowruzi-01', 1, 100, 90, 'active', 60, '2.2026'),
  service(2, 'S-2002', 'srv-mohammadi-01', 2, 500, 375, 'active', 200, '2.2008'),
  service(3, 'S-2003', 'srv-karimi-01', 3, 200, 60, 'active', 100, '2.2014'),
  service(4, 'S-2004', 'srv-ahmadi-01', 4, 1000, 842.5, 'active', 500, '2.2054'),
  service(5, 'S-2005', 'srv-rahimi-01', 5, 50, 50, 'limited', 40, '2.1350'),
  service(6, 'S-2006', 'srv-hosseini-01', 6, 300, 123.4, 'active', 150, '2.2007'),
  service(7, 'S-2007', 'srv-nowruzi-02', 1, 80, 0.828843, 'active', 60, '2.1351'),
  service(8, 'S-2008', 'srv-mohammadi-02', 2, 250, 231.9, 'active', 200, '2.101'),
  service(9, 'S-2009', 'srv-rahimi-02', 5, 100, 97.5, 'ended', 60, '2.1352'),
  service(10, 'S-2010', 'srv-hosseini-02', 6, 100, 100, 'deleted', 60, '2.1353'),
];

// Service-period variety: customer billing, a scheduled renewal, no reset,
// an ended service awaiting teardown and a deleted one (hidden by default).
Object.assign(services[1], {
  reset_mode: 'billing', reset_monthly: false,
  starts_at: daysAgo(5), ends_at: daysAgo(-25),
});
Object.assign(services[3], {
  reset_mode: 'billing', reset_monthly: false,
  starts_at: daysAgo(15), ends_at: daysAgo(-15),
  next_starts_at: daysAgo(-15), next_ends_at: daysAgo(-45),
});
Object.assign(services[5], {
  reset_mode: 'none', reset_monthly: false, starts_at: null, ends_at: null,
});
Object.assign(services[8], {
  reset_mode: 'billing', reset_monthly: false,
  starts_at: daysAgo(40), ends_at: daysAgo(2), expiry_blocked: true,
});
Object.assign(services[9], {
  reset_mode: 'billing', reset_monthly: false,
  starts_at: daysAgo(70), ends_at: daysAgo(10), expiry_blocked: true,
});

const purchases: Row[] = Array.from({ length: 45 }, (_, i) => {
  const s = services[i % services.length];
  return {
    id: i + 1, service: s.id, service_code: s['service_code'], server_name: s['server_name'],
    customer: s['customer_name'], bytes: ((i % 6) + 1) * 10 * GiB,
    added_by: 'demo', source: i % 2 ? 'api' : 'panel',
    created_at: daysAgo(i + 1, 3), applied_at: daysAgo(i + 1, 3),
  };
});

const alerts: Row[] = [
  { id: 1, percent: 80, action: 'none', device_operation: false, email_template: 1, send_email: true, send_sms: true, enabled: true },
  { id: 2, percent: 90, action: 'none', device_operation: false, email_template: 1, send_email: true, send_sms: true, enabled: true },
  { id: 3, percent: 100, action: 'limit', device_operation: true, email_template: 2, send_email: true, send_sms: false, enabled: true },
];

const emailTemplates: Row[] = [
  { id: 1, name: 'هشدار نزدیک شدن به سقف ترافیک', subject: 'هشدار مصرف ترافیک سرویس', body_html: '<p>مشتری گرامی، مصرف ترافیک سرویس شما به سقف نزدیک شده است.</p>' },
  { id: 2, name: 'اعلان محدود شدن سرویس', subject: 'سرویس شما محدود شد', body_html: '<p>مشتری گرامی، ترافیک سرویس شما تمام شد و سرویس محدود گردید.</p>' },
];

const staffRoles: Row[] = [
  { id: 1, name: 'مدیر کل', permissions: ['dashboard.view', 'devices.view', 'devices.edit', 'services.view', 'services.edit', 'settings.view', 'settings.edit'] },
  { id: 2, name: 'پشتیبانی', permissions: ['dashboard.view', 'services.view', 'customers.view'] },
  { id: 3, name: 'مالی', permissions: ['dashboard.view', 'purchases.view'] },
];

const staff: Row[] = [
  { ...user },
  { id: 2, username: 'support', email: 'support@flowds.example', phone: '09127777777', first_name: 'کارشناس', last_name: 'پشتیبانی', full_name: 'کارشناس پشتیبانی', is_active: true, roles: [2], role_names: ['پشتیبانی'] },
  { id: 3, username: 'finance', email: 'finance@flowds.example', phone: '09128888888', first_name: 'کارشناس', last_name: 'مالی', full_name: 'کارشناس مالی', is_active: true, roles: [3], role_names: ['مالی'] },
];

const apiRoles: Row[] = [
  { id: 1, name: 'فروشگاه', permissions: ['customers.read', 'customers.write', 'services.read', 'services.write', 'services.add_traffic'] },
  { id: 2, name: 'فقط مشاهده', permissions: ['customers.read', 'services.read', 'charts.read', 'purchases.read'] },
];

const apiKeys: Row[] = [
  { id: 1, name: 'کلید فروشگاه', key: 'flowds_demo_key_shop_0001', status: 'forever', expires_at: null, role: 1, role_name: 'فروشگاه', last_used_at: daysAgo(0, 2) },
  { id: 2, name: 'کلید مانیتورینگ', key: 'flowds_demo_key_mon_0002', status: 'expires', expires_at: daysAgo(-90), role: 2, role_name: 'فقط مشاهده', last_used_at: daysAgo(1) },
];

const events: Row[] = [
  { id: 1, title_fa: 'شب یلدا', title_en: 'Yalda Night', date: '2026-12-21', description: null, is_holiday: false, repeat_yearly: true, is_official: true },
  { id: 2, title_fa: 'جلسه بررسی ظرفیت شبکه', title_en: 'Network capacity review', date: '2026-12-23', description: 'بررسی مصرف ماه جاری', is_holiday: false, repeat_yearly: false, is_official: false },
  { id: 3, title_fa: 'نگهداری برنامه‌ریزی‌شده دیتاسنتر', title_en: 'Planned datacenter maintenance', date: '2026-12-27', description: null, is_holiday: false, repeat_yearly: false, is_official: false },
];

const shells: Row[] = [
  { id: 1, name: 'initial-create', body: 'interface Port-channel%interface_name%\n description cust:%customername% [%shape%m]\n encapsulation dot1Q %vlanid%\n ip address %ipaddress%\n no shutdown' },
  { id: 2, name: 'limit-service', body: 'interface Port-channel%interface_name%\n service-policy output %shape%m' },
  { id: 3, name: 'block-service', body: 'interface Port-channel%interface_name%\n shutdown' },
  { id: 4, name: 'unblock-service', body: 'interface Port-channel%interface_name%\n no shutdown' },
  { id: 5, name: 'teardown-service', body: 'interface Port-channel%interface_name%\n shutdown\n no ip address' },
];

const executions: Row[] = [
  { id: 1, operation: 'initial', shell_name: 'initial-create', started_at: daysAgo(0, 5), finished_at: daysAgo(0, 5), status: 'success', log: 'interface Port-channel2.2026\nCopy complete.' },
  { id: 2, operation: 'limit', shell_name: 'limit-service', started_at: daysAgo(1, 2), finished_at: daysAgo(1, 2), status: 'success', log: 'service-policy output 60m\nCopy complete.' },
  { id: 3, operation: 'unlimit', shell_name: 'unblock-service', started_at: daysAgo(2, 4), finished_at: daysAgo(2, 4), status: 'success', log: 'no shutdown\nCopy complete.' },
  { id: 4, operation: 'ended', shell_name: 'teardown-service', started_at: daysAgo(3, 1), finished_at: daysAgo(3, 1), status: 'success', log: 'shutdown\nno ip address\nCopy complete.' },
];

function logRows(kind: string): Row[] {
  const base: Record<string, [string, string][]> = {
    system: [['info', 'جمع‌آوری ترافیک پایشگر NetFlow-Collector-01 انجام شد.'], ['info', 'ارزیابی سقف ترافیک سرویس‌ها انجام شد.'], ['warning', 'مصرف سرویس srv-nowruzi-01 به 90 درصد رسید.']],
    terminal: [['info', 'دستور show version روی Nexus-9000v-Core اجرا شد.'], ['info', 'دستور show port-channel summary روی Cisco-7606-Edge اجرا شد.']],
    api: [['info', 'GET /api/v1/services/'], ['info', 'POST /api/v1/services/S-2001/add-traffic/'], ['info', 'GET /api/v1/charts/']],
    admin: [['info', 'ورود مدیر دمو به پنل'], ['info', 'تنظیمات سیستم به‌روزرسانی شد.'], ['info', 'جمع‌آوری اجباری پایشگر انجام شد.']],
    email: [['info', 'source=test subject=FlowDS'], ['info', 'source=traffic_alert subject=هشدار مصرف ترافیک'], ['warning', 'source=password_recovery subject=بازیابی رمز عبور FlowDS error=SMTP timeout']],
    sms: [['info', 'source=traffic_alert provider=ippanel result=ok'], ['warning', 'source=phone_login provider=melipayamak result=-109']],
  };
  return (base[kind] ?? base['system']).map(([level, message], i) => ({
    id: i + 1, created_at: daysAgo(0, i + 1), level, username: 'demo', actor: 'demo',
    device_name: 'Cisco-7606-Edge', action: kind, message,
    command: kind === 'terminal' ? 'show version' : '', method: kind === 'api' ? 'GET' : '',
    path: kind === 'api' ? '/api/v1/services/' : '', status_code: 200, ip: '127.0.0.1',
    ...(kind === 'email' || kind === 'sms' ? {
      recipient: kind === 'email' ? 'demo@example.com' : '09120000000',
      result: level === 'warning' ? 'failure' : 'success', detail: message,
    } : {}),
  }));
}

const collections: Record<string, Row[]> = {
  customers, devices, monitors, services,
  'traffic-purchases': purchases, 'traffic-alerts': alerts,
  'email-templates': emailTemplates, staff, 'staff-roles': staffRoles,
  'api-keys': apiKeys, 'api-roles': apiRoles, 'calendar/events': events,
};

let layout: unknown[] = [];

const demoOperations: Record<string, unknown> = {
  initial_shell: 1, block_shell: 3, limit_shell: 2,
  unblock_shell: 4, unlimit_shell: 4, ended_shell: 5,
};

function chart(kind: string): { labels: string[]; series: { name: string; data: number[] }[] } {
  const labels = Array.from({ length: 14 }, (_, i) => `1405/09/${String(16 + i).padStart(2, '0')}`);
  const daily = [62, 71, 58, 84, 92, 77, 69, 88, 95, 81, 73, 90, 86, 79];
  if (kind === 'daily') {
    return { labels, series: [{ name: 'مصرف روزانه', data: daily.map((v) => Math.round(v * GiB / 10)) }] };
  }
  // total/monitor are per-day too (never cumulative): each point is
  // only that day's consumption, like the real API.
  return { labels, series: [{ name: 'کل ترافیک مصرفی', data: daily.map((v) => Math.round(v * GiB / 10)) }] };
}

function paged(rows: Row[], params: URLSearchParams): Record<string, unknown> {
  let list = [...rows];
  const search = (params.get('search') ?? '').trim().toLowerCase();
  if (search) {
    list = list.filter((r) => JSON.stringify(r).toLowerCase().includes(search));
  }
  for (const [k, v] of params.entries()) {
    if (['page', 'page_size', 'ordering', 'search'].includes(k) || v === '') continue;
    if (list.length && k in list[0]) {
      list = list.filter((r) => String(r[k]) === v);
    }
  }
  const ordering = params.get('ordering');
  if (ordering) {
    const desc = ordering.startsWith('-');
    const key = desc ? ordering.slice(1) : ordering;
    list.sort((a, b) => {
      const x = a[key]; const y = b[key];
      const cmp = typeof x === 'number' && typeof y === 'number'
        ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
      return desc ? -cmp : cmp;
    });
  }
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const size = Math.max(1, Number(params.get('page_size') ?? 20) || 20);
  const start = (page - 1) * size;
  return {
    count: list.length,
    next: start + size < list.length ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: list.slice(start, start + size),
  };
}

function enrich(name: string, row: Row): Row {
  if (name === 'services') {
    const total = Number(row['monthly_traffic_bytes'] ?? 100 * GiB);
    const used = Number(row['used_bytes'] ?? 0);
    const c = customers.find((x) => x.id === Number(row['customer']));
    const d = devices.find((x) => x.id === Number(row['device']));
    const m = monitors.find((x) => x.id === Number(row['monitor']));
    const resetMode = String(row['reset_mode']
      ?? (row['reset_monthly'] ? 'jalali_monthly' : 'none'));
    return {
      ...row, monthly_traffic_bytes: total, used_bytes: used,
      reset_mode: resetMode, reset_monthly: resetMode === 'jalali_monthly',
      starts_at: row['starts_at'] ?? null, ends_at: row['ends_at'] ?? null,
      next_starts_at: row['next_starts_at'] ?? null,
      next_ends_at: row['next_ends_at'] ?? null,
      expiry_blocked: row['expiry_blocked'] ?? false,
      remaining_bytes: Math.max(0, total - used),
      percent_used: total ? Math.round((used / total) * 1000) / 10 : 0,
      status: row['status'] ?? 'active',
      customer_name: c?.['full_name'] ?? row['customer_name'] ?? null,
      customer_code: c?.['customer_code'] ?? row['customer_code'] ?? null,
      device_name: d?.['name'] ?? row['device_name'] ?? null,
      monitor_name: m?.['device_name'] ?? row['monitor_name'] ?? null,
      initial_execution: row['initial_execution'] ?? { ok: true, status: 'success', error: null, output: 'Copy complete.' },
    };
  }
  if (name === 'devices') {
    return { has_password: true, model: 'Nexus9000v', hostname: 'NX-DEMO', os_version: 'NX-OS 10.4(2)', terminal_enabled: true, created_at: now(), updated_at: now(), ...row };
  }
  if (name === 'monitors') {
    return { has_api_key: true, last_test_ok: true, last_test_at: now(), last_collected_at: now(), ...row };
  }
  if (name === 'customers' && !row['customer_code']) {
    return { ...row, customer_code: `C-${1000 + row.id}` };
  }
  if (name === 'api-keys') {
    const role = apiRoles.find((r) => r.id === Number(row['role']));
    return { key: `flowds_demo_key_${row.id}`, status: row['status'] ?? 'forever', expires_at: row['expires_at'] ?? null, role_name: role?.['name'] ?? '', last_used_at: null, ...row };
  }
  if (name === 'staff') {
    const roleIds = Array.isArray(row['roles']) ? (row['roles'] as number[]) : [];
    return { ...row, full_name: row['full_name'] ?? `${row['first_name'] ?? ''} ${row['last_name'] ?? ''}`.trim(), is_active: row['is_active'] ?? true, role_names: roleIds.map((id) => String(staffRoles.find((r) => r.id === id)?.['name'] ?? '')) };
  }
  return row;
}

function dashboard(): Record<string, unknown> {
  const totalUsed = services.reduce((a, s) => a + Number(s['used_bytes'] ?? 0), 0);
  return {
    cards: {
      active_services: services.filter((s) => s['status'] === 'active').length,
      customers: customers.length, devices: devices.length, monitors: monitors.length,
      total_traffic: totalUsed,
    },
    widgets: [
      { id: 'services', value: services.length, items: services.slice(0, 5).map((s) => ({ label: String(s['server_name']), value: `${s['percent_used']}%` })) },
      { id: 'customers', value: customers.length, items: customers.slice(0, 5).map((c) => ({ label: String(c['full_name']), value: String(c['customer_code']) })) },
      { id: 'devices', value: devices.length, items: devices.map((d) => ({ label: String(d['name']), value: String(d['hostname']) })) },
      { id: 'monitors', value: monitors.length, items: monitors.map((m) => ({ label: String(m['device_name']), value: 'موفق' })) },
      { id: 'purchases', items: purchases.slice(0, 5).map((p) => ({ label: String(p['server_name']), value: demoTraffic(Number(p['bytes'])) })) },
      { id: 'alerts', items: alerts.map((a) => ({ label: `هشدار ${a['percent']} درصد`, value: a['enabled'] ? 'فعال' : 'غیرفعال' })) },
    ],
    charts: { total: chart('total'), daily: chart('daily') },
  };
}

/** Phone comparison form: Persian/Arabic-Indic digits become Latin and
 *  spaces are dropped, on both the stored value and the query value. */
function normalizePhone(value: unknown): string {
  return String(value ?? '')
    .replace(/[۰-۹٠-٩]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(c) % 10))
    .replace(/\s+/g, '');
}

function customerExists(params: URLSearchParams): unknown {
  const given = (['customer_code', 'email', 'phone'] as const)
    .map((k) => [k, (params.get(k) ?? '').trim()] as const)
    .filter(([, v]) => v !== '');
  if (given.length !== 1) {
    throw new HttpErrorResponse({
      status: 400, statusText: 'Bad Request',
      error: {
        detail: 'Provide exactly one of customer_code, email or phone.',
        fields: {},
      },
    });
  }
  const [key, value] = given[0];
  const found = customers.find((c) => {
    if (key === 'customer_code') return String(c['customer_code'] ?? '') === value;
    if (key === 'email') {
      return String(c['email'] ?? '').trim().toLowerCase() === value.toLowerCase();
    }
    return normalizePhone(c['phone']) === normalizePhone(value);
  });
  return {
    exists: !!found,
    customer: found
      ? { id: found.id, customer_code: found['customer_code'], full_name: found['full_name'] }
      : null,
  };
}

function handle(method: string, path: string, params: URLSearchParams, body: Record<string, unknown>,
                authorization = ''): unknown {
  const seg = path.replace(/^\/+|\/+$/g, '');
  // Customer-exists check (customers.read): exactly one lookup parameter,
  // minimal fields only — email and phone are never returned.
  if (method === 'GET' && seg === 'customers/exists') return customerExists(params);
  const archivesMatch = /^services\/(\d+)\/period-archives$/.exec(seg);
  if (method === 'GET' && archivesMatch) {
    const gib = 1024 ** 3;
    return { results: [
      { id: 2, period_started_at: daysAgo(31), period_ended_at: daysAgo(1),
        monthly_traffic_bytes: 40 * gib, extra_traffic_bytes: 10 * gib,
        total_bytes: 50 * gib, used_bytes: Math.round(31.4 * gib),
        has_gap: true, gap_started_at: daysAgo(4), gap_ended_at: daysAgo(1) },
      { id: 1, period_started_at: daysAgo(61), period_ended_at: daysAgo(31),
        monthly_traffic_bytes: 40 * gib, extra_traffic_bytes: 0,
        total_bytes: 40 * gib, used_bytes: Math.round(38.2 * gib),
        has_gap: false, gap_started_at: null, gap_ended_at: null },
    ] };
  }
  const usageMatch = /^services\/([^/]+)\/usage$/.exec(seg);
  if (method === 'GET' && usageMatch) {
    const s = services.find((x) => x['service_code'] === usageMatch[1]);
    if (!s) return { detail: 'Not found.' };
    const gib = 1024 ** 3;
    const monthly = Number(s['monthly_traffic_bytes'] ?? 0);
    const extra = Number(s['extra_traffic_bytes'] ?? 0);
    const used = Number(s['used_bytes'] ?? 0);
    const total = monthly + extra;
    const remaining = Math.max(total - used, 0);
    const disp = (b: number) => demoDisplay(b);
    return { service_code: s['service_code'], status: s['status'], traffic_calc: s['traffic_calc'],
      monthly_traffic_bytes: monthly, monthly_traffic_gb: monthly / gib, monthly_display: disp(monthly),
      extra_traffic_bytes: extra, extra_traffic_gb: extra / gib, extra_display: disp(extra),
      total_bytes: total, total_gb: total / gib, total_display: disp(total),
      used_bytes: used, used_gb: used / gib, used_display: disp(used),
      remaining_bytes: remaining, remaining_gb: remaining / gib, remaining_display: disp(remaining),
      percent_used: total ? used * 100 / total : 0, reset_mode: s['reset_mode'],
      starts_at: s['starts_at'] ?? null, ends_at: s['ends_at'] ?? null,
      period_start: s['period_start'] ?? null, monitor_last_collected_at: null,
      updated_at: s['updated_at'] ?? null };
  }
  // Public web-service lists (API key, not the panel token): safe
  // fields only, exactly like the real GET /api/v1/devices|monitors/.
  if (method === 'GET' && /^Bearer flowds_/.test(authorization)) {
    if (seg === 'devices') {
      return paged(devices.map((d) => ({
        id: d.id, name: d['name'], model: d['model'],
        hostname: d['hostname'], os_version: d['os_version'],
      })), params);
    }
    if (seg === 'monitors') {
      return paged(monitors.map((m) => ({
        id: m.id, device_name: m['device_name'],
        collect_interval_minutes: m['collect_interval_minutes'],
        last_test_ok: m['last_test_ok'], last_collected_at: m['last_collected_at'],
      })), params);
    }
  }
  const login = { access: 'demo-access-token', refresh: 'demo-refresh-token', user };

  if (seg === 'settings/email/test') {
    // Demo never sends a real email.
    return settings['email_host']
      ? { sent: true, detail: 'Test email sent.' }
      : { sent: false, detail: 'Email settings are not configured' };
  }
  if (seg === 'settings') {
    if (method === 'PATCH') {
      const { email_password, ...rest } = body;
      Object.assign(settings, rest);
      if (email_password) settings['has_email_password'] = true;
    }
    return settings;
  }
  if (seg.startsWith('i18n/')) return { overrides: {} };
  if (seg === 'auth/captcha') return { captcha_id: 'demo', image_svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><text x="10" y="26" font-size="20">12345</text></svg>' };
  if (seg.startsWith('auth/login') || seg === 'auth/refresh') {
    if (seg.endsWith('phone/request')) return { detail: 'ok' };
    return login;
  }
  if (seg === 'auth/password/forgot' || seg === 'auth/password/reset') return { detail: 'ok' };
  if (seg === 'auth/me') {
    if (method === 'PATCH') Object.assign(user, body);
    return user;
  }
  if (seg === 'auth/me/password') return { detail: 'ok' };
  if (seg === 'auth/me/2fa/setup') return { secret: 'DEMOSECRET234567', otpauth_url: 'otpauth://totp/FlowDS:demo?secret=DEMOSECRET234567&issuer=FlowDS' };
  if (seg.startsWith('auth/me/2fa/')) { user['two_factor_enabled'] = seg.endsWith('enable'); return { detail: 'ok' }; }
  if (seg === 'dashboard') return dashboard();
  if (seg === 'dashboard/layout') {
    if (method === 'PUT') layout = Array.isArray(body['widgets']) ? body['widgets'] as unknown[] : [];
    return { widgets: layout };
  }
  if (seg === 'stats/cards') {
    const sorted = [...services].sort((a, b) => Number(b['used_bytes']) - Number(a['used_bytes']));
    const card = (s?: Row) => (s ? { name: String(s['server_name']), bytes: Number(s['used_bytes']) } : null);
    return {
      top_consumer: card(sorted[0]), lowest_consumer: card(sorted[sorted.length - 1]),
      top_daily: card(sorted[1]), lowest_daily: card(sorted[sorted.length - 2]),
      top_buyer: { name: String(purchases[5]['server_name']), bytes: Number(purchases[5]['bytes']) },
    };
  }
  if (seg === 'stats/db-size') {
    return { retention: { raw_days: 14, hourly_days: 400, daily: 'forever' },
      tables: { raw_samples: { rows: 6720, bytes: 1048576 }, hourly_usage: { rows: 960, bytes: 131072 },
        daily_usage: { rows: 120, bytes: 32768 } },
      traffic_tables_bytes: 1212416, oldest_daily: '2025-01-01', verified_days: 120 };
  }
  if (seg === 'stats/charts' || seg === 'charts') return chart(params.get('kind') ?? 'total');
  if (seg === 'permissions/catalog') {
    return [
      { group: 'dashboard', permissions: [{ code: 'dashboard.view', label: 'مشاهده داشبورد' }] },
      { group: 'devices', permissions: [{ code: 'devices.view', label: 'مشاهده دستگاه‌ها' }, { code: 'devices.edit', label: 'ویرایش دستگاه‌ها' }] },
      { group: 'services', permissions: [{ code: 'services.view', label: 'مشاهده سرویس‌ها' }, { code: 'services.edit', label: 'ویرایش سرویس‌ها' }] },
      { group: 'customers', permissions: [{ code: 'customers.view', label: 'مشاهده مشتریان' }, { code: 'customers.edit', label: 'ویرایش مشتریان' }] },
      { group: 'settings', permissions: [{ code: 'settings.view', label: 'مشاهده تنظیمات' }, { code: 'settings.edit', label: 'ویرایش تنظیمات' }] },
    ];
  }
  if (seg.startsWith('logs/')) return paged(logRows(seg.split('/')[1]), params);
  if (seg === 'api-docs') return { base_url: '/api/v1/', lifecycle: {
    fa: "شناسه عددی دستگاه و پایشگر که در ساخت سرویس لازم است از لیست دستگاه‌ها (GET /api/v1/devices/) و لیست پایشگرهای ترافیک (GET /api/v1/monitors/) با دسترسی services.read گرفته می‌شود؛ این دو لیست فقط‌خواندنی‌اند و هیچ اطلاعات اتصال یا رازی برنمی‌گردانند. reset_mode یکی از jalali_monthly (ریست روز اول ماه شمسی)، billing (ریست دقیقاً سر ends_at، با هر طول دوره‌ای) یا none (بدون ریست خودکار) است. فقط در billing هر دو تاریخ starts_at و ends_at الزامی‌اند؛ در jalali_monthly و none هر دو تاریخ اختیاری‌اند و ends_at می‌تواند خالی باشد و اگر خالی باشد مسدودی خودکار پایان دوره وجود ندارد؛ اگر ends_at ثبت شده باشد در هر سه حالت سر ends_at مسدودی خودکار اعمال می‌شود. تمدید با next_starts_at و next_ends_at دوره بعدی را ثبت می‌کند و موعد ریست یا مسدودی دوره جاری را جابه‌جا نمی‌کند؛ ویرایش ends_at جاری آن موعد را جابه‌جا می‌کند. سر ends_at بدون تمدید ثبت‌شده، سیستم خودش سرویس را در هر سه حالت مسدود می‌کند (expiry_blocked) و تمدید بعد از آن، با جمع‌آوری اول از NfSen، ترافیک را ریست و سرویس را رفع مسدودی می‌کند و دوره جدید از لحظه تمدید شروع می‌شود. مسدودی دستی هرگز با تمدید یا ریست دستی خودکار رفع نمی‌شود، ولی ریست ترافیک روی آن اعمال می‌شود. ریست دستی فقط از داخل پنل مدیریت انجام می‌شود و متد وب‌سرویسی ندارد. وضعیت‌ها active و limited و blocked و inactive و ended و deleted هستند؛ ended فقط دستی یا با متد پایان‌یافته کردن ساخته می‌شود، شل جمع‌آوری سرویس را اجرا می‌کند و فقط با موفقیت آن deleted می‌شود و در خطا ended می‌ماند تا دوباره تلاش شود. پاک‌شده‌ها در لیست پیش‌فرض نیستند و با فیلتر status=deleted دیده می‌شوند. جمع‌آوری ترافیک برای blocked و ended و deleted و inactive انجام نمی‌شود و برای limited انجام می‌شود. در لحظه هر ریست، اول از NfSen جمع‌آوری و مبنا ثبت می‌شود و بعد ریست اعمال می‌شود؛ اگر NfSen پاسخ ندهد یا ردیفی نباشد ریست به نوبت بعدی موکول می‌شود، تمدید ثبت‌شده در انتظار می‌ماند و هیچ مبنای حدسی ساخته نمی‌شود. مصرف و باقی‌مانده جدا گزارش می‌شوند: used_bytes و used_display برای مصرف و remaining_bytes و remaining_display برای باقی‌مانده. فیلد reset_monthly فقط نام قدیمی سازگاری است و همیشه با reset_mode همگام است؛ در درخواست‌های جدید فقط reset_mode بفرستید. در POST /api/v1/services/ فیلد customer شناسه عددی داخلی مشتری است (شناسه‌ای که از GET /api/v1/customers/ یا از بررسی وجود مشتری می‌آید)، نه customer_code؛ شناسه customer_code در آدرس‌ها، فیلترها، بررسی وجود و نمودارها به کار می‌رود. فیلد customer اختیاری است و می‌تواند null باشد، ولی device و monitor الزامی‌اند و شناسه عددی آن‌ها از GET /api/v1/devices/ و GET /api/v1/monitors/ گرفته می‌شود. پایشگر در مدل داده به دستگاه وصل نیست: فیلد device_name آن فقط برچسب نام منبع NfSen است و پایشگر برای هر سرویس جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که device_name آن با نام منبع NfSen روتر یکی باشد. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود. در حالت pending تمدید فقط ثبت می‌شود و موعد دوره جاری تغییر نمی‌کند و در حالت applied اول جمع‌آوری، بعد ریست همان لحظه، رفع مسدودی پایان دوره و ماندن مسدودی دستی انجام می‌شود؛ در تمدید pending فیلد next_ends_at الزامی است و باید بعد از next_starts_at باشد و در تمدید applied فیلد next_ends_at اختیاری است. هنگام ایجاد مشتری، شماره همراه دقیقاً همان‌طور که داده شده ذخیره می‌شود و هنگام ذخیره هیچ نرمال‌سازی نمی‌شود؛ بررسی وجود، هم شماره ذخیره‌شده و هم شماره پرسیده‌شده را نرمال می‌کند (رقم‌های فارسی و عربی به رقم لاتین تبدیل و فاصله‌ها حذف می‌شوند) و بعد آن‌ها را دقیقاً مقایسه می‌کند. در افزودن ترافیک، gb می‌تواند عدد اعشاری باشد، ولی bytes فقط عدد صحیح مثبت است و مقدار اعشاری bytes با خطای traffic_amount_invalid رد می‌شود؛ اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد. فرستادن idempotency_key ثابت (یا هدر Idempotency-Key) فراخوانی را برای تلاش مجدد امن می‌کند: همان کلید با همان سرویس و مقدار، خرید قبلی را با وضعیت 200 برمی‌گرداند و چیزی اضافه نمی‌کند، استفاده از آن برای سرویس یا مقدار دیگر خطای 409 idempotency_conflict و کلید نامعتبر خطای 400 idempotency_key_invalid می‌دهد؛ بدون کلید هر فراخوانی یک خرید جدید ثبت می‌کند. در داده نمودار، پارامترهای service و customer (مقدار customer همان customer_code است) با هم و به‌صورت AND ترکیب می‌شوند و هیچ‌کدام بر دیگری اولویت ندارد؛ شناسه ناشناخته سرویس یا مشتری نمودار خالی برمی‌گرداند. با kind=monitor برای هر پایشگر یک سری روزانه جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود؛ kind=total یک سری روزانه واحد (مجموع همه سرویس‌های فیلترشده در هر روز) و kind=daily به‌صورت روزانه است. مقدار مصرف هر سرویس با GET /api/v1/services/{service_code}/usage/ و دسترسی services.read و داده نموداری آن با GET /api/v1/charts/?service={service_code} و دسترسی charts.read گرفته می‌شود. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.",
    en: "The numeric device and monitor ids needed to create a service come from the device list (GET /api/v1/devices/) and the traffic monitor list (GET /api/v1/monitors/) with the services.read permission; both lists are read-only and return no connection details or secrets. reset_mode is jalali_monthly (reset on the 1st of the Jalali month), billing (reset exactly at ends_at, whatever the period length) or none (never auto-reset). Only billing requires both starts_at and ends_at; in jalali_monthly and none both dates are optional and ends_at may be empty, and an empty ends_at means no automatic expiry block; if ends_at is set, the automatic block at ends_at applies in all three modes. A renewal registers the next period with next_starts_at and next_ends_at and never moves the current due reset or block; editing the current ends_at does move that due moment. At ends_at with no registered renewal the system itself blocks the service in all three modes (expiry_blocked), and a renewal after that collects from NfSen first, resets the traffic, unblocks the service and starts the new period at the renewal moment. A manual block is never lifted automatically by a renewal or a manual reset, although the traffic reset still applies to it. Manual reset is available only inside the admin panel; the web service has no method for it. The statuses are active, limited, blocked, inactive, ended and deleted; ended is created only manually or through the end method, runs the teardown shell, and becomes deleted only on shell success, staying ended on failure so it can be retried. Deleted services are excluded from the default list and reachable with status=deleted. Traffic is not collected for blocked, ended, deleted or inactive services, and limited services do collect. At every reset moment the system collects from NfSen and records the baseline first and only then resets; if NfSen does not answer or has no row, the reset is postponed to the next tick, a registered renewal stays pending, and no baseline is ever guessed. Used and remaining traffic are reported separately: used_bytes and used_display for usage, remaining_bytes and remaining_display for what is left. The reset_monthly field is only a legacy compatibility alias kept in sync with reset_mode; send only reset_mode in new requests. In POST /api/v1/services/, customer is the numeric internal customer id (the id from GET /api/v1/customers/ or from the exists check), never the customer_code; customer_code is used in URLs, filters, the exists check and charts. The customer field is optional and may be null, while device and monitor are required numeric ids from GET /api/v1/devices/ and GET /api/v1/monitors/. A monitor is not linked to a device in the data model: its device_name is only the NfSen source name label, and the monitor is selected separately for each service, independently of the device, so pick the monitor whose device_name matches the router NfSen source name. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at. In the pending case the current due moment is unchanged, and in the applied case traffic is collected first, reset immediately, the expiry block is lifted and a manual block stays; a pending renewal requires next_ends_at after next_starts_at, while for an applied renewal next_ends_at is optional. When a customer is created, the phone is stored exactly as given, with no normalization on save; the exists check normalizes both the stored and the queried phone (Persian and Arabic digits become Latin digits and spaces are removed) and then compares them exactly. In add-traffic, gb may be a decimal number, but bytes must be a positive integer only and a decimal bytes value is rejected with traffic_amount_invalid; if both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid. Sending a stable idempotency_key (or Idempotency-Key header) makes the call retry-safe: the same key with the same service and amount returns the original purchase with status 200 and adds nothing, reusing it for a different service or amount returns 409 idempotency_conflict, and an invalid key returns 400 idempotency_key_invalid; without a key every call records a new purchase. In chart data, the service and customer parameters (customer is the customer_code) combine with AND and neither has priority over the other; an unknown service or customer code returns empty chart data. With kind=monitor there is one per-day series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single per-day series summed over all filtered services and kind=daily is per-day. One service usage is fetched with GET /api/v1/services/{service_code}/usage/ under services.read, and its chart data with GET /api/v1/charts/?service={service_code} under charts.read. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.",
  } };
  if (seg.startsWith('reports/') || seg === 'api-docs/postman') {
    return new Blob([JSON.stringify({ demo: true, report: seg }, null, 2)], { type: 'application/json' });
  }
  if (seg === 'customers/preview-name') return { full_name: String(body['full_name'] ?? '') };
  if (seg === 'calendar') return { events };
  if (seg === 'calendar/convert') return { jalali: '1405/09/29', gregorian: '2026-12-20', hijri: '1448/07/10' };

  const deviceMatch = /^devices\/(\d+)\/(.+)$/.exec(seg);
  if (deviceMatch) {
    const rest = deviceMatch[2];
    if (rest === 'test-connection') {
      const d = devices.find((x) => x.id === Number(deviceMatch[1]));
      return { ok: true, output: 'Cisco Nexus Operating System (NX-OS) Software', error: null, model: d?.['model'] ?? 'Nexus9000v', hostname: d?.['hostname'] ?? 'NX-DEMO', os_version: d?.['os_version'] ?? 'NX-OS 10.4(2)' };
    }
    if (rest === 'operations') {
      if (method === 'PUT') Object.assign(demoOperations, body);
      return { ...demoOperations };
    }
    if (rest === 'terminal') {
      const cmd = String(body['command'] ?? '');
      return { ok: true, output: cmd.includes('version') ? 'Cisco Nexus Operating System (NX-OS) Software\nNXOS: version 10.4(2)' : `${cmd}\n(demo output)`, error: null, blocked: false };
    }
    if (rest === 'shells') {
      if (method === 'GET') return paged(shells, params);
      const row: Row = { id: Math.max(0, ...shells.map((s) => s.id)) + 1, ...body } as Row;
      shells.push(row); return row;
    }
    const shellMatch = /^shells\/(\d+)$/.exec(rest);
    if (shellMatch) {
      const i = shells.findIndex((s) => s.id === Number(shellMatch[1]));
      if (method === 'DELETE') { if (i >= 0) shells.splice(i, 1); return {}; }
      if (i >= 0) Object.assign(shells[i], body);
      return shells[i] ?? {};
    }
    if (rest === 'executions') return paged(executions, params);
    const execMatch = /^executions\/(\d+)$/.exec(rest);
    if (execMatch) return executions.find((e) => e.id === Number(execMatch[1])) ?? executions[0];
  }

  const monitorInterfacesMatch = /^monitors\/(\d+)\/interfaces(?:\/(\d+))?$/.exec(seg);
  if (monitorInterfacesMatch) {
    const monitorId = Number(monitorInterfacesMatch[1]);
    const rows = monitorInterfaces[monitorId] ?? (monitorInterfaces[monitorId] = []);
    const rowOf = (b: Record<string, unknown>): Record<string, unknown> => {
      const name = String(b['interface_name'] ?? '');
      const desc = String(b['description'] ?? '');
      const router = String(b['router_name'] ?? b['new_router_name'] ?? 'Cisco7606');
      return {
        router, router_name: router, ifindex: Number(b['new_ifindex'] ?? b['ifindex'] ?? 0),
        interface: name, interface_name: name, ifname: name, description: desc,
        label: desc ? `${name} (${desc})` : name,
      };
    };
    if (!monitorInterfacesMatch[2]) {
      if (method === 'GET') return { interfaces: rows, source: 'mysql' };
      const row = rowOf(body);
      rows.push(row);
      return { ok: true, interface: row };
    }
    const i = rows.findIndex((r) => Number(r['ifindex']) === Number(monitorInterfacesMatch[2]));
    if (method === 'DELETE') {
      const deleted = i >= 0 ? rows.splice(i, 1)[0] : {};
      return { ok: true, deleted };
    }
    if (i >= 0) rows[i] = rowOf({ ...rows[i], ...body });
    return { ok: true, interface: rows[i] ?? {} };
  }

  const monitorMatch = /^monitors\/(\d+)\/(test-connection|collect)$/.exec(seg);
  if (monitorMatch) {
    const m = monitors.find((x) => x.id === Number(monitorMatch[1]));
    if (m) { m['last_test_ok'] = true; m['last_test_at'] = now(); m['last_collected_at'] = now(); }
    return monitorMatch[2] === 'collect'
      ? { ok: true, detail: 'جمع‌آوری انجام شد.', services: services.length, updated: services.length, last_collected_at: now(), error: null }
      : { ok: true, output: 'NfSen API reachable', error: null, detail: null };
  }

  const serviceAction = /^services\/(\d+)\/(add-traffic|limit|block|unlimit|unblock|renew|period|reset-traffic|end)$/.exec(seg);
  if (serviceAction) {
    const s = services.find((x) => x.id === Number(serviceAction[1]));
    if (s) {
      if (serviceAction[2] === 'add-traffic') {
        // Mirror backend idempotency: same key + service + amount adds once.
        const key = body['idempotency_key'] ? String(body['idempotency_key']) : null;
        const dup = key ? purchases.find((p) => p['idempotency_key'] === key) : undefined;
        if (!dup) {
          s['monthly_traffic_bytes'] = Number(s['monthly_traffic_bytes']) + Number(body['bytes'] ?? 0);
          if (s['status'] === 'limited') s['status'] = 'active';
          purchases.unshift({ id: Math.max(0, ...purchases.map((p) => p.id)) + 1, service: s.id, service_code: s['service_code'], server_name: s['server_name'], customer: s['customer_name'], bytes: Number(body['bytes'] ?? 0), added_by: 'demo', source: 'panel', idempotency_key: key, created_at: now(), applied_at: now() });
        }
      } else if (serviceAction[2] === 'renew') {
        const endsAt = s['ends_at'] ? Date.parse(String(s['ends_at'])) : Number.NaN;
        const applied = s['expiry_blocked'] === true
          || Number.isNaN(endsAt) || endsAt <= Date.now();
        if (applied) {
          s['starts_at'] = body['next_starts_at'] ?? null;
          s['ends_at'] = body['next_ends_at'] ?? null;
          s['next_starts_at'] = null;
          s['next_ends_at'] = null;
          s['expiry_blocked'] = false;
        } else {
          s['next_starts_at'] = body['next_starts_at'] ?? null;
          s['next_ends_at'] = body['next_ends_at'] ?? null;
        }
        Object.assign(s, enrich('services', s));
        return { ...s, renewal: applied ? 'applied' : 'pending' };
      } else if (serviceAction[2] === 'period') {
        const cleared = !!s['next_ends_at']
          && Date.parse(String(s['next_ends_at'])) <= Date.parse(String(body['ends_at']));
        if (cleared) { s['next_starts_at'] = null; s['next_ends_at'] = null; }
        s['ends_at'] = body['ends_at'] ?? null;
        let unblocked = false;
        if (s['expiry_blocked'] === true && Date.parse(String(body['ends_at'])) > Date.now()) {
          s['expiry_blocked'] = false; s['status'] = 'active'; unblocked = true;
        }
        Object.assign(s, enrich('services', s));
        return { ...s, pending_renewal_cleared: cleared, unblocked };
      } else if (serviceAction[2] === 'reset-traffic') {
        s['used_bytes'] = 0;
        s['extra_traffic_bytes'] = 0;
        if (s['status'] === 'limited') s['status'] = 'active';
        Object.assign(s, enrich('services', s));
        return s;
      } else if (serviceAction[2] === 'end') {
        s['status'] = 'deleted';
        s['expiry_blocked'] = false;
        Object.assign(s, enrich('services', s));
        return {
          ...s,
          execution: { ok: true, status: 'success', error: null, output: 'shutdown\nno ip address\nCopy complete.' },
        };
      } else if (serviceAction[2] === 'limit') s['status'] = 'limited';
      else if (serviceAction[2] === 'block') s['status'] = 'blocked';
      else s['status'] = 'active';
      Object.assign(s, enrich('services', s));
      return s;
    }
    return {};
  }

  for (const [name, rows] of Object.entries(collections)) {
    if (seg === name) {
      if (method === 'GET') {
        const visible = name === 'services' && !params.get('status')
          ? rows.filter((r) => r['status'] !== 'deleted')
          : rows;
        return paged(visible.map((r) => enrich(name, r)), params);
      }
      if (method === 'POST') {
        const row = enrich(name, { id: Math.max(0, ...rows.map((r) => r.id)) + 1, ...body } as Row);
        rows.push(row);
        return name === 'devices'
          ? { ...row, test: { ok: true, output: 'Cisco Nexus Operating System (NX-OS) Software', error: null, model: row['model'], hostname: row['hostname'], os_version: row['os_version'] } }
          : row;
      }
    }
    const m = new RegExp(`^${name.replace('/', '\\/')}/(\\d+)$`).exec(seg);
    if (m) {
      const i = rows.findIndex((r) => r.id === Number(m[1]));
      if (method === 'GET') return i >= 0 ? enrich(name, rows[i]) : {};
      if (method === 'DELETE') { if (i >= 0) rows.splice(i, 1); return {}; }
      if (i >= 0) { Object.assign(rows[i], body); rows[i] = enrich(name, rows[i]); return rows[i]; }
      return {};
    }
  }

  return {};
}

export const demoInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isDemo || !req.url.startsWith('/api/v1/')) return next(req);
  const url = new URL(req.url, location.origin);
  const path = url.pathname.replace('/api/v1/', '');
  const params = new URLSearchParams(url.search);
  req.params.keys().forEach((k) => params.set(k, req.params.get(k) ?? ''));
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  try {
    const result = handle(req.method, path, params, body,
      req.headers.get('Authorization') ?? '');
    return of(new HttpResponse({ status: 200, body: result, url: req.url }));
  } catch (err) {
    // A handler may reject the request (e.g. the customer-exists 400);
    // surface it as a real HTTP error, not a 200.
    if (err instanceof HttpErrorResponse) return throwError(() => err);
    throw err;
  }
};
