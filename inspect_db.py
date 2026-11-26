import sqlite3, sys
from pathlib import Path

db_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('backend/projects.db')
conn = sqlite3.connect(str(db_path))
cur = conn.cursor()
cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
print('TABLES:', sorted([r[0] for r in cur.fetchall()]))
cur.execute('PRAGMA table_info(render_jobs)')
print('render_jobs cols:', cur.fetchall())
cur.execute('SELECT COUNT(*) FROM render_jobs')
print('render_jobs rows:', cur.fetchone()[0])
conn.close()
