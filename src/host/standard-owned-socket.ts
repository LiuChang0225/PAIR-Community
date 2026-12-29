import {execFile} from 'node:child_process';
import type {Socket} from 'node:net';
import {promisify} from 'node:util';

const run = promisify(execFile);

// A listening port alone cannot authenticate the socket used for the GET.
// Verify the server half of this established connection before sending bytes.
export async function acceptedStandardSocket(pid: number, port: number, socket: Socket, signal: AbortSignal) {
  const client = socket.localPort;
  if (!client || socket.localAddress !== '127.0.0.1' ||
      socket.remoteAddress !== '127.0.0.1' || socket.remotePort !== port) return false;
  const {stdout} = await run(process.platform === 'darwin' ? '/usr/sbin/lsof' : '/usr/bin/lsof',
    ['-nP', '-a', '-p', String(pid), '-iTCP@127.0.0.1:' + port, '-sTCP:ESTABLISHED', '-Fn'],
    {encoding:'utf8', timeout:2_000, maxBuffer:64 * 1024, signal});
  const rows = stdout.split('\n');
  return rows[0] === 'p' + pid && !rows.slice(1).some(line => line.startsWith('p')) &&
    rows.includes('n127.0.0.1:' + port + '->127.0.0.1:' + client);
}
