/** Shell command rules (mirror of the backend authority in CONTRACT.md):
 *  English/ASCII only, at least two non-empty lines, only interface-submode
 *  commands. Anything else is a high-risk/forbidden command. */
export interface ShellLineError { line: number; text: string; reason: 'forbidden' | 'non-english' }

export const ALLOWED_FIRST_WORDS = new Set([
  'interface', 'description', 'shutdown', 'shut', 'ip', 'ipv6', 'no', 'bandwidth', 'service-policy',
  'traffic-shape', 'rate-limit', 'encapsulation', 'switchport', 'mtu', 'duplex',
  'speed', 'negotiation', 'load-interval', 'carrier-delay', 'dampening', 'exit', 'end',
  'channel-group', 'channel-protocol', 'spanning-tree', 'storm-control',
  'cdp', 'lldp', 'keepalive', 'lacp', 'udld', 'vrf', 'mpls', 'standby',
  'glbp', 'vrrp', 'arp', 'mac-address', 'media-type', 'power',
  'flowcontrol', 'authentication', 'dot1x', 'mab', 'logging', 'snmp',
]);

export const FORBIDDEN_ANYWHERE = [
  'reload', 'ip route', 'router', 'configure', 'write', 'copy', 'erase',
  'delete', 'format', 'boot', 'hostname', 'username', 'line', 'vty', 'aaa',
  'snmp-server', 'access-list', 'route-map', 'crypto', 'key', 'password', 'secret',
  'service', 'ntp', 'clock', 'banner', 'privilege',
];

export const SHELL_VARIABLES = [
  '%interface_name%', '%interface_mode%', '%ipaddress%', '%shape%', '%description%', '%vlanid%', '%customername%',
];

export function validateShellBody(body: string): { ok: boolean; errors: ShellLineError[]; tooShort: boolean } {
  const lines = body.split('\n');
  const errors: ShellLineError[] = [];
  let nonEmpty = 0;
  lines.forEach((raw, idx) => {
    const text = raw.trim();
    if (!text) return;
    nonEmpty++;
    if (/[^\x20-\x7E\t]/.test(raw)) {
      errors.push({ line: idx + 1, text: raw, reason: 'non-english' });
      return;
    }
    if (text.toLowerCase() === '%ipaddress%' || text.toLowerCase() === '%ip_address%') return;
    const lower = ` ${text.toLowerCase()} `;
    const words = text.toLowerCase().split(/\s+/);
    const first = words[0];
    if (first === 'description') return; // free text, not a command
    const scopedOk = first === 'logging' ? words[1] === 'event'
      : first === 'snmp' ? words[1] === 'trap' : true;
    const forbiddenHit = FORBIDDEN_ANYWHERE.some((w) =>
      w.includes(' ') ? lower.includes(` ${w} `) || lower.trimStart().startsWith(`${w} `)
        : new RegExp(`(^|\\s)${w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(\\s|$)`).test(text.toLowerCase()));
    // `ip address ...` is an interface command; `ip route` is forbidden (handled above).
    if (forbiddenHit || !ALLOWED_FIRST_WORDS.has(first) || !scopedOk) {
      errors.push({ line: idx + 1, text: raw, reason: 'forbidden' });
    }
  });
  const tooShort = nonEmpty < 2;
  return { ok: errors.length === 0 && !tooShort, errors, tooShort };
}

/** Single terminal command check (device terminal tab). */
export function isForbiddenTerminalCommand(command: string): boolean {
  const text = command.trim().toLowerCase();
  if (!text) return false;
  if (/[^\x20-\x7E\t]/.test(command)) return true;
  const words = text.split(/\s+/);
  if (words[0] === 'description') return false;
  if (words[0] === 'enable') return true;
  if (words[0] === 'logging' && words[1] !== 'event') return true;
  if (words[0] === 'snmp' && words[1] !== 'trap') return true;
  return FORBIDDEN_ANYWHERE.some((w) =>
    w.includes(' ') ? text === w || text.startsWith(`${w} `)
      : new RegExp(`(^|\\s)${w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(\\s|$)`).test(text));
}

export function isEnglishName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9 _.-]*$/.test(name.trim());
}
