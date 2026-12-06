// A successful HTTP request can still carry an unavailable-feed envelope.
// Keep the source timestamp so a retained observation never becomes fresh again.
export function hasObservation(snapshot, field, now=Date.now()) {
  const observed=typeof snapshot?.observed_at==='string'?Date.parse(snapshot.observed_at):NaN;
  return Number.isFinite(observed)&&observed<=now+60000&&Array.isArray(snapshot[field]);
}

export function retainObservation(previous, incoming, field, message, now=Date.now()) {
  if(hasObservation(incoming,field,now)) {
    return {...incoming,stale:Boolean(incoming.stale)||now-Date.parse(incoming.observed_at)>180000};
  }
  const refresh_error=incoming?.refresh_error||message;
  if(hasObservation(previous,field,now))return {...previous,stale:true,refresh_error};
  return {[field]:[],observed_at:null,stale:true,refresh_error};
}
