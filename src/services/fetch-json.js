
// ---------- shared helper for all live-data API calls ----------
// Every "live" fetch in this file (exchange rate, gold spot, holidays)
// goes through this so they all get the same robustness for free:
//  - a hard timeout, so a hung/slow API can't leave a button stuck on
//    "Fetching…" forever (fetch() has no timeout of its own)
//  - one automatic retry on network-level failures (not on 4xx/5xx —
//    retrying a bad request/rate-limit immediately rarely helps and can
//    make rate-limiting worse), since flaky mobile connections often
//    succeed on a second attempt moments later
//  - a clear, specific error instead of letting callers guess from a
//    generic "Failed to fetch"
export async function fetchJsonRobust(url, {timeoutMs = 10000, retries = 1} = {}){
  let lastErr = null;
  for(let attempt = 0; attempt <= retries; attempt++){
    const controller = new AbortController();
    const timer = setTimeout(()=> controller.abort(), timeoutMs);
    try{
      const res = await fetch(url, {signal: controller.signal});
      clearTimeout(timer);
      if(!res.ok){
        const err = new Error(`API returned an error (status ${res.status})`);
        err.status = res.status;
        err.isHttpError = true;
        throw err; // don't retry — a bad status is unlikely to fix itself instantly
      }
      const raw = await res.text();
      if(!raw || !raw.trim()){
        throw Object.assign(new Error('The API returned an empty response'), {isEmptyBody:true});
      }
      try{
        return JSON.parse(raw);
      }catch(parseErr){
        throw Object.assign(new Error('The API returned an unreadable (non-JSON) response'), {isParseError:true});
      }
    }catch(e){
      clearTimeout(timer);
      if(e && e.isHttpError){ throw e; } // no retry on a real HTTP error status
      if(e && (e.isEmptyBody || e.isParseError)){
        lastErr = e;
        if(attempt < retries){ continue; }
        throw lastErr;
      }
      lastErr = Object.assign(new Error(
        location.protocol === 'file:'
          ? "Can't reach this API from a file opened directly on disk (file://) — some browsers block that. Serve this page over http/https and try again."
          : (e && e.name === 'AbortError') ? 'The request timed out — the API may be slow or unreachable.' :
            (e && e.message) || 'Network error'
      ), {isNetwork:true});
      if(attempt < retries){ continue; } // one more try on network/timeout failures
      throw lastErr;
    }
  }
}
