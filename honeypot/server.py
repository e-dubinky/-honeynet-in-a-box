import datetime
import os
import socket
import threading

import paramiko
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()

HOST = "0.0.0.0"
PORT = 2222
BACKEND_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")
SOC_API_TOKEN = os.getenv("SOC_API_TOKEN", "")
MONGO_URI = os.getenv("MONGO_URI", "")

# Connect directly to the school_decoy database in MongoDB Atlas
decoy_db = MongoClient(MONGO_URI)["school_decoy"] if MONGO_URI else None

# Generate a temporary RSA host key for the SSH honeypot
KEY_PATH = os.path.join(os.path.dirname(__file__), "host_rsa.key")
if os.path.exists(KEY_PATH):
    HOST_KEY = paramiko.RSAKey(filename=KEY_PATH)
else:
    HOST_KEY = paramiko.RSAKey.generate(2048)
    HOST_KEY.write_private_key_file(KEY_PATH)

def send_event_to_backend(ip: str, command: str) -> None:
    """Send every captured SSH command to the SOC backend."""
    headers = {"Content-Type": "application/json"}
    if SOC_API_TOKEN:
        headers["Authorization"] = f"Bearer {SOC_API_TOKEN}"

    payload = {
        "ip": ip,
        "command": command,
        "source": "ssh_honeypot",
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    try:
        requests.post(f"{BACKEND_URL}/event", json=payload, headers=headers, timeout=3)
    except Exception as exc:
        print(f"[HONEYPOT] Failed to report event to backend: {exc}")


def handle_fake_command(cmd: str) -> str:
    """Return realistic school decoy data pulled directly from MongoDB Atlas."""
    c = cmd.strip().lower()

    if not c:
        return ""

    if c in ("ls", "ls -la", "ls -l", "dir"):
        return "students_decoy.csv  teachers_decoy.csv  schedule_decoy.csv  README.txt"

    if c == "pwd":
        return "/root"

    if c == "whoami":
        return "root"

    if c == "cat readme.txt":
        return "Oakridge School (Grades 1-8) Internal Backup Server. Authorized access only."

    if c in ("cat students_decoy.csv", "cat students.csv", "cat credit_cards.csv"):
        if decoy_db is None:
            return "Error: decoy database unavailable."
        rows = list(decoy_db["students"].find({}, {"_id": 0}))
        if not rows:
            return "No student records found."
        lines = ["id,name,grade,parent_name,parent_phone,address"]
        for s in rows:
            lines.append(
                f"{s.get('id','')},{s.get('name','')},{s.get('grade','')},"
                f"{s.get('parent_name','')},{s.get('parent_phone','')},{s.get('address','')}"
            )
        return "\n".join(lines)

    if c in ("cat teachers_decoy.csv", "cat teachers.csv"):
        if decoy_db is None:
            return "Error: decoy database unavailable."
        rows = list(decoy_db["teachers"].find({}, {"_id": 0}))
        if not rows:
            return "No teacher records found."
        lines = ["id,name,subject,phone,room"]
        for t in rows:
            lines.append(
                f"{t.get('id','')},{t.get('name','')},{t.get('subject','')},"
                f"{t.get('phone','')},{t.get('room','')}"
            )
        return "\n".join(lines)

    if c in ("cat schedule_decoy.csv", "cat schedule.csv"):
        if decoy_db is None:
            return "Error: decoy database unavailable."
        rows = list(decoy_db["schedule"].find({}, {"_id": 0}))
        if not rows:
            return "No schedule records found."
        lines = ["day,hour,subject,teacher,room"]
        for item in rows:
            lines.append(
                f"{item.get('day','')},{item.get('hour','')},{item.get('subject','')},"
                f"{item.get('teacher','')},{item.get('room','')}"
            )
        return "\n".join(lines)

    return f"bash: {cmd.strip()}: command not found"


class HoneypotSSHServer(paramiko.ServerInterface):
    def __init__(self, client_ip: str):
        self.client_ip = client_ip
        self.event = threading.Event()

    def check_channel_request(self, kind: str, chanid: int) -> int:
        if kind == "session":
            return paramiko.OPEN_SUCCEEDED
        return paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_auth_password(self, username: str, password: str) -> int:
        # Allow attacker into the decoy shell so we can capture commands
        print(f"[HONEYPOT] Login attempt from {self.client_ip}: user={username} pass={password}")
        send_event_to_backend(self.client_ip, f"SSH_LOGIN user={username}")
        return paramiko.AUTH_SUCCESSFUL

    def check_channel_pty_request(self, channel, term, width, height, pixelwidth, pixelheight, modes) -> bool:
        return True

    def check_channel_shell_request(self, channel) -> bool:
        self.event.set()
        return True


def handle_client(client_sock: socket.socket, addr: tuple) -> None:
    client_ip = addr[0]
    transport = None
    try:
        transport = paramiko.Transport(client_sock)
        transport.add_server_key(HOST_KEY)
        server = HoneypotSSHServer(client_ip)
        transport.start_server(server=server)

        chan = transport.accept(20)
        if chan is None:
            return

        server.event.wait(10)
        if not server.event.is_set():
            return

        chan.send("Welcome to Ubuntu 22.04 LTS (Oakridge School Decoy Shell)\r\n\r\n")
        prompt = "root@honeynet:~# "
        chan.send(prompt)

        buf = ""
        while True:
            data = chan.recv(1024)
            if not data:
                break
            text = data.decode("utf-8", errors="ignore")

            for ch in text:
                if ch in ("\r", "\n"):
                    chan.send("\r\n")
                    cmd = buf.strip()
                    buf = ""

                    if cmd in ("exit", "logout", "quit"):
                        chan.send("logout\r\n")
                        return

                    if cmd:
                        print(f"[HONEYPOT] {client_ip} ran: {cmd}")
                        send_event_to_backend(client_ip, cmd)
                        output = handle_fake_command(cmd)
                        if output:
                            chan.send(output.replace("\n", "\r\n") + "\r\n")

                    chan.send(prompt)
                elif ch in ("\x7f", "\b"):
                    if buf:
                        buf = buf[:-1]
                        chan.send("\b \b")
                elif ch == "\x03":  # Ctrl+C
                    buf = ""
                    chan.send("^C\r\n" + prompt)
                else:
                    buf += ch
                    chan.send(ch)
    except Exception as exc:
        print(f"[HONEYPOT] Error handling {client_ip}: {exc}")
    finally:
        if transport is not None:
            transport.close()
        client_sock.close()


def main() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((HOST, PORT))
    sock.listen(50)
    print(f"[HONEYPOT] SSH Honeypot listening on {HOST}:{PORT} (decoy_db={'OK' if decoy_db is not None else 'MISSING'})")

    try:
        while True:
            client_sock, addr = sock.accept()
            t = threading.Thread(target=handle_client, args=(client_sock, addr), daemon=True)
            t.start()
    except KeyboardInterrupt:
        print("\n[HONEYPOT] Shutting down...")
    finally:
        sock.close()


if __name__ == "__main__":
    main()