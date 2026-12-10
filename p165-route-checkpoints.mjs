const policyIds = ['iCPursuitNeuralUCB', 'iCEpochGreedyNeuralUCB', 'M1', 'M2', 'M3'];

export function routeCheckpointSummary(evidence, through) {
  const prefix = evidence.records.slice(0, through);
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  return policyIds.map(id => {
    const matched = prefix.filter(run => run.metrics[id]);
    if (!matched.length) return {id, count: 0};
    const metrics = matched.map(run => run.metrics[id]);
    return {id, count: matched.length,
      positions: matched.map(run => run.position),
      mean: Object.fromEntries(['attainment','reward','routeJain'].map(field =>
        [field, mean(metrics.map(row => row[field]))])),
      paired: Object.fromEntries(['attainment','reward','routeJain'].map(field =>
        [field, mean(matched.map(run => run.metrics[policyIds[0]][field]))])),
      r2: metrics[0].routeCounts ? mean(matched.map(run =>
        100 * run.metrics[id].routeCounts[1] / run.frames)) : null,
    };
  });
}

export function savedRouteAt(view, model, frame) {
  const routeString = view.route[model];
  if (!routeString || !Number.isInteger(frame) || frame < 1 || frame > view.frames) {
    throw new RangeError('Outside the recorded route history.');
  }
  const route = Number(routeString[frame - 1]);
  const mask = view.availability?.[frame - 1];
  return {route, available: mask === undefined ? null : Boolean(mask & (1 << route))};
}
