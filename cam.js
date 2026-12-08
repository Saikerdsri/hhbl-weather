// HHBL Bike Center live camera — self-healing player.
// HHBL's self-hosted HLS stream (open CORS) is not reliably up: their site can
// be fine while the stream endpoint drops connections. So this player never
// gives up: on failure it shows an offline card and quietly re-probes the
// stream, restoring the video automatically the moment it comes back. It also
// recovers from decode errors, frozen streams, and backgrounded tabs.
// Playback is lazy — nothing loads until the card scrolls into view.

const CAM_SRC = 'https://www.hhblbikelane.com/live/hhbl/index.m3u8';
const REPROBE_MS = 60 * 1000;   // how often to check while offline
const WATCHDOG_MS = 15 * 1000;  // stall detector interval

(function initCam() {
  const video = document.getElementById('cam-video');
  const offline = document.getElementById('cam-offline');
  if (!video) return;

  let hls = null;
  let started = false;
  let reprobeTimer = null;
  let lastMediaTime = -1;
  let stallStrikes = 0;

  function showOffline(isOffline) {
    video.classList.toggle('hidden', isOffline);
    offline.classList.toggle('hidden', !isOffline);
  }

  function destroyPlayer() {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    video.removeAttribute('src');
  }

  async function streamIsUp() {
    try {
      const r = await fetch(CAM_SRC, { cache: 'no-store' });
      return r.ok;
    } catch (e) {
      return false;
    }
  }

  function goOffline() {
    destroyPlayer();
    showOffline(true);
    clearTimeout(reprobeTimer);
    reprobeTimer = setTimeout(async () => {
      if (await streamIsUp()) startPlayback();
      else goOffline(); // still down — keep the loop alive
    }, REPROBE_MS);
  }

  function startPlayback() {
    clearTimeout(reprobeTimer);
    destroyPlayer();
    showOffline(false);
    stallStrikes = 0;
    lastMediaTime = -1;

    if (window.Hls && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 12, liveSyncDurationCount: 3 });
      hls.loadSource(CAM_SRC);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (e, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try { hls.recoverMediaError(); return; } catch (err) {}
        }
        goOffline();
      });
      video.play().catch(() => {}); // muted autoplay; controls allow unmute
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari/iOS play HLS natively
      video.src = CAM_SRC;
      video.addEventListener('error', goOffline, { once: true });
      video.play().catch(() => {});
    } else {
      showOffline(true); // no HLS support at all — leave the link card
    }
  }

  // Watchdog: a "playing" live stream whose clock stops advancing is frozen —
  // after two strikes, rebuild the player (or discover it's offline).
  setInterval(() => {
    if (!started || !hls || video.paused || document.hidden) return;
    if (video.currentTime === lastMediaTime && video.readyState < 3) {
      if (++stallStrikes >= 2) startPlayback();
    } else {
      stallStrikes = 0;
    }
    lastMediaTime = video.currentTime;
  }, WATCHDOG_MS);

  // Returning to the tab: browsers throttle hidden tabs and live HLS falls
  // behind or stalls — snap back to the live edge, or reconnect if dead.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !started) return;
    if (!offline.classList.contains('hidden')) {
      streamIsUp().then((up) => { if (up) startPlayback(); });
    } else if (hls && hls.liveSyncPosition != null) {
      video.currentTime = hls.liveSyncPosition;
      video.play().catch(() => {});
    }
  });

  // Manual "check now" on the offline card
  const retryBtn = document.getElementById('cam-retry');
  if (retryBtn) {
    retryBtn.addEventListener('click', async () => {
      retryBtn.disabled = true;
      retryBtn.textContent = t('cam.checking');
      const up = await streamIsUp();
      retryBtn.disabled = false;
      retryBtn.textContent = t('cam.check');
      if (up) startPlayback();
      else retryBtn.textContent = t('cam.still');
    });
    const syncRetryLabel = () => { if (!retryBtn.disabled) retryBtn.textContent = t('cam.check'); };
    syncRetryLabel();
    document.addEventListener('langchange', syncRetryLabel);
  }

  new IntersectionObserver((entries, obs) => {
    if (entries.some((en) => en.isIntersecting)) {
      obs.disconnect();
      started = true;
      streamIsUp().then((up) => (up ? startPlayback() : goOffline()));
    }
  }, { rootMargin: '300px' }).observe(video);
})();
