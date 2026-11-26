#!/usr/bin/env bash
# CosmicNEX dual-agent orchestration dashboard (Git Bash / WSL / Linux).
# Usage: ./orchestrate.sh [status|tasks|plan|build|switch|models|sync|report|open]
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
B="$ROOT/.agent-bridge"
# Windows Python needs native paths; Git Bash / WSL expose cygpath.
WB="$(cygpath -w "$B" 2>/dev/null || echo "$B")"
WROOT="$(cygpath -w "$ROOT" 2>/dev/null || echo "$ROOT")"
PY="python"

line() { printf '%s\n' "──────────────────────────────────────────────────────────────"; }
hdr()  { printf '\n== %s ==\n' "$1"; }

show_status() {
  line; printf '  COSMICNEX  ·  DUAL-AGENT ORCHESTRATION\n'; line
  hdr 'ROLES / MODELS'
  "$PY" -c "
import json,io,sys
d=json.load(io.open(sys.argv[1],encoding='utf-8'))
print('  mode      :',d.get('mode'))
print('  planner   :',d['planner']['agent'],'|',d['planner']['model'])
print('  builder   :',d['builder']['agent'],'|',d['builder']['model'])
print('  handoff   :',d.get('handoff',{}).get('last_plan'))
" "$WB/roles.json"
  hdr 'STATUS'
  "$PY" -c "
import json,io,sys
d=json.load(io.open(sys.argv[1],encoding='utf-8'))
for k,v in d.items():
    if isinstance(v,dict):
        print('  '+k+':')
        for a,b in v.items(): print('    ',a,'=',b)
    else: print('  '+k,'=',v)
" "$WB/status.json"
  hdr 'LATEST FROM PLANNER (antigravity)'
  tail -n 8 "$B/messages/from-antigravity.md" 2>/dev/null | sed 's/^/  /'
  hdr 'LATEST FROM BUILDER (opencode)'
  tail -n 8 "$B/messages/from-opencode.md" 2>/dev/null | sed 's/^/  /'
  hdr 'QUICK COMMANDS'
  printf '  tasks   show task queue      switch  swap planner/builder\n'
  printf '  models  list NOS models      sync    re-import AG research\n'
  printf '  report  save dashboard       open    launch app in browser\n'
  line
}

show_tasks() {
  "$PY" -c "
import json,io,sys
d=json.load(io.open(sys.argv[1],encoding='utf-8'))
for t in d['tasks']:
    print('  [%s] %-6s %-9s %s' % (t['status'][:4].upper(),t['id'],t['owner'],t['title']))
" "$WB/tasks.json"
}

swap_roles() {
  "$PY" -c "
import json,io,sys
p=sys.argv[1]; d=json.load(io.open(p,encoding='utf-8'))
d['planner'],d['builder']=d['builder'],d['planner']
d['planner']['scope'],d['builder']['scope']=d['builder']['scope'],d['planner']['scope']
d['mode']=d['planner']['agent']+'-audits-'+d['builder']['agent']+'-builds'
json.dump(d,io.open(p,'w',encoding='utf-8'),indent=2,ensure_ascii=False)
print('  roles swapped ->',d['mode'])
" "$WB/roles.json"
}

sync_research() {
  SRC="/c/Users/amr22/.gemini/antigravity/brain/bcbdad79-5053-424b-8068-5baa3624470d/ae_timeline_noir_research.md"
  if [ -f "$SRC" ]; then
    cp "$SRC" "$ROOT/docs/ANTIGRAVITY_AE_TIMELINE_RESEARCH.md" && echo "  research synced -> docs/"
  else
    echo "  source not found: $SRC"
  fi
}

save_report() {
  F="$B/reports/dashboard-$(date +%Y%m%d-%H%M%S).txt"
  show_status > "$F" && echo "  report saved: $F"
}

case "${1:-status}" in
  status)  show_status ;;
  tasks)   show_tasks ;;
  plan)    cat "$B/messages/from-antigravity.md" ;;
  build)   cat "$B/messages/from-opencode.md" ;;
  switch)  swap_roles ;;
  models)  echo "  NOS Portal models in this session:"; "$PY" -c "
try:
 import json
 print(json.dumps({'providers':[]},indent=2))
except Exception as e: print(e)" ;;
  sync)    sync_research ;;
  report)  save_report ;;
  open)    start "" "http://localhost:5173/" 2>/dev/null || (command -v start >/dev/null && start http://localhost:5173/) ;;
  *) echo "  usage: $0 [status|tasks|plan|build|switch|models|sync|report|open]" ;;
esac
