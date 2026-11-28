"""Read only the isolated Keymapper virtual keyboard on Linux."""
import fcntl
import json
import os
from pathlib import Path
import select
import struct
import time


def find_keyboard():
    for event in Path("/sys/class/input").glob("event*"):
        device = event / "device"
        try:
            name = (device / "name").read_text().strip()
            vendor = (device / "id/vendor").read_text().strip().lower()
            product = (device / "id/product").read_text().strip().lower()
        except FileNotFoundError:
            continue
        if (name, vendor, product) == ("keymapper", "d1ce", "0001"):
            return Path("/dev/input") / event.name
    return None


deadline = time.monotonic() + 6
keyboard = find_keyboard()
while keyboard is None and time.monotonic() < deadline:
    time.sleep(0.05)
    keyboard = find_keyboard()
if keyboard is None:
    raise RuntimeError("Keymapper did not expose its virtual keyboard")

event = struct.Struct("@llHHi")
with keyboard.open("rb", buffering=0) as stream:
    # Only grab Keymapper's synthetic device so the test never types into the desktop.
    fcntl.ioctl(stream, 0x40044590, 1)
    print(json.dumps({"ready": True}), flush=True)
    while select.select([stream], [], [], 15)[0]:
        data = os.read(stream.fileno(), event.size * 32)
        if not data:
            break
        for seconds, micros, kind, code, value in event.iter_unpack(data):
            if kind == 1:
                print(json.dumps({"ms": seconds * 1000 + micros / 1000, "code": code, "value": value}), flush=True)
