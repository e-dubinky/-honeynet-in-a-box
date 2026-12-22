"""NovaCredit's local shared password. Never load the parent project's secrets."""

import os
import re
import subprocess
import tempfile
import warnings
from getpass import GetPassWarning, getpass
from io import StringIO
from pathlib import Path

from dotenv.parser import parse_stream

KEY = "NOVA_DEMO_PASSWORD"
ENV_FILE = Path(__file__).resolve().with_name(".env")
MAX_PASSWORD = 150


def validate_password(password):
    # Browser maxlength counts UTF-16 code units.
    if (
        len(password) < 12
        or len(password.encode("utf-16-le")) // 2 > MAX_PASSWORD
        or any(ch in password for ch in "\r\n\0")
        or not password.strip()
    ):
        raise SystemExit("Use a single-line password of 12-150 characters.")


def read_config():
    if ENV_FILE.is_symlink():
        raise SystemExit("Refusing to use a symlink for the NovaCredit .env file.")
    try:
        text = ENV_FILE.read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return None, ""
    except (OSError, UnicodeError):
        raise SystemExit("Cannot read the NovaCredit .env file.") from None

    # Preserve other entries and comments verbatim. Do not expand ${...} in secrets.
    values, other = [], []
    for binding in parse_stream(StringIO(text)):
        if binding.error:
            raise SystemExit(
                "Invalid NovaCredit .env syntax. Check the file before continuing."
            )
        if binding.key == KEY:
            values.append(binding.value or "")
        else:
            other.append(binding.original.string)
    if len(values) > 1:
        raise SystemExit(f"Duplicate {KEY} in the NovaCredit .env file.")
    return (values[0] if values else None), "".join(other)


def shared_password():
    password = os.environ.get(KEY)
    if password is None:
        password, _ = read_config()
    if password is not None:
        validate_password(password)
    return password


def restrict_windows_access(path):
    # Apply the current user's SID before writing any secret to the empty file.
    system = Path(os.environ["SystemRoot"]) / "System32"
    identity = subprocess.check_output(
        [system / "whoami.exe", "/user", "/fo", "csv", "/nh"]
    )
    sid = re.search(rb"S-1-[0-9-]+", identity)
    if not sid:
        raise SystemExit("Could not identify the Windows account. No password saved.")
    subprocess.run(
        [
            system / "icacls.exe",
            path,
            "/inheritance:r",
            "/grant:r",
            "*" + sid[0].decode() + ":F",
        ],
        check=True,
        capture_output=True,
    )


def setup_demo():
    if KEY in os.environ:
        raise SystemExit(
            f"{KEY} is already set in this terminal. Run python app.py to use it or unset it before setup."
        )
    _, other = read_config()
    with warnings.catch_warnings():
        warnings.simplefilter("error", GetPassWarning)
        try:
            password = getpass("Shared demo password (hidden): ")
            validate_password(password)
            if password != getpass("Confirm shared password: "):
                raise SystemExit("Passwords do not match. No changes made.")
        except (GetPassWarning, EOFError):
            raise SystemExit("Use an interactive terminal with hidden input.") from None

    escaped = password.replace("\\", "\\\\").replace("'", "\\'")
    if other and not other.endswith("\n"):
        other += "\n"
    fd, name = tempfile.mkstemp(dir=ENV_FILE.parent, prefix=".env.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as out:
            if os.name == "nt":
                restrict_windows_access(name)
            else:
                os.fchmod(out.fileno(), 0o600)
            out.write(f"{other}{KEY}='{escaped}'\n")
        os.replace(name, ENV_FILE)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit(
            "Could not secure the NovaCredit .env file. Setup stopped."
        ) from None
    finally:
        Path(name).unlink(missing_ok=True)
    print("Shared password saved locally. Starting NovaCredit.")
