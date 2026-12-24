const sameToken = (a, b) => a === b && (
  (a !== null && typeof a === 'object') || (Number.isSafeInteger(a) && a >= 0)
);

export function isCurrentProjectVisit(captured, current) {
  const scope = captured?.scope;
  return typeof scope === 'string' && scope.trim().length > 0 && scope === current?.scope &&
    sameToken(captured.visit, current.visit);
}

export function isCurrentProjectRequest(captured, current) {
  return isCurrentProjectVisit(captured, current) && sameToken(captured.request, current.request);
}
