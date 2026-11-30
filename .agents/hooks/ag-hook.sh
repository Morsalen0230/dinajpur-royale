#!/usr/bin/env bash
# ag-hook.sh — optional bash wrapper around ag-hook.py (for manual testing).
# .agents/hooks.json invokes ag-hook.py directly so Windows never routes
# through WSL's System32/bash.exe.
# Usage: bash .agents/hooks/ag-hook.sh <Event> <script.sh | --flush-notes>
# No Python: the hook steps aside (allow / no output) instead of blocking work.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for PY in python3 python py; do
  if command -v "$PY" >/dev/null 2>&1 && "$PY" -c 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)' >/dev/null 2>&1; then
    exec "$PY" "$HERE/ag-hook.py" "$@"
  fi
done
cat >/dev/null
if [ "${1:-}" = "PreToolUse" ] || [ "${1:-}" = "Stop" ]; then
  printf '{"decision":"allow"}'
elif [ "${1:-}" = "SessionStart" ]; then
  printf '{"injectSteps":[{"systemMessage":{"systemMessage":"Gemini Antigravity Game Studios: no Python 3 found, so the project hooks are off this session. Install Python 3 (see .agents/docs/setup-requirements.md)."}}]}'
else
  printf '{}'
fi
