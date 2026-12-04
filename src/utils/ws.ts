import { Queue } from "@/utils/queue";

export type WebSocketMessage = {
  id?: string;
  type: "subscribe" | "complete" | "connection_init" | "ping" | "error";
  payload?: Record<string, any>;
};

/**
 * Close codes that mean the socket can be opened again.
 * Normal closure (1000), protocol errors, and auth or policy
 * rejections are left out: retrying this does not recover the session.
 *
 * https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent/code
 */
const RECONNECTABLE_CLOSE_CODES: ReadonlySet<number> = new Set([
  1001, 1006, 1011, 1012, 1013
]);

export class WebSocketManager {
  private _ws: WebSocket | null = null;
  private _server: string | null = null;
  private _getAuthToken: (() => Promise<string> | string) | null = null;
  private _authToken: string | null = null;

  private _subscriptions: Record<
    string,
    Map<string, (message: WebSocketMessage) => unknown>
  > = {};

  private _messages: Record<string, WebSocketMessage> = {};
  private _queue = new Queue<WebSocketMessage>();
  private _counter: number = 0;

  private _isOnline: boolean = true;
  private _pingIntervalId!: ReturnType<typeof setInterval>;

  private readonly CONNECTION_LIMIT = 20;

  private _extractPrimaryMessageId(id?: unknown) {
    if (typeof id !== "string") return undefined;
    return id.split("|")[0];
  }

  private _initEvents() {
    window.addEventListener("online", () => {
      this._isOnline = true;
      this._reconnect();
    });

    window.addEventListener("offline", () => {
      this._isOnline = false;
    });

    window.addEventListener("visibilitychange", () => {
      this._reconnect();
    });
  }

  private _initWS() {
    if (!this._server) {
      throw new Error("Cannot connect to the specified server.");
    }

    this._ws = new WebSocket(this._server, ["graphql-transport-ws"]);

    this._ws.addEventListener("open", this._onOpen.bind(this));
    this._ws.addEventListener("close", this._onClose.bind(this));
    this._ws.addEventListener("error", this._onError.bind(this));
    this._ws.addEventListener("message", this._onMessage.bind(this));
  }

  public init(server: string, getAuthToken: () => Promise<string> | string) {
    this._server = server;
    this._getAuthToken = getAuthToken;
    this._initWS();
    this._initEvents();
  }

  private _isHealthy() {
    return Boolean(
      this._ws && this._ws.readyState === WebSocket.OPEN && this._authToken
    );
  }

  /**
   * Writes one message to the open socket.
   * Returns false when the socket cannot take it, without touching the queue.
   */
  private _write(message: WebSocketMessage) {
    const socket = this._ws;
    if (!this._isHealthy() || !socket) return false;

    const id = this._extractPrimaryMessageId(message.id);
    const query = message.payload?.query;

    if (id && !query?.startsWith("mutation")) {
      this._messages[id] = message;
    }

    socket.send(JSON.stringify(message));
    return true;
  }

  private _drainQueue() {
    let message = this._queue.peek();

    while (message !== undefined && this._write(message)) {
      this._queue.dequeue();
      message = this._queue.peek();
    }
  }

  private async _onOpen() {
    if (!this._getAuthToken) {
      throw new Error("Authentication failed.");
    }

    this._authToken = await this._getAuthToken();

    const connectionInit: WebSocketMessage = {
      type: "connection_init",
      payload: { authorization: this._authToken }
    };

    if (!this._write(connectionInit)) {
      this._authToken = null;
      return;
    }

    this._drainQueue();

    if (!this._isHealthy()) {
      this._authToken = null;
      return;
    }

    if (this._counter > 0) {
      Object.values(this._messages).forEach(msg => {
        this.sendMessage(msg);
      });
    }

    // Send a ping message every 30 seconds to keep the connection alive
    this._pingIntervalId = setInterval(
      () => this.sendMessage({ type: "ping" }),
      30_000
    );
  }

  private _onClose(event: CloseEvent) {
    this._counter++;
    clearInterval(this._pingIntervalId);
    this._authToken = null;

    console.warn(
      `WebSocket is closed with ${event.code} status code.`,
      event.reason && `Reason: ${event.reason}`
    );

    if (RECONNECTABLE_CLOSE_CODES.has(event.code)) {
      this._reconnect();
    }
  }

  private _onError(event: Event) {
    console.error("WebSocket encountered error. Closing connection.", event);
    this._ws?.close();
  }

  private _onMessage(event: MessageEvent) {
    const data = JSON.parse(event.data);
    this._handleSubscriptions(data);
  }

  private _reconnect() {
    if (this._ws && this._ws.readyState === WebSocket.OPEN && this._authToken) {
      return;
    }

    if (
      this._isOnline &&
      document.visibilityState === "visible" &&
      this._counter < this.CONNECTION_LIMIT
    ) {
      console.warn("Reconnect will be attempted in 3 seconds.");
      setTimeout(() => this._initWS(), 3000);
    }
  }

  public sendMessage(message: WebSocketMessage) {
    if (this._write(message)) return;
    this._queue.enqueue(message);
  }

  public subscribe(
    id: string,
    subscriptionId: string,
    callback: (message: WebSocketMessage) => unknown,
    message?: WebSocketMessage
  ) {
    if (!this._subscriptions[id]) {
      this._subscriptions[id] = new Map();
    }

    this._subscriptions[id].set(subscriptionId, callback);
    if (message) this._messages[id] = message;
  }

  public unsubscribe(id: string, subscriptionId: string) {
    if (this._subscriptions[id]?.has(subscriptionId)) {
      this._subscriptions[id].delete(subscriptionId);
      this.sendMessage({ id, type: "complete" });
    }
  }

  private _handleSubscriptions(message: WebSocketMessage) {
    // The notification ID may have a "salt" at the end, separated by a pipe
    // because we cannot send two subscriptions with the same ID.
    // Here we remove this salt to find the correct subscription handler by primary ID.
    const id = this._extractPrimaryMessageId(message.id);

    if (!id || !this._subscriptions[id]) return;
    this._subscriptions[id].forEach(callback => callback(message));
  }
}

export const ws = new WebSocketManager();
