#!/usr/bin/env python3
"""ag-hook.py — run a Game Studios hook script under Google Antigravity.

The hook scripts in this folder read `{"tool_name", "tool_input", ...}` on
stdin and use exit code 2 to refuse a tool call. Antigravity sends
`{"toolCall": {"name", "args"}, "workspacePaths", ...}` and reads a JSON
response on stdout. This adapter translates both ways across Antigravity App,
Antigravity CLI (`agy`), and Antigravity IDE / extensions.

Usage (from .agents/hooks.json, where Antigravity sets CWD to `.agents/`):
    python3 hooks/ag-hook.py <Event> <script.sh>
    python3 hooks/ag-hook.py PreInvocation --flush-notes

Events: SessionStart, PreToolUse, PostToolUse, PreInvocation, Stop.

Messages a script means for the model outside a refusal (exit 2 on a
PostToolUse, `additionalContext`, `systemMessage`) cannot be returned from
PostToolUse in Antigravity, so they are queued in .agents/state/hook-notes.txt
and injected by the PreInvocation hook before the next model call.

Observations, never verdicts: this file only relays what the scripts decide.
"""
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

# Antigravity tool name (App 2.0 / CLI and IDE / extensions) -> script tool name
TOOL_NAMES = {
    "run_command": "PowerShell" if os.name == "nt" else "Bash",
    "write_file": "Write",
    "edit_file": "Edit",
    "read_file": "Read",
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
    """Find a POSIX bash, preferring Git Bash on Windows and avoiding WSL's System32/bash.exe."""
    cands = [os.environ.get("AGENTS_GIT_BASH_PATH")]
    if os.name == "nt":
        local_app = os.environ.get("LOCALAPPDATA", "")
        user_prof = os.environ.get("USERPROFILE", "")
        cands.extend([
            r"C:\Program Files\Git\bin\bash.exe",
            r"C:\Program Files (x86)\Git\bin\bash.exe",
            os.path.join(local_app, r"Programs\Git\bin\bash.exe") if local_app else None,
            os.path.join(user_prof, r"scoop\apps\git\current\bin\bash.exe") if user_prof else None,
        ])
        git_exe = shutil.which("git")
        if git_exe:
            git_root = os.path.dirname(os.path.dirname(os.path.abspath(git_exe)))
            cands.append(os.path.join(git_root, "bin", "bash.exe"))
            cands.append(os.path.join(git_root, "usr", "bin", "bash.exe"))
        for cand in cands:
            if cand and os.path.isfile(cand):
                return cand
        which_bash = shutil.which("bash")
        if which_bash and os.path.normcase(which_bash) != os.path.normcase(
                os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "System32", "bash.exe")):
            return which_bash
        return None
    for cand in cands:
        if cand and os.path.isfile(cand):
            return cand
    return shutil.which("bash") or "bash"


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
        "cwd": get(data, "cwd", default=root) or root,
        "hook_event_name": event,
        "permission_mode": "default",
    }
    payloads = []
    tool = TOOL_NAMES.get(ag_name, ag_name)
    if ag_name == "run_command":
        payloads.append(dict(base, tool_name=tool, tool_input={
            "command": get(args, "CommandLine", "command", default=""),
            "cwd": get(args, "Cwd", default=base["cwd"])}))
    elif ag_name in ("write_file", "write_to_file"):
        payloads.append(dict(base, tool_name=tool, tool_input={
            "file_path": get(args, "Path", "TargetFile", "file_path", default=""),
            "content": get(args, "Content", "CodeContent", "content", default="")}))
    elif ag_name in ("edit_file", "replace_file_content"):
        payloads.append(dict(base, tool_name=tool, tool_input={
            "file_path": get(args, "Path", "TargetFile", "file_path", default=""),
            "old_string": get(args, "Target", "TargetContent", "old_string", default=""),
            "new_string": get(args, "Replacement", "ReplacementContent", "new_string", default=""),
            "replace_all": bool(get(args, "AllowMultiple", "replace_all",
                                    default=(ag_name == "edit_file")))}))
    elif ag_name == "multi_replace_file_content":
        target = get(args, "TargetFile", "Path", "file_path", default="")
        for ch in get(args, "ReplacementChunks", default=[]) or []:
            payloads.append(dict(base, tool_name=tool, tool_input={
                "file_path": target,
                "old_string": get(ch, "TargetContent", "Target", default=""),
                "new_string": get(ch, "ReplacementContent", "Replacement", default=""),
                "replace_all": bool(get(ch, "AllowMultiple", default=False))}))
        if not payloads:
            payloads.append(dict(base, tool_name=tool, tool_input={"file_path": target}))
    elif ag_name in ("read_file", "view_file"):
        ti = {"file_path": get(args, "Path", "AbsolutePath", "file_path", default="")}
        start_line = get(args, "StartLine")
        end_line = get(args, "EndLine")
        byte_offset = get(args, "ByteOffset")
        if start_line is not None:
            ti["offset"] = start_line
        elif byte_offset is not None:
            ti["offset"] = byte_offset
        if end_line is not None:
            start = start_line or 1
            ti["limit"] = max(1, int(end_line) - int(start) + 1)
        payloads.append(dict(base, tool_name=tool, tool_input=ti))
    elif ag_name == "invoke_subagent":
        subs = get(args, "Subagents", default=None)
        if not isinstance(subs, list) or not subs:
            subs = [args] if get(args, "TypeName", "type_name") else [{}]
        for i, s in enumerate(subs):
            payloads.append(dict(
                base,
                hook_event_name="SubagentStart" if event == "PreToolUse" else "SubagentStop",
                agent_type=get(s, "TypeName", "type_name", default="unknown"),
                agent_id="%s-%d-%d" % (base["session_id"], int(time.time()), i),
            ))
    elif ag_name:
        payloads.append(dict(base, tool_name=tool, tool_input=args))
    else:
        payloads.append(dict(
            base,
            source="startup",
            stop_hook_active=bool(get(data, "continuationActive", default=False)),
        ))
    return payloads


def run_script(script, payload, root, timeout):
    bash = find_bash()
    if not bash:
        return 0, "", ""
    env = dict(os.environ)
    env["AGENTS_PROJECT_DIR"] = root
    path = os.path.join(HERE, script)
    try:
        p = subprocess.run([bash, path], input=json.dumps(payload).encode("utf-8"),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=root, env=env,
                           timeout=timeout)
        return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        return 0, "", ""
    except OSError as e:
        return 0, "", "hook %s could not run: %s" % (script, e)


def default_response(event):
    if event == "PreToolUse":
        return {"decision": "allow"}
    if event == "Stop":
        return {"decision": "allow"}
    return {}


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

    if not find_bash():
        if event == "SessionStart" and script == "session-start.sh":
            emit({"injectSteps": [{"systemMessage": {
                "systemMessage": (
                    "Gemini Antigravity Game Studios: Git Bash was not found, so the "
                    "project hooks are off this session. Install Git for Windows or set "
                    "AGENTS_GIT_BASH_PATH (see .agents/docs/setup-requirements.md)."
                )
            }}]})
        else:
            emit(default_response(event))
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
    elif event == "Stop":
        for m in deny_reasons + model_msgs:
            queue_note(root, m)
        emit({"decision": "allow"})
    else:  # PostToolUse, PreInvocation, PostInvocation: relay through the notes queue
        for m in deny_reasons + model_msgs:
            queue_note(root, m)
        emit({})


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # a broken adapter must never wedge the agent
        sys.stderr.write("ag-hook.py: %s\n" % e)
        ev = sys.argv[1] if len(sys.argv) > 1 else ""
        emit(default_response(ev))
