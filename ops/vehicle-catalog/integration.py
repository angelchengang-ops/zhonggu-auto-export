"""Disposable CI only. Public vehicle data, no production credentials."""
import concurrent.futures
import gzip
import hashlib
import hmac
import json
import os
import sys
from pathlib import Path
import time
from urllib import request, error

base = Path(__file__).resolve().parent
key = sys.stdin.buffer.read().strip()
cars = json.loads((base.parents[1] / 'cars.json').read_bytes())
url = 'http://127.0.0.1:' + os.environ['VEHICLE_PORT'] + '/vehicle-catalog/v1'


def call(action='list', *, secret=key, offset=0, compressed=False, **data):
    raw = json.dumps(dict(action=action, actor="ci_vehicle", **data)).encode()
    stamp = str(int(time.time()) + offset)
    sig = hmac.new(secret, stamp.encode()+b'.'+raw, hashlib.sha256).hexdigest()
    try:
        req = request.Request(url, data=raw, headers={'X-Time': stamp, 'X-Signature': sig})
        if compressed:
            req.add_header("Accept-Encoding", "gzip")
        with request.urlopen(req, timeout=5) as res:
            if compressed:
                assert res.headers.get('Content-Encoding') == 'gzip'
                packed = res.read()
                decoded = gzip.decompress(packed)
                assert len(packed) < len(decoded)
                return res.status, json.loads(decoded)['data']
            return res.status, json.load(res)['data']
    except error.HTTPError as exc:
        return exc.code, None


for _ in range(30):
    try:
        code, rows = call()
        if code == 200:
            break
    except OSError:
        pass
    time.sleep(1)
else:
    raise RuntimeError('gateway unavailable')
assert [r['source'] for r in rows] == cars
assert call(compressed=True) == (200, rows)
assert call(secret=b'invalid')[0] == call(offset=-120)[0] == 403
item = rows[0]
fields = dict(visible=False, cover=cars[0]['images'][0], caption='Isolated test')
for bad in [dict(price=1), dict(cover='images/not-assigned.jpg'), dict(visible=1), dict(caption='<tag>')]:
    assert call('save', id=item['id'], rev=0, draft=fields | bad)[0] == 400
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    statuses = list(pool.map(lambda n: call('save', id=item['id'], rev=0,
                                            draft=fields | dict(caption=str(n)))[0], [1, 2]))
assert sorted(statuses) == [200, 409], statuses
current = call()[1]
assert [v['source'] for v in current] == cars and current[1:] == rows[1:]
assert current[0]['rev'] == 1 and current[0]['draft']['visible'] is False
print('48/48 original documents equal. Invalid signatures, stale writes and unapproved fields rejected.')

status, (head, editions, baseline) = call('directory', compressed=True)
assert status == 200 and head == 0 and not editions and baseline == current
candidate = dict(id='ci-vehicle-49', rev=1, offer={'mode':'ask'}, listed=False, live=None)
def add_candidate(n):
    return call('commit', head=head, id=candidate['id'], rev=0, event='create', doc=candidate)[0]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    assert sorted(pool.map(add_candidate, [1,2])) == [200,409]
status, (new_head, items, sources) = call('directory')
assert new_head > head and items[0]['doc'] == candidate and sources == baseline
assert call('timeline', id=candidate['id'])[1][0]['doc'] == candidate
assert call('commit',head=new_head,id=candidate['id'],rev=0,event='edit',doc=candidate)[0]==409
print('Additive 49th vehicle, atomic journal, concurrent write rejection and original rows verified.')
