const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const SOCKET_TIMEOUT_MS = 20_000;
const MAX_RETRY_MS = 30_000;

export type Gender = "male" | "female";

export interface Preferences {
  gender: Gender;
  lookingFor: Gender | "any";
  interests: string[];
}

export interface ChatMessage {
  id: number;
  text: string;
  mine: boolean;
}

/**
 * idle: on the home screen
 * mic: waiting for microphone permission
 * searching: in the queue
 * connecting: matched, audio not flowing yet
 * live: talking
 * ended: the other person left
 */
export type Phase = "idle" | "mic" | "searching" | "connecting" | "live" | "ended";

export interface CallState {
  phase: Phase;
  notice: string | null;
  onlineCount: number | null;
  sharedInterests: string[];
  messages: ChatMessage[];
  muted: boolean;
  connectedAt: number | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
}

export const INITIAL_STATE: CallState = {
  phase: "idle",
  notice: null,
  onlineCount: null,
  sharedInterests: [],
  messages: [],
  muted: false,
  connectedAt: null,
  localStream: null,
  remoteStream: null,
};

const NO_CALL = {
  sharedInterests: [],
  messages: [],
  connectedAt: null,
  remoteStream: null,
} satisfies Partial<CallState>;

type ServerMessage =
  | { type: "connected" | "waiting" | "partner_disconnected" }
  | { type: "online_count"; count: number }
  | { type: "match_found"; is_initiator: boolean; shared_interests?: string[] }
  | { type: "offer" | "answer"; data: RTCSessionDescriptionInit }
  | { type: "ice_candidate"; data: RTCIceCandidateInit }
  | { type: "chat_message"; message: string };

/**
 * Owns the signaling socket, the microphone and the peer connection.
 * It lives outside React so callbacks always see current state.
 */
export class SparkCall {
  private state = INITIAL_STATE;
  private listeners = new Set<() => void>();

  private socket: WebSocket | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryDelay = 1000;
  private inbox: Promise<void> = Promise.resolve();

  private peer: RTCPeerConnection | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private mic: MediaStream | null = null;
  private preferences: Preferences | null = null;
  // Goes up whenever a search starts or stops, so slow async steps can tell they are stale.
  private searchId = 0;
  private nextMessageId = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.state;

  connect() {
    if (!this.socket) this.openSocket();
  }

  dispose() {
    this.searchId++;
    this.closeSocket();
    this.closePeer();
    this.closeMic();
    this.update({ ...INITIAL_STATE });
  }

  async start(preferences: Preferences) {
    const search = ++this.searchId;
    this.preferences = preferences;
    this.update({ ...NO_CALL, phase: "mic", notice: null, muted: false });

    let stream: MediaStream;
    try {
      stream = await requestMicrophone();
    } catch (error) {
      if (search === this.searchId) this.update({ phase: "idle", notice: describeMicError(error) });
      return;
    }
    if (search !== this.searchId) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.mic = stream;
    this.update({ phase: "searching", localStream: stream });

    try {
      await this.socketReady();
    } catch {
      if (search === this.searchId) this.hangUp("We can’t reach Spark right now. Try again in a moment.");
      return;
    }
    if (search === this.searchId) this.sendSearch("find_match");
  }

  /** Try again with the same choices. */
  restart() {
    if (this.preferences) void this.start(this.preferences);
  }

  /** Leave this person and look for another. */
  next() {
    if (this.state.phase !== "live" && this.state.phase !== "connecting") return;
    this.searchId++;
    this.closePeer();
    this.update({ ...NO_CALL, phase: "searching" });
    this.sendSearch("skip");
  }

  /** Stop searching, or end the call. */
  stop() {
    this.hangUp(null);
  }

  report() {
    this.send({ type: "report" });
    this.hangUp("Thanks for telling us. The call has ended and your report was sent.");
  }

  toggleMute() {
    const muted = !this.state.muted;
    this.mic?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    this.update({ muted });
  }

  sendChat(text: string) {
    const message = text.trim();
    if (!message || this.state.phase !== "live") return;
    this.send({ type: "chat_message", message });
    this.addMessage(message, true);
  }

  private update(patch: Partial<CallState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private addMessage(text: string, mine: boolean) {
    const message = { id: this.nextMessageId++, text, mine };
    this.update({ messages: [...this.state.messages, message] });
  }

  // Dropping the socket takes us out of the queue and tells the other person we left.
  private hangUp(notice: string | null) {
    this.searchId++;
    this.closePeer();
    this.closeMic();
    this.closeSocket();
    this.update({ ...NO_CALL, phase: "idle", notice, muted: false });
    this.openSocket();
  }

  private partnerLeft() {
    this.searchId++;
    this.closePeer();
    this.closeMic();
    this.update({ ...NO_CALL, phase: "ended", muted: false });
  }

  // --- Signaling socket ---

  private openSocket() {
    clearTimeout(this.retryTimer);
    const socket = new WebSocket(`${WS_URL}/${createConnectionId()}`);
    this.socket = socket;

    socket.onopen = () => {
      this.retryDelay = 1000;
    };

    socket.onmessage = (event) => {
      // Handle messages one at a time: an ICE candidate must not overtake its offer.
      this.inbox = this.inbox.then(async () => {
        if (socket !== this.socket) return;
        try {
          await this.receive(JSON.parse(event.data));
        } catch (error) {
          console.error("Could not handle a message from the server", error);
        }
      });
    };

    socket.onclose = () => {
      if (socket !== this.socket) return;
      this.socket = null;
      const { phase } = this.state;
      const interrupted = phase === "connecting" || phase === "live";
      this.update({ onlineCount: null });
      if (interrupted) this.hangUp("The connection dropped. Try again.");
      else this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.openSocket();
      if (this.state.phase === "searching") this.resumeSearch();
    }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
  }

  private resumeSearch() {
    const search = this.searchId;
    this.socketReady().then(
      () => {
        if (search === this.searchId) this.sendSearch("find_match");
      },
      () => {
        // The socket's close handler schedules the next try.
      },
    );
  }

  private closeSocket() {
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private socketReady() {
    if (!this.socket) this.openSocket();
    const socket = this.socket!;
    if (socket.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out")), SOCKET_TIMEOUT_MS);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.addEventListener("close", () => {
        clearTimeout(timer);
        reject(new Error("Closed"));
      });
    });
  }

  private send(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private sendSearch(type: "find_match" | "skip") {
    if (!this.preferences) return;
    const { gender, lookingFor, interests } = this.preferences;
    this.send({ type, interests, gender_pref: lookingFor, user_gender: gender });
  }

  private async receive(message: ServerMessage) {
    switch (message.type) {
      case "online_count":
        this.update({ onlineCount: message.count });
        break;

      case "match_found":
        if (this.state.phase !== "searching") return;
        this.update({ phase: "connecting", sharedInterests: message.shared_interests ?? [] });
        this.openPeer();
        if (message.is_initiator) await this.sendDescription("offer");
        break;

      case "partner_disconnected":
        if (this.state.phase === "connecting" || this.state.phase === "live") this.partnerLeft();
        break;

      case "offer":
        if (!this.peer) return;
        await this.applyDescription(message.data);
        await this.sendDescription("answer");
        break;

      case "answer":
        if (this.peer) await this.applyDescription(message.data);
        break;

      case "ice_candidate":
        if (!this.peer) return;
        if (this.peer.remoteDescription) await this.peer.addIceCandidate(message.data);
        else this.pendingCandidates.push(message.data);
        break;

      case "chat_message":
        if (this.state.phase === "live") this.addMessage(message.message, false);
        break;
    }
  }

  // --- Audio ---

  private openPeer() {
    this.closePeer();
    const peer = new RTCPeerConnection(RTC_CONFIG);
    this.peer = peer;

    const mic = this.mic;
    mic?.getTracks().forEach((track) => peer.addTrack(track, mic));

    peer.ontrack = (event) => {
      if (peer === this.peer) this.update({ remoteStream: event.streams[0] });
    };
    peer.onicecandidate = (event) => {
      if (peer === this.peer && event.candidate) this.send({ type: "ice_candidate", data: event.candidate });
    };
    peer.onconnectionstatechange = () => {
      if (peer !== this.peer) return;
      if (peer.connectionState === "connected") {
        this.update({ phase: "live", connectedAt: this.state.connectedAt ?? Date.now() });
      } else if (peer.connectionState === "failed") {
        this.hangUp("The call couldn’t connect. Try again.");
      }
    };
  }

  private async sendDescription(type: "offer" | "answer") {
    const peer = this.peer;
    if (!peer) return;
    await peer.setLocalDescription();
    if (peer === this.peer) this.send({ type, data: peer.localDescription });
  }

  private async applyDescription(description: RTCSessionDescriptionInit) {
    const peer = this.peer;
    if (!peer) return;
    await peer.setRemoteDescription(description);
    const candidates = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of candidates) await peer.addIceCandidate(candidate);
  }

  private closePeer() {
    const peer = this.peer;
    this.peer = null;
    this.pendingCandidates = [];
    peer?.close();
  }

  private closeMic() {
    this.mic?.getTracks().forEach((track) => track.stop());
    this.mic = null;
    this.update({ localStream: null });
  }
}

// A new ID for every connection, so nothing links one call to the next.
function createConnectionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function requestMicrophone() {
  if (!navigator.mediaDevices) return Promise.reject(new Error("Microphone needs a secure page"));
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
}

function describeMicError(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Spark needs your microphone. Allow it in your browser’s site settings, then try again.";
  }
  if (name === "NotFoundError") return "We couldn’t find a microphone. Connect one and try again.";
  return "Your microphone didn’t start. Check that no other app is using it, then try again.";
}
