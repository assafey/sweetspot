"""A small fake Decaid (REST + WebSockets) for testing the real client (js/api.js) without ?demo.

Plug into a Playwright page with FakeDecaid(page).install(). It keeps just enough state to
boot the app, pick a coffee, change the recipe and pull a short shot, and records every call.
"""
import json, re, threading, time

PROFILE = {'title': 'Flat 9', 'author': 'test', 'notes': '', 'beverage_type': 'espresso', 'version': '2', 'type': 'pressure',
           'target_weight': '36', 'target_volume': '0',
           'steps': [{'name': 'fill', 'pump': 'flow', 'transition': 'fast', 'temperature': '92', 'sensor': 'coffee', 'seconds': '10', 'volume': '0', 'weight': '0',
                      'flow': '6', 'pressure': '0', 'exit': {'type': 'pressure', 'condition': 'over', 'value': '3'}},
                     {'name': 'pour', 'pump': 'pressure', 'transition': 'fast', 'temperature': '92', 'sensor': 'coffee', 'seconds': '40', 'volume': '0', 'weight': '0',
                      'flow': '0', 'pressure': '9'}]}


class FakeDecaid:
    def __init__(self, page, *, down=False):
        self.page, self.down = page, down
        self.calls = []
        self.machine_ws = []
        self.store = {}
        self.state = 'idle'
        self.workflow = {'profile': PROFILE, 'context': {'coffeeName': '', 'grinderSetting': '2.0', 'targetDoseWeight': 18, 'targetYield': 36},
                         'rinseData': {'flow': 6, 'duration': 10}, 'hotWaterData': {'targetTemperature': 85, 'volume': 120, 'flow': 4},
                         'steamSettings': {'targetTemperature': 150, 'duration': 40, 'flow': 1.5}}
        self.beans = [{'id': 'b1', 'name': 'Live Coffee', 'roaster': 'R', 'archived': False}]
        self.shots = [{'id': 's1', 'timestamp': '2026-12-15T08:00:00Z', 'workflow': self.workflow, 'annotations': {'enjoyment': 8},
                       'measurements': [{'machine': {'timestamp': '2026-12-15T08:00:00Z', 'pressure': 2, 'flow': 3, 'mixTemperature': 92, 'state': {'state': 'espresso', 'substate': 'preinfusion'}}, 'scale': {'weight': 0}},
                                        {'machine': {'timestamp': '2026-12-15T08:00:25Z', 'pressure': 9, 'flow': 2, 'mixTemperature': 92, 'state': {'state': 'espresso', 'substate': 'pouring'}}, 'scale': {'weight': 36}}]}]

    # ---- REST ----
    def _rest(self, route):
        req = route.request
        path = re.sub(r'^https?://[^/]+', '', req.url)
        method = req.method
        body = None
        if req.post_data:
            try:
                body = json.loads(req.post_data)
            except ValueError:
                body = req.post_data
        self.calls.append((method, path, body))
        if self.down:
            return route.abort('connectionrefused')
        p = path.split('?')[0]
        ok = lambda data, status=200: route.fulfill(status=status, content_type='application/json', body=json.dumps(data))
        if p == '/api/v1/machine/state':
            return ok({'state': {'state': self.state, 'substate': 'idle'}})
        if p.startswith('/api/v1/machine/state/'):
            self.state = p.rsplit('/', 1)[1]
            self.push_machine()
            return ok({})
        if p == '/api/v1/machine/info':
            return ok({'model': 'DE1XL', 'GHC': True, 'version': 'fake'})
        if p == '/api/v1/machine/waterLevels':
            return ok({'currentLevel': 30, 'refillLevel': 5})
        if p == '/api/v1/workflow':
            if method == 'PUT':
                for k, v in (body or {}).items():
                    self.workflow[k] = {**self.workflow.get(k, {}), **v} if isinstance(v, dict) and k != 'profile' else v
            return ok(self.workflow)
        if p == '/api/v1/beans':
            if method == 'POST':
                b = {'id': f'b{len(self.beans) + 1}', **body}
                self.beans.append(b)
                return ok(b)
            return ok(self.beans)
        if re.match(r'^/api/v1/beans/[^/]+/batches$', p):
            return ok({'id': 'batch1', 'roastDate': '2026-12-01'} if method == 'POST' else [])
        if p == '/api/v1/profiles':
            return ok([{'id': 'p1', 'profile': PROFILE, 'isDefault': True}])
        if p == '/api/v1/shots':
            items = [{k: v for k, v in s.items() if k != 'measurements'} for s in self.shots]
            return ok({'items': items[:5], 'total': len(items)})
        m = re.match(r'^/api/v1/shots/([^/]+)$', p)
        if m:
            s = next((x for x in self.shots if x['id'] == m.group(1)), None)
            if method == 'PUT' and s:
                s['annotations'] = {**s.get('annotations', {}), **(body or {}).get('annotations', {})}
            if method == 'DELETE':
                self.shots = [x for x in self.shots if x['id'] != m.group(1)]
                return ok({})
            return ok(s) if s else ok({'error': 'not found'}, 404)
        m = re.match(r'^/api/v1/store/sweetspot/(\w+)$', p)
        if m:
            if method == 'POST':
                self.store[m.group(1)] = body
                return ok(body)
            return ok(self.store[m.group(1)]) if m.group(1) in self.store else ok({'error': 'none'}, 404)
        if p == '/api/v1/scale/tare':
            return ok({'error': 'No scale'}, 404)
        if p == '/api/v1/scale/info':
            return ok({'batteryLevel': 50})
        if p == '/api/v1/settings':
            return ok({'chargingMode': 'longevity', 'weightFlowMultiplier': 1.0})
        if p == '/api/v1/devices':
            return ok([{'id': 'sc1', 'name': 'Decent Scale', 'type': 'scale', 'state': 'connected'}])
        if p == '/api/v1/plugins':
            return ok([])
        if p == '/api/v1/presence/settings':
            return ok({'userPresenceEnabled': True, 'sleepTimeoutMinutes': 30, 'schedules': []})
        if p == '/api/v1/machine/calibration':
            return ok({'error': 'privileged'}, 403)
        if p == '/api/v1/display/brightness':
            return ok({})
        if p == '/api/v1/webui/skins/install/github-release':
            return ok({'error': 'Protected mode'}, 401)
        return ok({'error': f'fake Decaid has no {method} {p}'}, 404)

    # ---- WebSockets ----
    def _ws(self, ws):
        path = re.sub(r'^wss?://[^/]+', '', ws.url)
        if path.startswith('/ws/v1/machine/snapshot'):
            self.machine_ws.append(ws)
            self.push_machine(ws)
        elif path.startswith('/ws/v1/scale/snapshot'):
            ws.send(json.dumps({'status': 'connected'}))
            ws.send(json.dumps({'weight': 0.1, 'timestamp': 'now'}))
        elif path.startswith('/ws/v1/machine/waterLevels'):
            ws.send(json.dumps({'currentLevel': 28, 'refillLevel': 5}))
        elif path.startswith('/ws/v1/app/events'):
            ws.send(json.dumps({'event': 'workflow.updated', 'data': {'workflow': self.workflow}}))
            ws.send('not json')

    def snapshot(self, **o):
        return {'state': {'state': self.state, 'substate': o.pop('substate', 'idle')}, 'pressure': 0, 'flow': 0, 'mixTemperature': 92,
                'groupTemperature': 91, 'targetGroupTemperature': 92, 'steamTemperature': 150, 'profileFrame': 0, **o}

    def push_machine(self, ws=None, **o):
        for w in ([ws] if ws else self.machine_ws):
            try:
                w.send(json.dumps(self.snapshot(**o)))
            except Exception:
                pass

    def install(self):
        self.page.route(re.compile(r'^https?://[^/]+:8080/api/'), self._rest)
        self.page.route_web_socket(re.compile(r'.*:8080/ws/.*'), self._ws)
        return self
