"""Preinfusion is measured until 0.5 g is in the cup when a scale is connected, else until the machine moves on."""

JS = """async () => {
  const { metrics } = await import('/js/controller.js');
  const mk = (rows) => rows.map(([t, substate, weight]) => ({ t, substate, pressure: 5, flow: 2, weight }));
  return {
    scale: metrics(mk([[0, 'preinfusion', 0], [2, 'pouring', 0], [16, 'pouring', 0.6], [30, 'pouringDone', 36]])),
    blind: metrics(mk([[0, 'preinfusion'], [2, 'pouring'], [30, 'pouringDone']])),
  };
}"""


def test_preinfusion_runs_to_the_first_half_gram(app):
    app.open()
    r = app.js(JS)
    assert r['scale']['preinfusion'] == 16 and r['scale']['preSource'] == 'cup'
    assert r['blind']['preinfusion'] == 2 and r['blind']['preSource'] == 'machine'
