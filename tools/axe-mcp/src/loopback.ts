/** The names this computer answers to, the only ones the bridge serves a request by unless told more. */
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1'];

/** The name a request came by, in lower case, its port and an IPv6 address's brackets aside. */
export function hostNameOf(host: string | undefined): string {
  const text = (host ?? '').trim().toLowerCase();
  const bracketed = /^\[([^\]]*)\](?::\d+)?$/.exec(text);
  // A bare IPv6 address carries no port: its colons are its own.
  return bracketed ? bracketed[1] : text.split(':').length > 2 ? text : text.replace(/:\d+$/, '');
}

/**
 * Whether a request came by one of this computer's own names: a page that rebinds a name of its own
 * to this computer comes by that name instead.
 */
export function isLoopbackHost(host: string | undefined): boolean {
  return LOOPBACK_HOSTS.includes(hostNameOf(host));
}
