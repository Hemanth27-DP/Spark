/**
 * A tiny mail server for tests: accepts every message and keeps it, sends nothing on.
 */
const net = require('node:net');

async function startFakeMailServer() {
  const messages = [];
  const state = { refuse: false };
  const server = net.createServer((socket) => {
    let buffer = '';
    let mail = null; // the message being received, once DATA has started
    const reply = (line) => socket.write(line + '\r\n');
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (mail !== null) {
          if (line === '.') { messages.push(mail); mail = null; reply('250 saved'); } else mail += line + '\n';
        } else if (/^EHLO/i.test(line)) reply('250-fake\r\n250 AUTH PLAIN');
        else if (/^AUTH/i.test(line)) reply('235 ok');
        else if (/^RCPT/i.test(line) && state.refuse) reply('550 no such mailbox');
        else if (/^DATA/i.test(line)) { mail = ''; reply('354 go on'); }
        else if (/^QUIT/i.test(line)) { reply('221 bye'); socket.end(); }
        else reply('250 ok');
      }
    });
    reply('220 fake');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { messages, state, port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)) };
}

module.exports = { startFakeMailServer };
