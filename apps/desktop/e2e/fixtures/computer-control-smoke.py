"""Live smoke for the owned Electron computer-control fixture."""

import json
import re
import time

from tools.computer_use import handle_computer_use


def result(value):
    return json.loads(value) if isinstance(value, str) else value


session_id = "owned-computer-fixture-smoke"
windows = result(handle_computer_use({"action": "list_windows"}, session_id=session_id))["windows"]
window = next(item for item in windows if item.get("title") == "Hermes Computer Control Fixture")

text = ""
for _ in range(4):
    capture = result(handle_computer_use({
        "action": "capture",
        "mode": "som",
        "pid": window["pid"],
        "window_id": window["window_id"],
        "max_elements": 50,
    }, session_id=session_id))
    text = (capture.get("content") or [{}])[0].get("text", "")
    if "Edit 'Value'" in text and "Button 'Apply'" in text:
        break
    time.sleep(0.25)

input_index = int(re.search(r"#(\d+) Edit 'Value'", text).group(1))
apply_index = int(re.search(r"#(\d+) Button 'Apply'", text).group(1))
click_input = result(handle_computer_use({
    "action": "click", "element": input_index, "delivery_mode": "background",
}, session_id=session_id))
type_background = result(handle_computer_use({
    "action": "type", "text": "verified", "delivery_mode": "background",
}, session_id=session_id))
type_foreground = None
if type_background.get("code") == "background_unavailable":
    type_foreground = result(handle_computer_use({
        "action": "type", "text": "verified", "delivery_mode": "foreground",
    }, session_id=session_id))
click_apply = result(handle_computer_use({
    "action": "click", "element": apply_index, "delivery_mode": "background",
}, session_id=session_id))
time.sleep(0.2)

fresh_windows = result(handle_computer_use({"action": "list_windows"}, session_id=session_id))["windows"]
fresh_title = next(item["title"] for item in fresh_windows if item.get("pid") == window["pid"])
summary = {
    "indices": [input_index, apply_index],
    "click_input_ok": click_input.get("ok"),
    "type_background_code": type_background.get("code"),
    "type_foreground_ok": None if type_foreground is None else type_foreground.get("ok"),
    "click_apply_ok": click_apply.get("ok"),
    "fresh_title": fresh_title,
    "verified": fresh_title.endswith("verified"),
}
print(json.dumps(summary))
if not summary["verified"]:
    raise SystemExit(1)
