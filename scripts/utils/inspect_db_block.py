import ast
src = open('backend/database.py').read()
start = src.find('tables = [')
end = src.find('\n        ]', start)
block = src[start:end]
print('BLOCK LEN:', len(block))
print(block[:1500])
print('...')
try:
    val = ast.literal_eval(block)
    print('PARSED OK, count:', len(val))
    for i, s in enumerate(val):
        print(i, repr(s[:80]), 'len=', len(s))
except Exception as e:
    print('PARSE ERROR:', e)
