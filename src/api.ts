import type { ApprovalItem } from "./approvals";
import type { StoredFile } from "./retention";
import type { QrBookingConfirmation } from "./QrBookingPanel";

export type BootstrapPayload = {
  ok: boolean;
  autoDeleted: { id: string; name: string }[];
  departments: { id: number; status: string }[];
  approvals: ApprovalItem[];
  files: (StoredFile & { hasContent?: boolean })[];
  users: { id: string; name: string; email: string; role: string; status: string }[];
  patients: Record<string, string>[];
  doctors: Record<string, string>[];
  appointments: Record<string, string>[];
  billing: Record<string, string | number | null>[];
  activity: { id: number; role: string; event: string; time: string }[];
};

export async function fetchBootstrap(): Promise<BootstrapPayload | null> {
  try {
    const res = await fetch("/api/bootstrap");
    if (!res.ok) return null;
    return (await res.json()) as BootstrapPayload;
  } catch {
    return null;
  }
}

export function subscribeEvents(onUpdate: (resource: string) => void): () => void {
  if (typeof EventSource === "undefined") return () => {};
  try {
    const source = new EventSource("/api/events");
    source.addEventListener("update", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { resource?: string };
        onUpdate(data.resource ?? "all");
      } catch {
        onUpdate("all");
      }
    });
    // Avoid infinite 404 retry spam on static/serverless hosts without SSE
    source.onerror = () => {
      source.close();
    };
    return () => source.close();
  } catch {
    return () => {};
  }
}

export async function uploadFileApi(
  file: StoredFile,
  location: string,
  contentBase64?: string,
  mimeType?: string,
): Promise<boolean> {
  try {
    const res = await fetch("/api/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...file, location, contentBase64, mimeType }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteFileApi(id: string, role: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/files/${encodeURIComponent(id)}?role=${encodeURIComponent(role)}`, {
      method: "DELETE",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cleanupFilesApi(): Promise<{ id: string; name: string }[]> {
  try {
    const res = await fetch("/api/files/cleanup", { method: "POST" });
    if (!res.ok) return [];
    const data = (await res.json()) as { deleted?: { id: string; name: string }[] };
    return data.deleted ?? [];
  } catch {
    return [];
  }
}

export async function createApprovalApi(item: ApprovalItem): Promise<boolean> {
  try {
    const res = await fetch("/api/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function updateApprovalApi(
  id: string,
  status: string,
  updatedAt: string,
  role: string,
  title?: string,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, updatedAt, role, title }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function toggleDeptStatusApi(
  id: number,
  status: "Active" | "Paused",
  role: string,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/departments/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, role }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function createQrBookingApi(booking: QrBookingConfirmation): Promise<boolean> {
  try {
    const res = await fetch("/api/qr-bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(booking),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function logActivityApi(role: string, event: string): Promise<void> {
  try {
    await fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, event }),
    });
  } catch {
    // Non-blocking
  }
}
