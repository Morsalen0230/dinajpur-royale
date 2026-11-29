#!/usr/bin/env python3
"""ag-hook.py — run a Game Studios hook script under Antigravity.

The hook scripts in this folder were written for a harness that sends
`{"tool_name", "tool_input", ...}` on stdin and reads exit code 2 as "refuse".
Antigravity sends `{"toolCall": {"name", "args"}, "workspacePaths", ...}` and
reads a JSON answer on stdout. This adapter translates both ways, so the
scripts themselves stay unchanged.

Usage (from .agents/hooks.json):
    bash .agents/hooks/ag-hook.sh <Event> <script.sh>
    bash .agents/hooks/ag-hook.sh PreInvocation --flush-notes

Events: SessionStart, PreToolUse, PostToolUse, PreInvocation, Stop.

Messages a script means for the model outside a refusal (exit 2 on a
PostToolUse, `additionalContext`, `systemMessage`) cannot be returned from
PostToolUse in Antigravity, so they are queued in .agents/state/hook-notes.txt
and injected by the PreInvocation hook before the next model call.

Observations, never verdicts: this file only relays what the scripts decide.
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

# Antigravity tool name -> the tool name the scripts understand
TOOL_NAMES = {
    "run_command": "Bash",
    "write_to_file": "Write",
    "replace_file_content": "Edit",
    "multi_replace_file_content": "Edit",
    "view_file": "Read",
    "invoke_subagent": "Agent",
}


def emit(obj):
    sys.stdout.write(json.dumps(obj))
    sys.stdout.flush()


def get(d, *names, default=None):
    """First present key among names, tolerant of PascalCase / camelCase / snake_case."""
    if not isinstance(d, dict):
        return default
    for n in names:
        for k in (n, n[:1].lower() + n[1:], n[:1].upper() + n[1:]):
            if k in d and d[k] is not None:
                return d[k]
    return default


def find_bash():
    for cand in (os.environ.get("AGENTS_GIT_BASH_PATH"),
                 r"C:\Program Files\Git\bin\bash.exe",
                 r"C:\Program Files (x86)\Git\bin\bash.exe"):
        if cand and os.path.isfile(cand):
            return cand
    return "bash"


def notes_path(root):
    return os.path.join(root, ".agents", "state", "hook-notes.txt")


def queue_note(root, text):
    text = (text or "").strip()
    if not text:
        return
    p = notes_path(root)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "a", encoding="utf-8") as f:
        f.write(text + "\n\n")


def flush_notes(root):
    p = notes_path(root)
    if not os.path.isfile(p):
        return ""
    try:
        with open(p, encoding="utf-8") as f:
            text = f.read().strip()
        os.remove(p)
    except OSError:
        return ""
    return text


def messages_from_stdout(out):
    """Pull model-facing text out of a script's stdout (plain text or hook JSON)."""
    out = (out or "").strip()
    if not out:
        return "", None
    try:
        obj = json.loads(out.splitlines()[-1]) if out.lstrip().startswith("{") else None
    except ValueError:
        obj = None
    if not isinstance(obj, dict):
        return out, None
    parts = []
    hso = obj.get("hookSpecificOutput") or {}
    for v in (hso.get("additionalContext"), obj.get("systemMessage"), obj.get("reason")):
        if v and v not in parts:
            parts.append(v)
    decision = hso.get("permissionDecision") or (
        "deny" if obj.get("decision") == "block" else None)
    reason = hso.get("permissionDecisionReason") or obj.get("reason")
    return "\n".join(parts), (decision, reason)


def build_payload(event, data, root):
    tc = get(data, "toolCall", default={}) or {}
    ag_name = get(tc, "name", default="") or ""
    args = get(tc, "args", "arguments", default={}) or {}
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            args = {}
    base = {
        "session_id": get(data, "conversationId", default="antigravity"),
        "transcript_path": get(data, "transcriptPath", default=""),
        "cwd": root,
        "hook_event_name": event,
        "permission_mode": "default",
    }
    payloads = []
    tool = TOOL_NAMES.get(ag_name, ag_name)
    if ag_name == "run_command":
        payloads.append(dict(base, tool_name=tool, tool_input={
            "command": get(args, "CommandLine", "command", default=""),
            "cwd": get(args, "Cwd", default=root)}))
    elif ag_name == "write_to_file":
        payloads.append(dict(base, tool_name=tool, tool_input={
            "file_path": get(args, "TargetFile", "file_path", default=""),
            "content": get(args, "CodeContent", "content", default="")}))
    elif ag_name == "replace_file_content":
        payloads.append(dict(base, tool_name=tool, tool_input={
            "file_path": get(args, "TargetFile", default=""),
            "old_string": get(args, "TargetContent", default=""),
            "new_string": get(args, "ReplacementContent", default=""),
            "replace_all": bool(get(args, "AllowMultiple", default=False))}))
    elif ag_name == "multi_replace_file_content":
        target = get(args, "TargetFile", default="")
        for ch in get(args, "ReplacementChunks", default=[]) or []:
            payloads.append(dict(base, tool_name=tool, tool_input={
                "file_path": target,
                "old_string": get(ch, "TargetContent", default=""),
                "new_string": get(ch, "ReplacementContent", default=""),
                "replace_all": bool(get(ch, "AllowMultiple", default=False))}))
        if not payloads:
            payloads.append(dict(base, tool_name=tool, tool_input={"file_path": target}))
    elif ag_name == "view_file":
        ti = {"file_path": get(args, "AbsolutePath", "file_path", default="")}
        if get(args, "StartLine") is not None:
            ti["offset"] = get(args, "StartLine")
        if get(args, "EndLine") is not None:
            start = get(args, "StartLine", default=1) or 1
            ti["limit"] = max(1, int(get(args, "EndLine")) - int(start) + 1)
        payloads.append(dict(base, tool_name=tool, tool_input=ti))
    elif ag_name == "invoke_subagent":
        subs = get(args, "Subagents", default=[]) or [{}]
        for i, s in enumerate(subs):
            payloads.append(dict(base, hook_event_name="SubagentStart" if event == "PreToolUse"
                                 else "SubagentStop",
                                 agent_type=get(s, "TypeName", default="unknown"),
                                 agent_id="%s-%d-%d" % (base["session_id"], int(time.time()), i)))
    elif ag_name:
        payloads.append(dict(base, tool_name=tool, tool_input=args))
    else:
        payloads.append(dict(base, source="startup", stop_hook_active=False))
    return payloads


def run_script(script, payload, root, timeout):
    env = dict(os.environ)
    env["AGENTS_PROJECT_DIR"] = root
    path = os.path.join(HERE, script)
    try:
        p = subprocess.run([find_bash(), path], input=json.dumps(payload).encode("utf-8"),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=root, env=env,
                           timeout=timeout)
        return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        return 0, "", ""
    except OSError as e:
        return 0, "", "hook %s could not run: %s" % (script, e)


def main():
    if len(sys.argv) < 3:
        emit({})
        return
    event, script = sys.argv[1], sys.argv[2]
    raw = sys.stdin.buffer.read().decode("utf-8", "replace")
    try:
        data = json.loads(raw) if raw.strip() else {}
    except ValueError:
        data = {}
    ws = get(data, "workspacePaths", default=[]) or []
    root = ws[0] if ws else os.path.dirname(os.path.dirname(HERE))
    if not os.path.isdir(root):
        root = os.path.dirname(os.path.dirname(HERE))

    if script == "--flush-notes":
        text = flush_notes(root)
        emit({"injectSteps": [{"systemMessage": {"systemMessage": "Game Studios hooks:\n" + text}}]}
             if text else {})
        return

    timeout = float(os.environ.get("AG_HOOK_TIMEOUT", "25"))
    deny_reasons, model_msgs = [], []
    for payload in build_payload(event, data, root):
        rc, out, err = run_script(script, payload, root, timeout)
        text, decision = messages_from_stdout(out)
        if rc == 2:
            deny_reasons.append((err or out).strip() or "Refused by %s" % script)
            continue
        if decision and decision[0] == "deny":
            deny_reasons.append((decision[1] or text or "Refused by %s" % script).strip())
            continue
        if text:
            model_msgs.append(text)

    if event == "PreToolUse":
        if deny_reasons:
            emit({"decision": "deny", "reason": "\n\n".join(deny_reasons)})
            return
        for m in model_msgs:
            queue_note(root, m)
        emit({"decision": "allow"})
    elif event == "SessionStart":
        msgs = model_msgs + deny_reasons
        if msgs:
            emit({"injectSteps": [{"systemMessage": {"systemMessage": "\n\n".join(msgs)}}]})
        else:
            emit({})
    else:  # PostToolUse, Stop, PreInvocation: relay through the notes queue
        for m in deny_reasons + model_msgs:
            queue_note(root, m)
        emit({})


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # a broken adapter must never wedge the agent
        sys.stderr.write("ag-hook.py: %s\n" % e)
        if len(sys.argv) > 1 and sys.argv[1] == "PreToolUse":
            emit({"decision": "allow"})
        else:
            emit({})
