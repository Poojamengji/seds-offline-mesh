import { EmergencyContact, PersonProfile, SavedAlertRecord } from '../types/seds';
import { ContactsByProfile } from './meshStorage';

export interface ServerMeshSnapshot {
  profiles: PersonProfile[];
  contactsByProfile: ContactsByProfile;
  alerts: SavedAlertRecord[];
  connectedDevices: number;
}

export type MeshInboundMessage =
  | { type: 'state:init'; payload: ServerMeshSnapshot }
  | { type: 'peers:count'; payload: { connectedDevices: number } }
  | { type: 'profile:upsert'; payload: PersonProfile }
  | { type: 'profile:delete'; payload: { profileId: string } }
  | {
      type: 'contacts:update';
      payload: { profileId: string; contacts: EmergencyContact[] };
    }
  | { type: 'alert:upsert'; payload: SavedAlertRecord }
  | { type: 'alerts:reset' };

export type MeshOutboundMessage =
  | { type: 'profile:upsert'; payload: PersonProfile }
  | { type: 'profile:delete'; payload: { profileId: string } }
  | {
      type: 'contacts:update';
      payload: { profileId: string; contacts: EmergencyContact[] };
    }
  | { type: 'alert:upsert'; payload: SavedAlertRecord }
  | { type: 'alert:sync_batch'; payload: SavedAlertRecord[] }
  | { type: 'alerts:reset' };

export class RealtimeMeshClient {
  private ws: WebSocket | null = null;
  private shouldConnect = false;
  private reconnectTimer: number | null = null;
  private onMessage: (msg: MeshInboundMessage) => void;
  private onStatusChange: (connected: boolean) => void;

  constructor(handlers: {
    onMessage: (msg: MeshInboundMessage) => void;
    onStatusChange: (connected: boolean) => void;
  }) {
    this.onMessage = handlers.onMessage;
    this.onStatusChange = handlers.onStatusChange;
  }

  connect() {
    this.shouldConnect = true;
    if (typeof window === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.onStatusChange(true);
      };

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as MeshInboundMessage;
          this.onMessage(parsed);
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        this.ws = null;
        this.onStatusChange(false);
        if (this.shouldConnect) {
          this.reconnectTimer = window.setTimeout(() => {
            if (this.shouldConnect) this.connect();
          }, 2500);
        }
      };

      socket.onerror = () => {
        // Handled via onclose
      };
    } catch {
      this.onStatusChange(false);
    }
  }

  disconnect() {
    this.shouldConnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStatusChange(false);
  }

  send(msg: MeshOutboundMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }
}
