// CameraManager — one camera stream at a time, safe start/stop, clear errors.
// Handles: secure-context checks, Brave/Android permission guidance, front/rear
// switching, device selection, releasing the stream when the tab is hidden.

const MSG = {
  insecure:
    'এই ঠিকানায় ব্রাউজার ক্যামেরা চালু করতে দেয় না। ক্যামেরার জন্য HTTPS বা http://localhost দরকার। ' +
    'ক্যামেরার জন্য Netlify লিংক (https://…netlify.app) ব্যবহার করুন — সরাসরি ফাইল (file://) খুললে ক্যামেরা কাজ করবে না।',
  noApi:
    'এই ব্রাউজারে ক্যামেরা API (getUserMedia) পাওয়া যায়নি। Brave, Chrome বা Firefox-এর নতুন সংস্করণ ব্যবহার করুন।',
  NotAllowedError:
    'ক্যামেরার অনুমতি দেওয়া হয়নি। Brave-এ: ঠিকানার বারের বাম পাশের আইকন → Site settings → Camera → Allow। ' +
    'ফোনে: Settings → Apps → Brave → Permissions → Camera → Allow। তারপর "আবার চেষ্টা" চাপুন।',
  NotFoundError: 'কোনো ক্যামেরা পাওয়া যায়নি। ক্যামেরা সংযুক্ত আছে কি না দেখুন, অথবা অন্য ক্যামেরা বেছে নিন।',
  NotReadableError:
    'ক্যামেরা অন্য কোনো অ্যাপ বা ট্যাব ব্যবহার করছে। অন্য ক্যামেরা অ্যাপ/ট্যাব বন্ধ করে আবার চেষ্টা করুন।',
  OverconstrainedError: 'বেছে নেওয়া ক্যামেরা বা রেজোলিউশন সমর্থিত নয় — স্বয়ংক্রিয় সেটিং দিয়ে আবার চেষ্টা হচ্ছে।',
  AbortError: 'ক্যামেরা চালু হতে গিয়ে থেমে গেছে। আবার চেষ্টা করুন।',
  SecurityError: 'নিরাপত্তা সেটিংয়ের কারণে ক্যামেরা ব্লক। Brave Shields বা সাইট পারমিশন দেখুন।',
  unknown: 'ক্যামেরা চালু হয়নি। পেজ রিলোড করে আবার চেষ্টা করুন।',
};

export function cameraDiagnostics() {
  const secure = window.isSecureContext === true;
  const hasApi = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const isFile = location.protocol === 'file:';
  const isBrave = !!(navigator.brave);
  return { secure, hasApi, isFile, isBrave, protocol: location.protocol };
}

export function cameraErrorMessage(err) {
  if (!err) return MSG.unknown;
  if (typeof err === 'string') return MSG[err] || err;
  return MSG[err.name] || `${MSG.unknown} (${err.name || err.message || 'error'})`;
}

export class CameraManager extends EventTarget {
  constructor(video) {
    super();
    this.video = video;
    this.stream = null;
    this.facing = 'user';
    this.deviceId = '';
    this.size = { width: 640, height: 480 };
    this._token = 0;          // guards against overlapping start() calls → never two streams
    this._resumeOnVisible = false;

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.stream) { this._resumeOnVisible = true; this.stop(true); }
      else if (!document.hidden && this._resumeOnVisible) { this._resumeOnVisible = false; this.start().catch(() => {}); }
    });
    window.addEventListener('pagehide', () => this.stop(true));
  }

  get active() { return !!this.stream; }
  get mirrored() { return this.facing === 'user' && !this.deviceId; }

  async listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `ক্যামেরা ${i + 1}` }));
    } catch { return []; }
  }

  async start(opts = {}) {
    Object.assign(this, opts.facing ? { facing: opts.facing } : {});
    if (opts.deviceId !== undefined) this.deviceId = opts.deviceId;
    if (opts.size) this.size = opts.size;

    const diag = cameraDiagnostics();
    if (!diag.secure) throw Object.assign(new Error(MSG.insecure), { code: 'insecure' });
    if (!diag.hasApi) throw Object.assign(new Error(MSG.noApi), { code: 'noApi' });

    const token = ++this._token;
    this.stop(true); // release the previous stream first — no duplicates
    this._emit('status', { state: 'starting' });

    const { width, height } = this.size;
    const attempts = this.deviceId
      ? [{ deviceId: { exact: this.deviceId }, width: { ideal: width }, height: { ideal: height } }, { deviceId: { exact: this.deviceId } }, true]
      : [{ facingMode: this.facing, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30, max: 30 } }, { facingMode: this.facing }, true];

    let stream = null, lastErr = null;
    for (const video of attempts) {
      try { stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); break; }
      catch (e) {
        lastErr = e;
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break; // retrying won't help
      }
    }
    if (token !== this._token) { stream?.getTracks().forEach((t) => t.stop()); return false; } // superseded
    if (!stream) {
      this._emit('status', { state: 'error', message: cameraErrorMessage(lastErr) });
      throw Object.assign(new Error(cameraErrorMessage(lastErr)), { code: lastErr?.name || 'unknown' });
    }

    this.stream = stream;
    const v = this.video;
    v.srcObject = stream;
    v.muted = true;
    v.setAttribute('playsinline', '');
    try { await v.play(); } catch { /* autoplay is allowed for muted video after a user gesture */ }
    await new Promise((res) => (v.readyState >= 2 ? res() : v.addEventListener('loadeddata', res, { once: true })));
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.stream === stream) this.stop(); });
    this._emit('status', { state: 'live', width: v.videoWidth, height: v.videoHeight, label: stream.getVideoTracks()[0]?.label || '' });
    return true;
  }

  async flip() {
    this.facing = this.facing === 'user' ? 'environment' : 'user';
    this.deviceId = '';
    return this.start();
  }

  stop(silent = false) {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video.srcObject) { this.video.pause(); this.video.srcObject = null; }
    if (!silent) { this._token++; this._resumeOnVisible = false; }
    this._emit('status', { state: 'off' });
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
}
