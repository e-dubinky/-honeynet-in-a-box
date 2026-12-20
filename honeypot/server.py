import datetime
import os
import socket
import threading
import time
import httpx
import paramiko

HOST = "0.0.0.0"
PORT = 2222
BACKEND_URL = "http://127.0.0.1:8000/event"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
HOST_KEY_PATH = os.path.join(BASE_DIR, "host_key.pem")

COMMANDS = {
    "help": "Available commands: help, whoami, id, hostname, uname -a, pwd, ls, cat credit_cards.csv, cat notes.txt, cat /etc/passwd, exit",
    "whoami": "root",
    "id": "uid=0(root) gid=0(root) groups=0(root)",
    "hostname": "honeynet-box",
    "uname -a": "Linux honeynet-box 6.8.0 #1 SMP x86_64 GNU/Linux",
    "pwd": "/root",
    "ls": "Desktop  Documents  credit_cards.csv  notes.txt",
    "cat credit_cards.csv": "card_number,holder_name,expiry,cvv\n4532-xxxx-xxxx-8912,Israel Israeli,08/28,123\n5214-xxxx-xxxx-3401,Dana Cohen,11/27,456",
    "cat notes.txt": "TODO: Change default SSH password before Friday!",
    "cat /etc/passwd": "root:x:0:0:root:/root:/bin/bash\nadmin:x:1000:1000::/home/admin:/bin/bash",
}

_backend_disabled_until = 0.0
_last_timeout_log = 0.0
_backend_lock = threading.Lock()


def _post_event(payload: dict) -> None:
    global _backend_disabled_until, _last_timeout_log
    try:
        httpx.post(BACKEND_URL, json=payload, timeout=0.5)
        with _backend_lock:
            _backend_disabled_until = 0.0
    except httpx.HTTPError as e:
        now = time.monotonic()
        with _backend_lock:
            _backend_disabled_until = now + 60.0
            if now - _last_timeout_log > 60.0:
                print(f"Backend unreachable (pausing retries for 60s): {e}")
                _last_timeout_log = now


def send_event(ip: str, command: str, event_type: str = "COMMAND", target_asset: str = "") -> None:
    now = time.monotonic()
    with _backend_lock:
        if now < _backend_disabled_until:
            return

    payload = {
        "attacker_ip": ip,
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "event_type": event_type,
        "command": command,
        "target_asset": target_asset,
    }
    threading.Thread(target=_post_event, args=(payload,), daemon=True).start()


class HoneypotServer(paramiko.ServerInterface):
    def check_channel_request(self, kind, chanid):
        if kind == "session":
            return paramiko.OPEN_SUCCEEDED
        return paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_auth_password(self, username, password):
        return paramiko.AUTH_SUCCESSFUL

    def check_channel_shell_request(self, channel):
        return True

    def check_channel_pty_request(self, channel, term, width, height, pixelwidth, pixelheight, modes):
        return True


def handle_client(client: socket.socket, addr: tuple[str, int], host_key: paramiko.PKey) -> None:
    ip = addr[0]
    transport = paramiko.Transport(client)
    transport.add_server_key(host_key)
    server = HoneypotServer()
    chan: paramiko.Channel | None = None

    try:
        transport.start_server(server=server)
        chan = transport.accept(20)
        if chan is None:
            return

        chan.settimeout(300)
        chan.send(b"Welcome to Ubuntu 22.04 LTS\r\n")

        while True:
            chan.send(b"\r\nroot@honeynet:~# ")
            buf = ""

            while True:
                if chan.closed or chan.exit_status_ready():
                    return

                try:
                    data = chan.recv(1024)
                except TimeoutError:
                    continue
                except OSError:
                    return

                if not data:
                    return

                text = data.decode("utf-8", errors="ignore")
                line_done = False

                for ch in text:
                    if ch in ("\r", "\n"):
                        line_done = True
                        break
                    if ch in ("\x7f", "\b"):
                        if buf:
                            buf = buf[:-1]
                            chan.send(b"\b \b")
                        continue
                    if ch == "\x1b" or not ch.isprintable():
                        continue

                    buf += ch
                    chan.send(ch.encode("utf-8"))

                if line_done:
                    chan.send(b"\r\n")
                    break

            cmd = buf.strip()
            if not cmd:
                continue

            send_event(ip, cmd)

            if cmd == "exit":
                chan.send(b"logout\r\n")
                return

            output = COMMANDS.get(cmd, f"{cmd}: command not found")
            normalized_output = output.replace("\n", "\r\n")
            chan.send((normalized_output + "\r\n").encode("utf-8"))
    except (paramiko.SSHException, EOFError, OSError) as e:
        print(f"Client {ip} error: {e}")
    finally:
        if chan is not None:
            try:
                chan.close()
            except OSError:
                pass
        try:
            transport.close()
        except OSError:
            pass
        try:
            client.close()
        except OSError:
            pass


def load_or_create_host_key(path: str = HOST_KEY_PATH) -> paramiko.RSAKey:
    if os.path.exists(path):
        return paramiko.RSAKey.from_private_key_file(path)
    key = paramiko.RSAKey.generate(2048)
    key.write_private_key_file(path)
    return key


def main() -> None:
    host_key = load_or_create_host_key()

    server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server_socket.bind((HOST, PORT))
    server_socket.listen(100)

    print(f"Honeypot listening on {HOST}:{PORT}")

    try:
        while True:
            client, addr = server_socket.accept()
            thread = threading.Thread(
                target=handle_client,
                args=(client, addr, host_key),
                daemon=True,
            )
            thread.start()
    except KeyboardInterrupt:
        print("\nShutting down honeypot...")
    finally:
        server_socket.close()


if __name__ == "__main__":
    main()